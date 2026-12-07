-- ============================================================
-- PORTAL DO PACIENTE
-- Acrescenta: as tabelas patient_portal_links (um link ativo por paciente, com
-- contadores de erro e bloqueio) e portal_events (acessos e ações), a coluna
-- clinics.portal_config, as funções portal_registrar_erro, portal_registrar_acerto e
-- portal_garantir_link, uma nova versão de book_whatsapp_appointment (parâmetro
-- p_source: 'whatsapp' ou 'portal'), o módulo portal_paciente em todos os planos e
-- uma nova versão de excluir_paciente (link e eventos do portal não impedem a exclusão).
-- Tudo é acessado só pelo servidor (service role).
-- Rode depois de supabase/2026-12-04-etiquetas-consulta.sql.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run. Pode rodar mais de uma vez.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

-- ── Links do portal ─────────────────────────────────────────
-- Um link ativo por paciente. Tudo é acessado só pelo servidor (service role):
-- RLS ligada sem policies e sem permissão para anon/authenticated.

CREATE TABLE IF NOT EXISTS patient_portal_links (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  token           TEXT NOT NULL UNIQUE,
  session_version INTEGER NOT NULL DEFAULT 1,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  total_failed    INTEGER NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  blocked_at      TIMESTAMPTZ,
  revoked_at      TIMESTAMPTZ,
  last_access_at  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS patient_portal_links_ativo_uidx
  ON patient_portal_links (patient_id) WHERE revoked_at IS NULL;

ALTER TABLE patient_portal_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE patient_portal_links FROM PUBLIC, anon, authenticated;

-- ── Eventos do portal (acessos, erros e ações do paciente) ──

CREATE TABLE IF NOT EXISTS portal_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id      UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id     UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  link_id        UUID REFERENCES patient_portal_links(id) ON DELETE SET NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('acesso_ok','acesso_erro','travado','confirmou','remarcou','desmarcou','marcou','abriu_pagamento')),
  appointment_id UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_events_paciente_idx ON portal_events (clinic_id, patient_id, created_at DESC);

ALTER TABLE portal_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE portal_events FROM PUBLIC, anon, authenticated;

-- Configuração do portal por clínica: só o servidor grava (fora das colunas editáveis).
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS portal_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ── Tentativas de acesso (service role) ─────────────────────
-- portal_registrar_erro conta o erro de forma atômica e devolve:
--   'ok'        → ainda pode tentar
--   'espera'    → 5 erros seguidos: espera de 15 minutos
--   'bloqueado' → 10 erros acumulados: link bloqueado até a clínica liberar
-- portal_registrar_acerto: ver abaixo.

