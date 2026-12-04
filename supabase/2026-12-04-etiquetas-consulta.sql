-- ============================================================
-- ETIQUETAS DA CONSULTA
-- Acrescenta: tabela appointment_tags (etiquetas da clínica: nome + cor da paleta fixa),
-- coluna appointments.tag_ids (até 10 etiquetas por consulta), gatilho que normaliza
-- tag_ids (tira repetidos e etiquetas excluídas; recusa etiqueta de outra clínica e mais
-- de 10), as funções excluir_etiqueta e contar_uso_etiqueta, as policies (sem DELETE
-- direto: etiqueta só sai por excluir_etiqueta) e as 7 etiquetas padrão: nas clínicas que
-- já existem e, pelo criar_clinica_cadastro atualizado, nas clínicas novas.
-- Rode depois das etapas de cargos (2026-11-29, 2026-12-01, 2026-12-02).
-- Idempotente: pode rodar mais de uma vez (não duplica as etiquetas padrão).
-- Rode primeiro na homologação e depois na produção.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

BEGIN;

-- ── Etiquetas da consulta ───────────────────────────────────
-- Etiquetas da clínica (nome + cor da paleta fixa) e, em cada consulta, a lista
-- tag_ids (até 10). A cor guardada é a chave; o hex fica no front.

