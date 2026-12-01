-- ============================================================
-- PLANOS E SITUAÇÃO DA CLÍNICA (etapa 2)
-- Acrescenta: plans (planos da plataforma, só leitura para os logins), as colunas de
-- plano, situação e cobrança em clinics, e faz o plano e a situação entrarem no nível
-- de acesso: módulo fora do plano = none (inclusive o Dono); clínica suspensa,
-- cancelada ou com teste vencido = somente leitura (write vira read).
-- Também: meu_acesso com situação e plano, cadastro novo nasce em teste, limite de
-- profissionais do plano, despesas recorrentes paradas em clínica bloqueada, GRANT
-- UPDATE só nas colunas de clinics que o app grava, e o plano Fundadora para as
-- clínicas que já existiam (ficam ativas).
--
-- Rodar depois de 2026-11-29-cargos-usuarios.sql. Pode rodar mais de uma vez.
-- Como usar: Supabase Dashboard > SQL Editor > New query > cole este arquivo > Run.
-- ============================================================

BEGIN;

-- ── Planos ──────────────────────────────────────────────────
-- Cadastrados pelo Admin da plataforma (servidor). modules = módulos opcionais
-- liberados (os essenciais valem sempre). max_professionals nulo = sem limite.
-- public = aparece no site/cadastro; o cadastro novo usa o público ativo de menor sort_order.