CREATE OR REPLACE FUNCTION public.portal_registrar_erro(p_link UUID, p_now TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_total INTEGER;
  v_falhas INTEGER;
BEGIN
  UPDATE patient_portal_links l SET
    total_failed    = l.total_failed + 1,
    blocked_at      = CASE WHEN l.total_failed + 1 >= 10 THEN p_now ELSE l.blocked_at END,
    locked_until    = CASE WHEN l.total_failed + 1 < 10 AND l.failed_attempts + 1 >= 5
                           THEN p_now + interval '15 minutes' ELSE l.locked_until END,
    failed_attempts = CASE WHEN l.total_failed + 1 < 10 AND l.failed_attempts + 1 >= 5
                           THEN 0 ELSE l.failed_attempts + 1 END
  WHERE l.id = p_link
  RETURNING l.total_failed, l.failed_attempts INTO v_total, v_falhas;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LINK_INVALIDO';
  END IF;

  IF v_total >= 10 THEN RETURN 'bloqueado'; END IF;
  IF v_falhas = 0 THEN RETURN 'espera'; END IF;
  RETURN 'ok';
END;
$fn$;

-- portal_registrar_acerto é atômico: com o link bloqueado ou em espera não muda nada e
-- devolve 'bloqueado' ou 'espera' (acertos concorrentes não furam a trava). Senão zera os
-- contadores, carimba o último acesso e devolve 'ok'. Link inexistente: LINK_INVALIDO.
DROP FUNCTION IF EXISTS public.portal_registrar_acerto(UUID, TIMESTAMPTZ);
CREATE FUNCTION public.portal_registrar_acerto(p_link UUID, p_now TIMESTAMPTZ)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_ok UUID;
  v_blocked TIMESTAMPTZ;
  v_locked TIMESTAMPTZ;
BEGIN
  UPDATE patient_portal_links l
  SET failed_attempts = 0, total_failed = 0, locked_until = NULL, last_access_at = p_now
  WHERE l.id = p_link
    AND l.blocked_at IS NULL
    AND (l.locked_until IS NULL OR l.locked_until <= p_now)
  RETURNING l.id INTO v_ok;
  IF FOUND THEN RETURN 'ok'; END IF;

  SELECT l.blocked_at, l.locked_until INTO v_blocked, v_locked
  FROM patient_portal_links l WHERE l.id = p_link;
  IF NOT FOUND THEN RAISE EXCEPTION 'LINK_INVALIDO'; END IF;
  IF v_blocked IS NOT NULL THEN RETURN 'bloqueado'; END IF;
  RETURN 'espera';
END;
$fn$;

-- ── Link ativo do paciente (service role) ───────────────────
-- Devolve o link ativo ou cria um com p_token. Duas chamadas ao mesmo tempo acabam
-- no mesmo link (ON CONFLICT no índice parcial e nova leitura).

CREATE OR REPLACE FUNCTION public.portal_garantir_link(p_clinic UUID, p_patient UUID, p_token TEXT)
RETURNS TABLE(id UUID, token TEXT)
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM patients p WHERE p.id = p_patient AND p.clinic_id = p_clinic) THEN
    RAISE EXCEPTION 'CONSULTA_INVALIDA';
  END IF;

  INSERT INTO patient_portal_links (clinic_id, patient_id, token)
  VALUES (p_clinic, p_patient, p_token)
  ON CONFLICT (patient_id) WHERE revoked_at IS NULL DO NOTHING;

  RETURN QUERY
    SELECT l.id, l.token FROM patient_portal_links l
    WHERE l.patient_id = p_patient AND l.revoked_at IS NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.portal_registrar_erro(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_registrar_erro(UUID, TIMESTAMPTZ) TO service_role;
REVOKE ALL ON FUNCTION public.portal_registrar_acerto(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_registrar_acerto(UUID, TIMESTAMPTZ) TO service_role;
REVOKE ALL ON FUNCTION public.portal_garantir_link(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.portal_garantir_link(UUID, UUID, TEXT) TO service_role;

-- ── Marcar (ou remarcar) pelo WhatsApp ou pelo portal ───────
-- Mesma função de 2026-11-26-cancelado-por.sql, com p_source ('whatsapp' ou 'portal').
-- Remarcando, a consulta nova herda a origem da antiga. Marcação nova pelo portal com outra
-- futura do portal já marcada: LIMITE_PORTAL. A versão de 7 parâmetros sai
-- (senão as duas ficariam no banco e a chamada sem p_source ficaria ambígua).

DROP FUNCTION IF EXISTS public.book_whatsapp_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.book_whatsapp_appointment(
  p_clinic_id UUID, p_patient_id UUID, p_professional_id UUID,
  p_start TIMESTAMPTZ, p_end TIMESTAMPTZ, p_procedure TEXT,
  p_replace_id UUID DEFAULT NULL,
  p_source TEXT DEFAULT 'whatsapp'
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_id UUID;
  v_source TEXT := p_source;
BEGIN
  -- Marcação nova pelo portal: trava por paciente antes da trava por profissional (sempre nessa
  -- ordem, para não haver espera cruzada) e garante uma só consulta futura marcada pelo portal.
  IF p_source = 'portal' AND p_replace_id IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(p_patient_id::text));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_professional_id::text));

  IF p_source IS NULL OR p_source NOT IN ('whatsapp','portal')
     OR p_start IS NULL OR p_end IS NULL OR p_end <= p_start
     OR NOT EXISTS (SELECT 1 FROM professionals WHERE id = p_professional_id AND clinic_id = p_clinic_id)
     OR NOT EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id AND clinic_id = p_clinic_id)
     OR (p_replace_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM appointments
          WHERE id = p_replace_id AND clinic_id = p_clinic_id AND patient_id = p_patient_id
            AND status IN ('scheduled','confirmed')))
  THEN
    RAISE EXCEPTION 'CONSULTA_INVALIDA';
  END IF;

  IF p_source = 'portal' AND p_replace_id IS NULL AND EXISTS (
    SELECT 1 FROM appointments
    WHERE clinic_id = p_clinic_id AND patient_id = p_patient_id AND source = 'portal'
      AND status IN ('scheduled','confirmed') AND start_time > now()
  ) THEN
    RAISE EXCEPTION 'LIMITE_PORTAL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM appointments
    WHERE clinic_id = p_clinic_id
      AND professional_id = p_professional_id
      AND status NOT IN ('cancelled','no_show')
      AND (p_replace_id IS NULL OR id <> p_replace_id)
      AND start_time < p_end AND end_time > p_start
  ) THEN
    RAISE EXCEPTION 'HORARIO_OCUPADO';
  END IF;

  IF p_replace_id IS NOT NULL THEN
    SELECT source INTO v_source FROM appointments WHERE id = p_replace_id;
  END IF;

  INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time, status, procedure, source)
  VALUES (p_clinic_id, p_patient_id, p_professional_id, p_start, p_end, 'scheduled', p_procedure, v_source)
  RETURNING id INTO v_id;

  IF p_replace_id IS NOT NULL THEN
    UPDATE appointments SET status = 'cancelled', cancelled_by = 'patient'
    WHERE id = p_replace_id AND clinic_id = p_clinic_id AND patient_id = p_patient_id
      AND status IN ('scheduled','confirmed');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'CONSULTA_INVALIDA';
    END IF;
  END IF;

  RETURN v_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.book_whatsapp_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_whatsapp_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, UUID, TEXT) TO service_role;