CREATE TABLE IF NOT EXISTS appointment_tags (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id  UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name       TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 30),
  color      TEXT NOT NULL CHECK (color IN ('vermelho','laranja','ouro','verde','azul','roxo','rosa','grafite')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Nome único por clínica, sem diferenciar maiúsculas, minúsculas e espaços nas pontas.
CREATE UNIQUE INDEX IF NOT EXISTS appointment_tags_clinic_name_uidx
  ON appointment_tags (clinic_id, lower(btrim(name)));

ALTER TABLE appointment_tags ENABLE ROW LEVEL SECURITY;

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS tag_ids UUID[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS appointments_tag_ids_gin ON appointments USING GIN (tag_ids);

-- Normaliza tag_ids antes de gravar: tira repetidos (mantendo a ordem) e descarta ids
-- que não existem mais (etiqueta excluída com a consulta aberta em outra tela).
-- Recusa id de etiqueta de outra clínica e mais de 10 etiquetas.
-- SECURITY DEFINER: precisa enxergar etiquetas de outra clínica para recusá-las.
CREATE OR REPLACE FUNCTION public.normalizar_tag_ids()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(NEW.tag_ids) AS u(id)
               JOIN appointment_tags t ON t.id = u.id
              WHERE t.clinic_id <> NEW.clinic_id) THEN
    RAISE EXCEPTION 'etiqueta_de_outra_clinica';
  END IF;

  NEW.tag_ids := COALESCE((
    SELECT array_agg(s.id ORDER BY s.ordem)
      FROM (SELECT u.id, min(u.ordem) AS ordem
              FROM unnest(NEW.tag_ids) WITH ORDINALITY AS u(id, ordem)
             WHERE EXISTS (SELECT 1 FROM appointment_tags t WHERE t.id = u.id AND t.clinic_id = NEW.clinic_id)
             GROUP BY u.id) s
  ), '{}');

  IF cardinality(NEW.tag_ids) > 10 THEN
    RAISE EXCEPTION 'etiquetas_demais';
  END IF;
  RETURN NEW;
END;
$fn$;
-- Só o gatilho usa.
REVOKE ALL ON FUNCTION public.normalizar_tag_ids() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS appointments_tag_ids_check ON appointments;
CREATE TRIGGER appointments_tag_ids_check
  BEFORE INSERT OR UPDATE OF tag_ids ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.normalizar_tag_ids();

-- Exclui a etiqueta e a tira de todas as consultas da clínica (qualquer situação).
-- Quem pode: escrita em Agenda ou em Configurações.
-- Respostas: {ok:true, consultas:n} | {ok:false, motivo:'nao_encontrado'|'sem_permissao'}.
-- FOR UPDATE trava a etiqueta: duas exclusões ao mesmo tempo não contam em dobro.
CREATE OR REPLACE FUNCTION public.excluir_etiqueta(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_clinic UUID;
  v_n      INT;
BEGIN
  SELECT clinic_id INTO v_clinic FROM appointment_tags
   WHERE id = p_id AND clinic_id IN (SELECT public.user_clinic_ids())
   FOR UPDATE;
  IF v_clinic IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  END IF;
  IF public.nivel_efetivo(v_clinic, 'agenda') IS DISTINCT FROM 'write'
     AND public.nivel_efetivo(v_clinic, 'configuracoes') IS DISTINCT FROM 'write' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sem_permissao');
  END IF;

  UPDATE appointments SET tag_ids = array_remove(tag_ids, p_id)
   WHERE clinic_id = v_clinic AND tag_ids @> ARRAY[p_id];
  GET DIAGNOSTICS v_n = ROW_COUNT;
  DELETE FROM appointment_tags WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'consultas', v_n);
END;
$fn$;
REVOKE ALL ON FUNCTION public.excluir_etiqueta(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_etiqueta(uuid) TO authenticated;

-- Quantas consultas (qualquer situação) usam a etiqueta; para a confirmação de excluir.
-- NULL se a etiqueta não é de uma clínica do usuário.
CREATE OR REPLACE FUNCTION public.contar_uso_etiqueta(p_id UUID)
RETURNS INT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_clinic UUID;
BEGIN
  SELECT clinic_id INTO v_clinic FROM appointment_tags
   WHERE id = p_id AND clinic_id IN (SELECT public.user_clinic_ids());
  IF v_clinic IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT count(*)::int FROM appointments
           WHERE clinic_id = v_clinic AND tag_ids @> ARRAY[p_id]);
END;
$fn$;
REVOKE ALL ON FUNCTION public.contar_uso_etiqueta(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contar_uso_etiqueta(uuid) TO authenticated;

-- As 7 etiquetas padrão de uma clínica (as que já existem pelo nome ficam como estão).
CREATE OR REPLACE FUNCTION public.seed_appointment_tags(p_clinic UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  INSERT INTO appointment_tags (clinic_id, name, color) VALUES
  (p_clinic, 'Cirurgia', 'vermelho'),
  (p_clinic, 'Urgência', 'rosa'),
  (p_clinic, 'Encaixe', 'laranja'),
  (p_clinic, 'Primeira consulta', 'azul'),
  (p_clinic, 'Retorno', 'verde'),
  (p_clinic, 'Ligar', 'roxo'),
  (p_clinic, 'Prótese', 'ouro')
  ON CONFLICT DO NOTHING;
END;
$fn$;
-- Só o servidor (cadastro) chama; usuários logados não.
REVOKE ALL ON FUNCTION public.seed_appointment_tags(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_appointment_tags(UUID) TO service_role;

-- ── Policies ────────────────────────────────────────────────
DROP POLICY IF EXISTS "appointment_tags_ler" ON appointment_tags;
DROP POLICY IF EXISTS "appointment_tags_inserir" ON appointment_tags;
DROP POLICY IF EXISTS "appointment_tags_alterar" ON appointment_tags;
-- appointment_tags: leitura agenda, pacientes, prontuario, configuracoes; escrita agenda, configuracoes.
-- Sem policy de DELETE: etiqueta só é apagada por public.excluir_etiqueta (tira das consultas).
CREATE POLICY "appointment_tags_ler" ON appointment_tags FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['agenda','pacientes','prontuario','configuracoes'])));
CREATE POLICY "appointment_tags_inserir" ON appointment_tags FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda','configuracoes'])));
CREATE POLICY "appointment_tags_alterar" ON appointment_tags FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda','configuracoes'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda','configuracoes'])));

