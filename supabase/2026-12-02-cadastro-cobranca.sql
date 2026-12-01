-- ============================================================
-- CADASTRO E COBRANÇA DA PLATAFORMA (etapa 3)
-- Acrescenta: em clinics, signup_pending (cadastro ainda não confirmado; apagado em 7
-- dias se continuar assim) e cancel_at (fim do período pago de quem cancelou), e a
-- assinatura do Asaas única por clínica. Tabelas só do servidor: subscription_payments
-- (cobranças da assinatura no Asaas), subscription_events (webhooks recebidos, um por
-- evento) e signup_attempts (limite de tentativas do cadastro; IP só como hash).
-- O cadastro passa a ser da rota /api/public/cadastro: ela cria o login e chama
-- criar_clinica_cadastro (service role), que cria tudo de uma vez — clínica em teste
-- no plano escolhido (público e ativo), profissional, mensagens, cargos, Dono e o
-- evento — com um teste grátis por CPF/CNPJ. O gatilho de auth.users (handle_new_user)
-- fica ligado, mas não cria mais nada.
-- signup_pending e cancel_at não entram no GRANT UPDATE por coluna de clinics (só o
-- servidor grava).
--
-- Ordem no arquivo: colunas de clinics → tabelas novas → criar_clinica_cadastro →
-- handle_new_user.
-- Ordem: etapa 1 (2026-11-29-cargos-usuarios.sql), etapa 2 (2026-12-01-planos-admin.sql)
-- e depois este, uma vez cada, nessa ordem. Nunca rodar de novo os arquivos das etapas 1
-- e 2 depois deste (religariam o cadastro pelo gatilho). Este pode rodar mais de uma vez.
-- Como usar: Supabase Dashboard > SQL Editor > New query > cole este arquivo > Run.
-- ============================================================

BEGIN;

-- ── Cadastro e cancelamento em clinics ──────────────────────
-- signup_pending: cadastro feito e ainda não confirmado (e-mail); a limpeza só apaga
-- clínica (e login) com signup_pending = true. cancel_at: último dia do período pago de
-- quem cancelou (fica ativa até lá). Nenhuma das duas é alterável pelo usuário.

ALTER TABLE clinics ADD COLUMN IF NOT EXISTS signup_pending BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS cancel_at DATE;
CREATE UNIQUE INDEX IF NOT EXISTS clinics_asaas_subscription_uidx ON clinics (asaas_subscription_id) WHERE asaas_subscription_id IS NOT NULL;

-- ── Cobrança da plataforma (só o servidor) ──────────────────
-- RLS ligada, sem policy e nenhum privilégio para anon/authenticated.
-- subscription_payments: cobranças da assinatura da clínica no Asaas (uma linha por
--   cobrança; deleted = removida no Asaas, ignorada no cálculo da situação).
-- subscription_events: webhooks do Asaas; asaas_event_id único (evento repetido não é
--   processado duas vezes). Fica mesmo se a clínica for apagada.
-- signup_attempts: tentativas de cadastro, para limitar por IP (hash SHA-256) e e-mail.

CREATE TABLE IF NOT EXISTS subscription_payments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id             UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  asaas_payment_id      TEXT NOT NULL,
  asaas_subscription_id TEXT,
  due_date              DATE NOT NULL,
  value_cents           INTEGER NOT NULL,
  status                TEXT NOT NULL,
  invoice_url           TEXT,
  paid_at               DATE,
  deleted               BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (clinic_id, asaas_payment_id)
);

CREATE TABLE IF NOT EXISTS subscription_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asaas_event_id TEXT NOT NULL UNIQUE,
  clinic_id      UUID REFERENCES clinics(id) ON DELETE SET NULL,
  event          TEXT NOT NULL,
  payload        JSONB NOT NULL DEFAULT '{}',
  received_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS signup_attempts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip_hash    TEXT NOT NULL,
  email      TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS signup_attempts_ip_idx ON signup_attempts (ip_hash, created_at);
CREATE INDEX IF NOT EXISTS signup_attempts_email_idx ON signup_attempts (email, created_at);

ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE signup_attempts       ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE subscription_payments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE subscription_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE signup_attempts FROM PUBLIC, anon, authenticated;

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

-- ── Gatilho de auth.users: não cria mais nada ───────────────
-- O cadastro agora é da rota /api/public/cadastro (criar_clinica_cadastro); convite e
-- Admin da plataforma já não ganhavam clínica. O gatilho continua ligado e só devolve
-- a linha, para um login criado por fora (painel, convite) não ganhar clínica.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
-- Não cria nada: o cadastro é da rota /api/public/cadastro (criar_clinica_cadastro).
BEGIN
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

COMMIT;
