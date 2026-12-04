-- ============================================================
-- ETIQUETAS DA CONSULTA
-- Acrescenta: tabela appointment_tags (etiquetas da clínica: nome + cor da paleta fixa),
-- coluna appointments.tag_ids (até 10 etiquetas por consulta), gatilho que normaliza
-- tag_ids (tira repetidos e etiquetas excluídas; recusa etiqueta de outra clínica e mais
-- de 10), as funções excluir_etiqueta e contar_uso_etiqueta, as policies (sem DELETE
-- direto: etiqueta só sai por excluir_etiqueta) e as 7 etiquetas padrão: nas clínicas que
-- já existem e, pelo criar_clinica_cadastro atualizado, nas clínicas novas.
-- Gatilho que impede mudar a etiqueta de clínica.
-- Também cria converter_etiquetas_codental: transforma a linha "Etiquetas: …" que o
-- importador do Codental grava por último nas observações em etiquetas de verdade (veja o
-- README do importador, seção Etiquetas; rodar só com autorização do dono).
-- Rode depois das etapas de cargos (2026-11-29, 2026-12-01, 2026-12-02).
-- Idempotente: pode rodar mais de uma vez (não duplica as etiquetas padrão nem recria as que
-- a clínica apagou: só semeia clínica que ainda não tem nenhuma etiqueta).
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

-- Também na troca de clínica: consulta movida com etiquetas da clínica antiga é recusada.
DROP TRIGGER IF EXISTS appointments_tag_ids_check ON appointments;
CREATE TRIGGER appointments_tag_ids_check
  BEFORE INSERT OR UPDATE OF tag_ids, clinic_id ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.normalizar_tag_ids();

-- Etiqueta não muda de clínica: as consultas que a usam ficariam com etiqueta de outra clínica.
CREATE OR REPLACE FUNCTION public.impedir_troca_clinica_etiqueta()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  RAISE EXCEPTION 'etiqueta_clinica_fixa';
END;
$fn$;
-- Só o gatilho usa.
REVOKE ALL ON FUNCTION public.impedir_troca_clinica_etiqueta() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS appointment_tags_clinica_fixa ON appointment_tags;
CREATE TRIGGER appointment_tags_clinica_fixa
  BEFORE UPDATE OF clinic_id ON appointment_tags
  FOR EACH ROW WHEN (NEW.clinic_id IS DISTINCT FROM OLD.clinic_id)
  EXECUTE FUNCTION public.impedir_troca_clinica_etiqueta();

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
-- NULL se a etiqueta não é de uma clínica do usuário ou se ele não lê nenhum dos módulos
-- que mostram etiquetas (agenda, pacientes, prontuario, configuracoes).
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
  IF v_clinic IS NULL
     OR NOT EXISTS (SELECT 1 FROM unnest(ARRAY['agenda','pacientes','prontuario','configuracoes']) AS m
                     WHERE public.nivel_efetivo(v_clinic, m) IN ('read','write')) THEN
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

-- Conversão das etiquetas importadas do Codental. O importador grava as etiquetas como a
-- última linha "Etiquetas: A, B" das observações (rotulo() em scripts/importar-codental/mapear.mjs);
-- esta função transforma essa última linha (só ela) em etiquetas de verdade, nas consultas da
-- clínica que vieram da importação (vínculo em import_links) e foram criadas até o fim do dia
-- p_ate (horário de São Paulo; o dia da importação).
-- Separa por p_sep, tira espaços e pedaços vazios, corta o nome em 30 caracteres, reaproveita
-- a etiqueta de mesmo nome (sem diferenciar maiúsculas, minúsculas e espaços) ou cria uma
-- (cores: primeiro as que a clínica ainda não usa, depois a paleta em ordem) e junta aos
-- tag_ids sem repetir. Acima de 10 fica com as 10 primeiras; a sobra não vira etiqueta e vai
-- para o retorno. Não altera as observações. Idempotente: rodar de novo não muda nada.
-- Retorno: {consultas (alteradas), etiquetas_criadas, cortadas:[nome original],
--           sobras:[{consulta, etiquetas:[nomes]}]}.
CREATE OR REPLACE FUNCTION public.converter_etiquetas_codental(p_clinic UUID, p_ate DATE, p_sep TEXT DEFAULT ',')
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_paleta    CONSTANT TEXT[] := ARRAY['vermelho','laranja','ouro','verde','azul','roxo','rosa','grafite'];
  v_sep       TEXT := COALESCE(NULLIF(p_sep, ''), ',');
  v_livres    TEXT[];
  v_cor       TEXT;
  v_criadas   INT := 0;
  v_alteradas INT := 0;
  v_cortadas  TEXT[] := '{}';
  v_sobras    JSONB := '[]';
  v_consulta  RECORD;
  v_bruto     TEXT;
  v_nome      TEXT;
  v_tag       UUID;
  v_ids       UUID[];
  v_sobra     TEXT[];