-- ── Cadastro: cria clínica + profissional + cargos + Dono ───
-- Chamada pela rota /api/public/cadastro (service role) logo depois de criar o login
-- p_user. p_nome = nome de quem cadastra (profissional e vínculo). Tudo numa transação:
-- erro = nada criado.
-- Plano: precisa ser público e ativo (senão PLANO_INVALIDO). Forma: cartao ou
-- pix_boleto (senão FORMA_INVALIDA). Documento: 11 ou 14 dígitos, sem pontuação
-- (senão DOCUMENTO_INVALIDO). Login que já tem vínculo: JA_CADASTRADO.
-- A clínica nasce em teste, com signup_pending, até hoje (São Paulo) + trial_days do
-- plano; se o documento (CPF/CNPJ, só dígitos) já está em outra clínica, sem teste
-- (até hoje). CNPJ (14 dígitos) também vai para clinics.cnpj.
-- O evento 'cadastro' leva plano, forma e semTeste; nunca o documento.

CREATE OR REPLACE FUNCTION public.criar_clinica_cadastro(
  p_user      UUID,
  p_nome      TEXT,
  p_email     TEXT,
  p_clinica   TEXT,
  p_documento TEXT,
  p_telefone  TEXT,
  p_endereco  TEXT,
  p_plano     UUID,
  p_forma     TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_plano     plans%ROWTYPE;
  v_sem_teste BOOLEAN;
  v_clinica   UUID;
  v_prof      UUID;
  v_dono      UUID;
BEGIN
  IF p_forma IS NULL OR p_forma NOT IN ('cartao','pix_boleto') THEN
    RAISE EXCEPTION 'FORMA_INVALIDA';
  END IF;

  SELECT * INTO v_plano FROM plans WHERE id = p_plano AND public AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLANO_INVALIDO';
  END IF;

  IF p_documento IS NULL OR p_documento !~ '^([0-9]{11}|[0-9]{14})$' THEN
    RAISE EXCEPTION 'DOCUMENTO_INVALIDO';
  END IF;

  IF EXISTS (SELECT 1 FROM clinic_users WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'JA_CADASTRADO';
  END IF;

  -- Dois cadastros com o mesmo documento ao mesmo tempo: o segundo espera o primeiro.
  PERFORM pg_advisory_xact_lock(hashtext('criar_clinica_cadastro:' || p_documento));
  v_sem_teste := EXISTS (SELECT 1 FROM clinics WHERE billing_document = p_documento);

  INSERT INTO clinics (name, cnpj, phone, address, status, plan_id, trial_ends_at, signup_pending,
                       billing_document, billing_email, billing_method)
  VALUES (p_clinica,
          CASE WHEN p_documento ~ '^[0-9]{14}$' THEN p_documento END,
          p_telefone, p_endereco, 'em_teste', v_plano.id,
          (now() AT TIME ZONE 'America/Sao_Paulo')::date
            + CASE WHEN v_sem_teste THEN 0 ELSE v_plano.trial_days END,
          true, p_documento, lower(p_email), p_forma)
  RETURNING id INTO v_clinica;

  INSERT INTO professionals (clinic_id, user_id, name)
  VALUES (v_clinica, p_user, p_nome)
  RETURNING id INTO v_prof;

  PERFORM public.seed_message_settings(v_clinica);
  PERFORM public.seed_appointment_tags(v_clinica);

  v_dono := public.seed_clinic_roles(v_clinica);

  INSERT INTO clinic_users (clinic_id, user_id, role_id, professional_id, name)
  VALUES (v_clinica, p_user, v_dono, v_prof, p_nome);

  INSERT INTO clinic_events (clinic_id, tipo, quem_user_id, quem_nome, detalhe)
  VALUES (v_clinica, 'cadastro', p_user, p_nome,
          jsonb_build_object('plano', v_plano.name, 'forma', p_forma, 'semTeste', v_sem_teste));

  RETURN v_clinica;
END;
$fn$;
REVOKE ALL ON FUNCTION public.criar_clinica_cadastro(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.criar_clinica_cadastro(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;

-- ── Etiquetas padrão nas clínicas que já existem ────────────
DO $seed$
BEGIN
  PERFORM public.seed_appointment_tags(id) FROM clinics;
END
$seed$;

COMMIT;