CREATE TABLE IF NOT EXISTS plans (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT NOT NULL,
  description       TEXT,
  price_cents       INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  max_professionals INTEGER CHECK (max_professionals > 0),
  trial_days        INTEGER NOT NULL DEFAULT 14 CHECK (trial_days BETWEEN 0 AND 90),
  modules           TEXT[] NOT NULL DEFAULT '{}',
  public            BOOLEAN NOT NULL DEFAULT FALSE,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS plans_name_uidx ON plans (lower(name));

-- Todos os logins leem os planos (nome e módulos aparecem no app); só o servidor grava.
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "plans_ler" ON plans;
CREATE POLICY "plans_ler" ON plans FOR SELECT TO authenticated
  USING (true);
REVOKE ALL ON TABLE plans FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE plans TO authenticated;

-- ── Situação da clínica ─────────────────────────────────────
-- status: em_teste, ativa, atrasada, suspensa, cancelada. trial_ends_at: último dia do
-- teste (data de São Paulo). manual_suspension: suspensa pelo Admin (não volta sozinha).
-- billing_* e asaas_* ficam vazias até a cobrança da plataforma (etapa 3).
-- Nenhuma destas colunas é alterável pelo usuário (GRANT por coluna, no fim do arquivo).

ALTER TABLE clinics ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES plans(id);
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'em_teste'
  CHECK (status IN ('em_teste','ativa','atrasada','suspensa','cancelada'));
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS trial_ends_at DATE;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS manual_suspension BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS grace_days INTEGER NOT NULL DEFAULT 10
  CHECK (grace_days BETWEEN 1 AND 60);
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS delete_after DATE;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS billing_document TEXT;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS billing_email TEXT;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS billing_method TEXT
  CHECK (billing_method IN ('cartao','pix_boleto'));
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS asaas_customer_id TEXT;
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS asaas_subscription_id TEXT;
CREATE INDEX IF NOT EXISTS clinics_plan_idx ON clinics (plan_id);

-- ── Módulos essenciais ──────────────────────────────────────
-- Valem em qualquer plano. Deve ficar igual a MODULOS_ESSENCIAIS em
-- src/lib/acesso/modulos.ts (há um teste).

CREATE OR REPLACE FUNCTION public.modulos_essenciais()
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT ARRAY['agenda','pacientes','prontuario','orcamentos','financeiro','relatorios','configuracoes']::TEXT[]
$fn$;
REVOKE ALL ON FUNCTION public.modulos_essenciais() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.modulos_essenciais() TO authenticated, service_role;

-- ── Clínica bloqueada (somente leitura) ─────────────────────
-- Suspensa, cancelada, ou em teste com o teste já vencido (data < hoje em São Paulo).
-- Igual a clinicaBloqueada em src/lib/plataforma/situacao.ts.

CREATE OR REPLACE FUNCTION public.clinica_bloqueada(p_clinic UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT COALESCE((
    SELECT c.status IN ('suspensa','cancelada')
           OR (c.status = 'em_teste' AND c.trial_ends_at < (now() AT TIME ZONE 'America/Sao_Paulo')::date)
    FROM clinics c
    WHERE c.id = p_clinic
  ), false)
$fn$;
REVOKE ALL ON FUNCTION public.clinica_bloqueada(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinica_bloqueada(uuid) TO authenticated, service_role;

-- ── Módulo liberado pelo plano ──────────────────────────────
-- Sem plano = sem restrição; essencial = sempre; senão, o módulo precisa estar em plans.modules.

CREATE OR REPLACE FUNCTION public.modulo_no_plano(p_clinic UUID, p_modulo TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT p_modulo = ANY(public.modulos_essenciais())
         OR COALESCE((
              SELECT p_modulo = ANY(pl.modules)
              FROM clinics c
              JOIN plans pl ON pl.id = c.plan_id
              WHERE c.id = p_clinic
            ), true)
$fn$;
REVOKE ALL ON FUNCTION public.modulo_no_plano(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.modulo_no_plano(uuid, text) TO authenticated, service_role;

-- ── Nível de acesso ─────────────────────────────────────────
-- Nível do usuário logado num módulo da clínica: write para o Dono; senão o que o
-- cargo diz; none sem vínculo ativo. Depois o plano e a situação: módulo fora do
-- plano = none (inclusive para o Dono); clínica bloqueada rebaixa write para read.
-- Único lugar que decide o nível.

CREATE OR REPLACE FUNCTION public.nivel_efetivo(p_clinic UUID, p_modulo TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT CASE
           WHEN v.nivel = 'none' OR NOT public.modulo_no_plano(p_clinic, p_modulo) THEN 'none'
           WHEN v.nivel = 'write' AND public.clinica_bloqueada(p_clinic) THEN 'read'
           ELSE v.nivel
         END
  FROM (
    SELECT COALESCE((
      SELECT CASE
               WHEN r.is_owner THEN 'write'
               WHEN r.permissions->>p_modulo IN ('read','write') THEN r.permissions->>p_modulo
               ELSE 'none'
             END
      FROM clinic_users cu
      JOIN clinic_roles r ON r.id = cu.role_id AND r.clinic_id = cu.clinic_id
      WHERE cu.user_id = auth.uid() AND cu.clinic_id = p_clinic AND cu.active
    ), 'none') AS nivel
  ) v
$fn$;
REVOKE ALL ON FUNCTION public.nivel_efetivo(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nivel_efetivo(uuid, text) TO authenticated;

-- ── Meu acesso ──────────────────────────────────────────────
-- Vínculo do usuário logado (inclusive inativo, com active:false), ou null.
-- Com a situação da clínica (status, trial_ends_at, somente_leitura), o plano
-- ({id, name} ou null) e os módulos liberados pelo plano (todos sem plano).

CREATE OR REPLACE FUNCTION public.meu_acesso()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT jsonb_build_object(
    'clinic_id', cu.clinic_id,
    'clinic_name', c.name,
    'role_id', r.id,
    'role_name', r.name,
    'is_owner', r.is_owner,
    'active', cu.active,
    'professional_id', cu.professional_id,
    'professional_name', p.name,
    'permissoes', (SELECT jsonb_object_agg(m, public.nivel_efetivo(cu.clinic_id, m))
                   FROM unnest(public.modulos_sistema()) m),
    'status', c.status,
    'trial_ends_at', c.trial_ends_at,
    'somente_leitura', public.clinica_bloqueada(cu.clinic_id),
    'plano', CASE WHEN pl.id IS NULL THEN NULL
                  ELSE jsonb_build_object('id', pl.id, 'name', pl.name) END,
    'modulos_plano', (SELECT COALESCE(jsonb_agg(t.m ORDER BY t.i), '[]'::jsonb)
                      FROM unnest(public.modulos_sistema()) WITH ORDINALITY AS t(m, i)
                      WHERE public.modulo_no_plano(cu.clinic_id, t.m))
  )
  FROM clinic_users cu
  JOIN clinics c ON c.id = cu.clinic_id
  JOIN clinic_roles r ON r.id = cu.role_id
  LEFT JOIN professionals p ON p.id = cu.professional_id
  LEFT JOIN plans pl ON pl.id = c.plan_id
  WHERE cu.user_id = auth.uid()
$fn$;
REVOKE ALL ON FUNCTION public.meu_acesso() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meu_acesso() TO authenticated;

-- ── Cadastro: cria clínica + profissional + cargos + Dono ───
-- A tela /register envia name e clinic_name em user_metadata. O convite do servidor
-- cria o login com convite = 'true': esse login não ganha clínica (o servidor cria o
-- vínculo em clinic_users). Qualquer um pode pôr convite = 'true' num cadastro público,
-- mas fica sem clínica e sem acesso; e o convite (auth_user_by_email_any) só trata como
-- conta existente um login confirmado: pré-cadastro não confirmado sem vínculo é apagado antes.
-- A clínica nasce em teste, no plano público ativo de menor sort_order (nenhum = sem
-- plano), com o teste até hoje (São Paulo) + trial_days do plano (14 sem plano).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  new_clinic_id UUID;
  new_prof_id   UUID;
  v_nome        TEXT;
  v_dono        UUID;
  v_plano       UUID;
  v_dias        INTEGER;
BEGIN
  IF NEW.raw_user_meta_data->>'convite' = 'true'
     OR EXISTS (SELECT 1 FROM clinic_users WHERE user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  v_nome := COALESCE(NULLIF(NEW.raw_user_meta_data->>'name', ''), NEW.email);

  SELECT id, trial_days INTO v_plano, v_dias
  FROM plans
  WHERE public AND active
  ORDER BY sort_order, created_at, id
  LIMIT 1;

  INSERT INTO clinics (name, status, plan_id, trial_ends_at)
  VALUES (COALESCE(NULLIF(NEW.raw_user_meta_data->>'clinic_name', ''), 'Minha Clínica'),
          'em_teste', v_plano,
          (now() AT TIME ZONE 'America/Sao_Paulo')::date + COALESCE(v_dias, 14))
  RETURNING id INTO new_clinic_id;

  INSERT INTO professionals (clinic_id, user_id, name)
  VALUES (new_clinic_id, NEW.id, v_nome)
  RETURNING id INTO new_prof_id;

  PERFORM public.seed_message_settings(new_clinic_id);

  v_dono := public.seed_clinic_roles(new_clinic_id);

  INSERT INTO clinic_users (clinic_id, user_id, role_id, professional_id, name)
  VALUES (new_clinic_id, NEW.id, v_dono, new_prof_id, v_nome);

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ── Gerar despesas recorrentes (service role) ───────────────
-- Para cada recorrência da clínica (travadas em ordem de id), gera os meses M desde
-- greatest(start_month, generated_until + 1 mês) até o mês atual de São Paulo + 5
-- meses, sem passar de end_month. Cada M vira uma despesa 'pending' com os dados da
-- recorrência e vencimento make_date(ano(M), mês(M), least(dia, último dia de M)).
-- generated_until avança até o último M do intervalo: uma despesa apagada não volta.
-- Devolve quantas despesas foram criadas. Clínica bloqueada: não gera (devolve 0).

CREATE OR REPLACE FUNCTION public.generate_recurring_expenses(
  p_clinic_id UUID
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_mes_atual DATE := date_trunc('month', (now() AT TIME ZONE 'America/Sao_Paulo')::date)::date;
  v_rec       expense_recurrences%ROWTYPE;
  v_inicio    DATE;
  v_fim       DATE;
  v_n         INTEGER;
  v_total     INTEGER := 0;
BEGIN
  -- Clínica bloqueada (suspensa, cancelada ou teste vencido): não gera nada.
  IF public.clinica_bloqueada(p_clinic_id) THEN
    RETURN 0;
  END IF;

  FOR v_rec IN
    SELECT * FROM expense_recurrences
    WHERE clinic_id = p_clinic_id
    ORDER BY id
    FOR UPDATE
  LOOP
    v_inicio := greatest(v_rec.start_month,
                         coalesce((v_rec.generated_until + interval '1 month')::date, v_rec.start_month));
    v_fim := (v_mes_atual + interval '5 months')::date;
    IF v_rec.end_month IS NOT NULL AND v_rec.end_month < v_fim THEN
      v_fim := v_rec.end_month;
    END IF;

    CONTINUE WHEN v_inicio > v_fim;

    INSERT INTO expenses (clinic_id, description, amount, category, deduction_group,
                          payment_method, status, due_date, recurrence_id, recurrence_month)
    SELECT p_clinic_id, v_rec.description, v_rec.amount, v_rec.category, v_rec.deduction_group,
           v_rec.payment_method, 'pending',
           make_date(extract(year from m.mes)::int, extract(month from m.mes)::int,
                     least(v_rec.day_of_month,
                           extract(day from (m.mes + interval '1 month' - interval '1 day'))::int)),
           v_rec.id, m.mes
    FROM (
      SELECT g::date AS mes
      FROM generate_series(v_inicio::timestamp, v_fim::timestamp, interval '1 month') AS g
    ) AS m
    ON CONFLICT (recurrence_id, recurrence_month) DO NOTHING;

    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_total := v_total + v_n;

    UPDATE expense_recurrences
    SET generated_until = v_fim
    WHERE id = v_rec.id AND clinic_id = p_clinic_id;
  END LOOP;

  RETURN v_total;
END;
$fn$;
REVOKE ALL ON FUNCTION public.generate_recurring_expenses(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_recurring_expenses(UUID) TO service_role;

-- ── Limite de profissionais do plano ────────────────────────
-- Conta as linhas de professionals da clínica (quem tem agenda). max_professionals
-- nulo (ou clínica sem plano) = sem limite. Trava a linha da clínica para dois
-- cadastros ao mesmo tempo não passarem do limite.

CREATE OR REPLACE FUNCTION public.professionals_limite()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_max INTEGER;
BEGIN
  SELECT pl.max_professionals INTO v_max
  FROM clinics c
  JOIN plans pl ON pl.id = c.plan_id
  WHERE c.id = NEW.clinic_id
  FOR UPDATE OF c;

  IF v_max IS NOT NULL
     AND (SELECT count(*) FROM professionals WHERE clinic_id = NEW.clinic_id) >= v_max THEN
    RAISE EXCEPTION 'LIMITE_PROFISSIONAIS'
      USING HINT = format('O plano permite até %s dentistas.', v_max);
  END IF;

  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.professionals_limite() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS professionals_limite ON professionals;
CREATE TRIGGER professionals_limite
  BEFORE INSERT ON professionals
  FOR EACH ROW EXECUTE FUNCTION public.professionals_limite();

-- ── Colunas de clinics que o usuário altera ─────────────────
-- Só as que o app grava (COLUNAS_CLINICA_EDITAVEIS em src/lib/plataforma/clinica.ts;
-- há um teste). Plano, situação e cobrança ficam só para o servidor.

REVOKE UPDATE ON TABLE clinics FROM PUBLIC, anon, authenticated;
GRANT UPDATE (name, cnpj, phone, address, budget_validity_days, messaging_config, card_rates, agent_config) ON clinics TO authenticated;

-- ── Plano Fundadora e clínicas que já existiam ──────────────
-- Fundadora: não público, todos os módulos, preço 0, sem limite, sem teste.
-- As clínicas de antes deste arquivo (sem plano, em_teste e sem data de teste, que é
-- como a coluna nova as deixa) passam para a Fundadora, ativas. Cadastro novo sempre
-- tem trial_ends_at, então rodar de novo não muda nada.

DO $fund$
DECLARE
  v_fundadora UUID;
  v_n         INTEGER;
BEGIN
  INSERT INTO plans (name, description, price_cents, max_professionals, trial_days, modules, public, active, sort_order)
  VALUES ('Fundadora', 'Clínicas que já usavam o sistema antes dos planos.', 0, NULL, 0,
          ARRAY['convenios','mensagens','agente_ia','protese','estoque']::TEXT[], false, true, 0)
  ON CONFLICT ((lower(name))) DO NOTHING;

  SELECT id INTO v_fundadora FROM plans WHERE lower(name) = 'fundadora';

  UPDATE clinics SET plan_id = v_fundadora, status = 'ativa'
  WHERE plan_id IS NULL AND status = 'em_teste' AND trial_ends_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  RAISE NOTICE 'Planos: % clínica(s) passaram para o plano Fundadora (ativa).', v_n;
END $fund$;

COMMIT;