BEGIN
  SELECT COALESCE(array_agg(p.cor ORDER BY p.ordem), '{}') INTO v_livres
    FROM unnest(v_paleta) WITH ORDINALITY AS p(cor, ordem)
   WHERE NOT EXISTS (SELECT 1 FROM appointment_tags t WHERE t.clinic_id = p_clinic AND t.color = p.cor);

  FOR v_consulta IN
    SELECT a.id, a.tag_ids, (regexp_match(a.notes, '(?:^|\n)Etiquetas: ([^\n]+)\s*$'))[1] AS linha
      FROM appointments a
     WHERE a.clinic_id = p_clinic
       AND a.created_at < ((p_ate + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
       AND a.notes ~ '(?:^|\n)Etiquetas: [^\n]+\s*$'
       AND EXISTS (SELECT 1 FROM import_links l
                    WHERE l.clinic_id = p_clinic AND l.source = 'codental'
                      AND l.entity = 'consulta' AND l.target_id = a.id)
     ORDER BY a.created_at, a.id
     FOR UPDATE OF a
  LOOP
    v_ids := v_consulta.tag_ids;
    v_sobra := '{}';
    FOR v_bruto IN
      SELECT btrim(s.parte, E' \t\r')
        FROM unnest(string_to_array(v_consulta.linha, v_sep)) WITH ORDINALITY AS s(parte, ordem)
       WHERE btrim(s.parte, E' \t\r') <> ''
       ORDER BY s.ordem
    LOOP
      v_nome := v_bruto;
      IF char_length(v_bruto) > 30 THEN
        v_nome := btrim(left(v_bruto, 30));
        IF NOT v_bruto = ANY(v_cortadas) THEN
          v_cortadas := v_cortadas || v_bruto;
        END IF;
      END IF;

      SELECT id INTO v_tag FROM appointment_tags
       WHERE clinic_id = p_clinic AND lower(btrim(name)) = lower(btrim(v_nome));
      CONTINUE WHEN v_tag = ANY(v_ids);
      IF cardinality(v_ids) >= 10 THEN
        v_sobra := v_sobra || v_nome;
        CONTINUE;
      END IF;

      IF v_tag IS NULL THEN
        v_cor := CASE WHEN v_criadas < cardinality(v_livres) THEN v_livres[v_criadas + 1]
                      ELSE v_paleta[(v_criadas - cardinality(v_livres)) % 8 + 1] END;
        INSERT INTO appointment_tags (clinic_id, name, color) VALUES (p_clinic, v_nome, v_cor)
          ON CONFLICT DO NOTHING
          RETURNING id INTO v_tag;
        IF v_tag IS NULL THEN
          -- Criada ao mesmo tempo em outra tela: usa a que ficou.
          SELECT id INTO v_tag FROM appointment_tags
           WHERE clinic_id = p_clinic AND lower(btrim(name)) = lower(btrim(v_nome));
          CONTINUE WHEN v_tag IS NULL OR v_tag = ANY(v_ids);
        ELSE
          v_criadas := v_criadas + 1;
        END IF;
      END IF;
      v_ids := v_ids || v_tag;
    END LOOP;

    IF v_ids IS DISTINCT FROM v_consulta.tag_ids THEN
      UPDATE appointments SET tag_ids = v_ids WHERE id = v_consulta.id;
      v_alteradas := v_alteradas + 1;
    END IF;
    IF cardinality(v_sobra) > 0 THEN
      v_sobras := v_sobras || jsonb_build_array(jsonb_build_object('consulta', v_consulta.id, 'etiquetas', to_jsonb(v_sobra)));
    END IF;
  END LOOP;

  RETURN jsonb_build_object('consultas', v_alteradas, 'etiquetas_criadas', v_criadas,
                            'cortadas', to_jsonb(v_cortadas), 'sobras', v_sobras);
END;
$fn$;
-- Só o dono roda (SQL Editor) ou o importador, com a service role; usuários logados não.
REVOKE ALL ON FUNCTION public.converter_etiquetas_codental(UUID, DATE, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.converter_etiquetas_codental(UUID, DATE, TEXT) TO service_role;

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
-- Só nas clínicas sem nenhuma etiqueta: rodar o arquivo de novo não traz de volta a padrão
-- que a clínica apagou. Clínicas novas ganham as padrões pelo criar_clinica_cadastro.
DO $seed$
BEGIN
  PERFORM public.seed_appointment_tags(c.id) FROM clinics c
   WHERE NOT EXISTS (SELECT 1 FROM appointment_tags t WHERE t.clinic_id = c.id);
END
$seed$;

COMMIT;