-- ── Módulo "portal_paciente" nos planos ─────────────────────
-- Todo plano que existe passa a incluir o portal; plano novo já nasce com ele.

UPDATE plans SET modules = array_append(modules, 'portal_paciente')
WHERE NOT ('portal_paciente' = ANY(modules));
ALTER TABLE plans ALTER COLUMN modules SET DEFAULT '{portal_paciente}';

-- ── Modelos padrão com o link do portal (só clínicas criadas daqui em diante; textos salvos não mudam) ──

CREATE OR REPLACE FUNCTION public.seed_message_settings(p_clinic UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  INSERT INTO message_settings (clinic_id, type, enabled, template, config) VALUES
  (p_clinic, 'confirmation', FALSE, 'Olá, {paciente}! Sua consulta na {clinica} está marcada para {data} às {hora} com {profissional}.

Responda *1* para confirmar ou *2* para desmarcar.

Veja, confirme ou remarque: {portal}', '{"offset_hours":24}'),
  (p_clinic, 'reminder', FALSE, 'Olá, {paciente}! Lembrete: sua consulta na {clinica} é hoje às {hora}. Até logo!

Veja, confirme ou remarque: {portal}', '{"offset_hours":2}'),
  (p_clinic, 'recall', FALSE, 'Olá, {paciente}! Já faz um tempo desde sua última visita à {clinica}. Que tal agendar sua revisão? É só responder esta mensagem.', '{"offset_months":6}'),
  (p_clinic, 'birthday', FALSE, 'Feliz aniversário, {paciente}! 🎉 A equipe da {clinica} deseja um dia muito especial para você.', '{}'),
  (p_clinic, 'charge', FALSE, 'Olá, {paciente}. Identificamos um pagamento de {valor} com vencimento em {vencimento} ainda em aberto na {clinica}. Se já pagou, desconsidere esta mensagem.

{link}', '{"offset_days":[1,7]}'),
  (p_clinic, 'payment_due', FALSE, 'Olá, {paciente}! Sua parcela de {valor} na {clinica} vence em {vencimento}. Pague por aqui: {link}', '{"offset_days":[3]}'),
  (p_clinic, 'budget', TRUE, 'Olá, {paciente}! Segue seu orçamento da {clinica}, no valor de {valor}. Para ver os detalhes e aprovar: {link}', '{}'),
  (p_clinic, 'budget_reminder', TRUE, 'Olá, {paciente}! Seu orçamento na {clinica} ainda está disponível até {vencimento}. Para ver e aprovar: {link}', '{"offset_days":[3,7]}')
  ON CONFLICT (clinic_id, type) DO NOTHING;
END;
$fn$;

-- Só o servidor/trigger chama; usuários logados não.
REVOKE ALL ON FUNCTION public.seed_message_settings(UUID) FROM PUBLIC, anon, authenticated;

-- ── Excluir paciente: link do portal não é histórico ────────
-- Mesma função de supabase/2026-12-03-excluir-paciente.sql, mas patient_portal_links e
-- portal_events ficam fora da checagem de "outros registros" (já caem em cascata com o
-- paciente). Sem isso, depois de "Copiar link" o cadastro duplicado não podia ser excluído.

CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_clinic  UUID;
  v_nivel   TEXT;
  v_fk      RECORD;
  v_existe  BOOLEAN;
  v_tabelas TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT clinic_id INTO v_clinic FROM patients
   WHERE id = p_id AND clinic_id IN (SELECT public.user_clinic_ids())
   FOR UPDATE;
  IF v_clinic IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  END IF;
  -- Com cargos, só quem escreve em Pacientes. Sem cargos (produção antes dessa etapa),
  -- basta ser da clínica. Chamada dinâmica para a função existir nos dois bancos.
  IF to_regprocedure('public.nivel_efetivo(uuid,text)') IS NOT NULL THEN
    EXECUTE 'SELECT public.nivel_efetivo($1, $2)' INTO v_nivel USING v_clinic, 'pacientes';
    IF v_nivel IS DISTINCT FROM 'write' THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'sem_permissao');
    END IF;
  END IF;

  FOR v_fk IN
    SELECT n.nspname AS esquema, t.relname AS tabela, a.attname AS coluna
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.confrelid = 'public.patients'::regclass
       AND cardinality(c.conkey) = 1
       -- Link e eventos do portal não são histórico clínico: caem em cascata com o paciente
       -- (senão "Copiar link" num cadastro duplicado impediria excluí-lo).
       AND NOT (n.nspname = 'public' AND t.relname IN ('patient_portal_links', 'portal_events'))
     ORDER BY t.relname, a.attname
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1)', v_fk.esquema, v_fk.tabela, v_fk.coluna)
      INTO v_existe USING p_id;
    IF v_existe AND NOT (v_fk.tabela::TEXT = ANY (v_tabelas)) THEN
      v_tabelas := v_tabelas || v_fk.tabela::TEXT;
    END IF;
  END LOOP;
  -- Importação (Codental): import_links aponta para o paciente sem FK; apagar quebraria a reimportação.
  IF to_regclass('public.import_links') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM import_links WHERE clinic_id = v_clinic AND entity = 'paciente' AND target_id = p_id) THEN
      v_tabelas := v_tabelas || 'import_links'::TEXT;
    END IF;
  END IF;

  IF cardinality(v_tabelas) > 0 THEN
    SELECT array_agg(t ORDER BY t) INTO v_tabelas FROM unnest(v_tabelas) AS t;
    RETURN jsonb_build_object('ok', false, 'motivo', 'tem_historico', 'tabelas', to_jsonb(v_tabelas));
  END IF;
  DELETE FROM patients WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$fn$;
REVOKE ALL ON FUNCTION public.excluir_paciente(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_paciente(uuid) TO authenticated;
