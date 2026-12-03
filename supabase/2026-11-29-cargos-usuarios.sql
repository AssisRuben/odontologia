-- ============================================================
-- CARGOS E USUÁRIOS DA CLÍNICA
-- Acrescenta: clinic_roles (cargos e permissões por módulo) e clinic_users (quem
-- entra em qual clínica, com qual cargo), as funções de acesso que as policies usam
-- (nivel_efetivo, clinicas_leitura, clinicas_escrita, meu_acesso), a nova versão de
-- user_clinic_ids (agora lê clinic_users), o cadastro que cria o Dono e não cria
-- clínica para convidado, a trava do último Dono e a migração dos logins antigos:
-- cada professionals.user_id vira Dono da sua clínica.
-- Por fim troca as policies (RLS) de todas as tabelas da clínica e dos buckets de
-- documentos e comprovantes: cada uma passa a depender do módulo e do nível do cargo.
--
-- Pré-verificação: se um login aparece em mais de uma clínica, ou uma clínica tem
-- mais de um login, o arquivo para com erro, lista os ids e NADA muda. Deixe um só
-- login por clínica (professionals.user_id = NULL nos demais), rode de novo e convide
-- os outros em Configurações → Usuários. Só clínicas ainda sem nenhum vínculo em
-- clinic_users são migradas; rodar de novo não cria Donos.
--
-- ATENÇÃO: depois deste arquivo, NÃO rode de novo os SQLs antigos 2026-11-02-isolamento-por-clinica.sql,
-- 2026-11-02-whatsapp-automatico.sql, 2026-11-04-cobranca-asaas.sql, 2026-11-05-funil-orcamentos.sql
-- e 2026-11-05-livro-caixa.sql: eles recriam a função e as policies antigas.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run. Pode rodar mais de uma vez.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

BEGIN;

-- ── Tabelas ─────────────────────────────────────────────────
-- Só o servidor e as funções SECURITY DEFINER leem e escrevem: RLS ligada, sem policy.

CREATE TABLE IF NOT EXISTS clinic_roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  is_owner    BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (id, clinic_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS clinic_roles_clinic_name_uidx ON clinic_roles (clinic_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS clinic_roles_one_owner_uidx ON clinic_roles (clinic_id) WHERE is_owner;

CREATE TABLE IF NOT EXISTS clinic_users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id         UUID NOT NULL REFERENCES clinic_roles(id),
  professional_id UUID REFERENCES professionals(id) ON DELETE SET NULL,
  name            TEXT,
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  invited_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- O cargo é sempre da mesma clínica do vínculo.
  CONSTRAINT clinic_users_role_same_clinic FOREIGN KEY (role_id, clinic_id) REFERENCES clinic_roles (id, clinic_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS clinic_users_professional_uidx ON clinic_users (professional_id) WHERE professional_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS clinic_users_clinic_idx ON clinic_users (clinic_id);
CREATE INDEX IF NOT EXISTS clinic_users_role_idx ON clinic_users (role_id);

ALTER TABLE clinic_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE clinic_roles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE clinic_users FROM PUBLIC, anon, authenticated;

-- ── Módulos do sistema ──────────────────────────────────────
-- Deve ficar igual a MODULOS em src/lib/acesso/modulos.ts (há um teste).

CREATE OR REPLACE FUNCTION public.modulos_sistema()
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT ARRAY['agenda','pacientes','prontuario','orcamentos','financeiro','convenios','mensagens','agente_ia','protese','estoque','relatorios','configuracoes']::TEXT[]
$fn$;
REVOKE ALL ON FUNCTION public.modulos_sistema() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.modulos_sistema() TO authenticated, service_role;

-- ── Cargos prontos da clínica ───────────────────────────────
-- Cria Dono + Dentista + Recepcionista se faltarem e devolve o id do Dono.
-- As permissões devem ficar iguais a CARGOS_PRONTOS em src/lib/acesso/cargosProntos.ts
-- (há um teste). O Dono não precisa de permissões: is_owner vale escrita em tudo.

CREATE OR REPLACE FUNCTION public.seed_clinic_roles(p_clinic UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE v_dono UUID;
BEGIN
  SELECT id INTO v_dono FROM clinic_roles WHERE clinic_id = p_clinic AND is_owner;
  IF v_dono IS NULL THEN
    INSERT INTO clinic_roles (clinic_id, name, is_owner, permissions)
    VALUES (p_clinic, 'Dono', TRUE, '{}'::jsonb)
    RETURNING id INTO v_dono;
  END IF;

  -- cargo:Dentista
  INSERT INTO clinic_roles (clinic_id, name, permissions)
  SELECT p_clinic, 'Dentista', '{"agenda":"write","pacientes":"write","prontuario":"write","orcamentos":"write","financeiro":"none","convenios":"read","mensagens":"read","agente_ia":"none","protese":"write","estoque":"write","relatorios":"none","configuracoes":"none"}'::jsonb
  WHERE NOT EXISTS (SELECT 1 FROM clinic_roles WHERE clinic_id = p_clinic AND lower(name) = lower('Dentista'));

  -- cargo:Recepcionista
  INSERT INTO clinic_roles (clinic_id, name, permissions)
  SELECT p_clinic, 'Recepcionista', '{"agenda":"write","pacientes":"write","prontuario":"none","orcamentos":"write","financeiro":"write","convenios":"write","mensagens":"write","agente_ia":"write","protese":"write","estoque":"write","relatorios":"none","configuracoes":"none"}'::jsonb
  WHERE NOT EXISTS (SELECT 1 FROM clinic_roles WHERE clinic_id = p_clinic AND lower(name) = lower('Recepcionista'));

  RETURN v_dono;
END;
$fn$;
REVOKE ALL ON FUNCTION public.seed_clinic_roles(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_clinic_roles(UUID) TO service_role;

-- ── Migração dos logins antigos ─────────────────────────────
-- Roda antes de trocar user_clinic_ids e o cadastro: se a pré-verificação falhar,
-- nada do que já existe foi alterado. Rodar de novo não duplica nada.

DO $mig$
DECLARE
  v_multi   TEXT;
  v_ambig   TEXT;
  v_criados INTEGER;
BEGIN
  -- Só entram clínicas que ainda não têm nenhum vínculo: numa nova execução, um login
  -- removido de clinic_users (mas ainda em professionals.user_id) não volta como Dono.

  -- Logins que apareceriam como Dono em mais de uma clínica.
  SELECT string_agg(user_id::text, ', ' ORDER BY user_id) INTO v_multi FROM (
    SELECT p.user_id
    FROM professionals p
    WHERE p.user_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM clinic_users cu WHERE cu.user_id = p.user_id)
      AND NOT EXISTS (SELECT 1 FROM clinic_users cu2 WHERE cu2.clinic_id = p.clinic_id)
    GROUP BY p.user_id
    HAVING count(DISTINCT p.clinic_id) > 1
  ) x;

  -- Clínicas com mais de um login distinto.
  SELECT string_agg(clinic_id::text, ', ' ORDER BY clinic_id) INTO v_ambig FROM (
    SELECT p.clinic_id
    FROM professionals p
    WHERE p.user_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM clinic_users cu WHERE cu.user_id = p.user_id)
      AND NOT EXISTS (SELECT 1 FROM clinic_users cu2 WHERE cu2.clinic_id = p.clinic_id)
    GROUP BY p.clinic_id
    HAVING count(DISTINCT p.user_id) > 1
  ) x;

  IF v_multi IS NOT NULL OR v_ambig IS NOT NULL THEN
    RAISE EXCEPTION 'Migração de cargos parada. Nada foi alterado. Logins (user_id) em mais de uma clínica: [%]. Clínicas (clinic_id) com mais de um login: [%]. Cada clínica precisa de um único login para virar Dono: antes de rodar de novo, faça UPDATE professionals SET user_id = NULL nos logins que NÃO devem virar Dono (deixe só um por clínica, e cada login numa só clínica). Depois da migração, convide essas pessoas de novo em Configurações → Usuários.',
      COALESCE(v_multi, ''), COALESCE(v_ambig, '');
  END IF;

  PERFORM public.seed_clinic_roles(c.id) FROM clinics c;

  -- Em cada clínica ainda sem vínculos, o login vira Dono, ligado ao profissional mais antigo dele.
  INSERT INTO clinic_users (clinic_id, user_id, role_id, professional_id, name)
  SELECT DISTINCT ON (p.user_id) p.clinic_id, p.user_id, r.id, p.id, p.name
  FROM professionals p
  JOIN clinic_roles r ON r.clinic_id = p.clinic_id AND r.is_owner
  WHERE p.user_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM clinic_users cu WHERE cu.user_id = p.user_id)
    AND NOT EXISTS (SELECT 1 FROM clinic_users cu2 WHERE cu2.clinic_id = p.clinic_id)
  ORDER BY p.user_id, p.created_at, p.id
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_criados = ROW_COUNT;

  RAISE NOTICE 'Migração de cargos: % vínculo(s) criado(s) em clinic_users.', v_criados;
END $mig$;

-- ── Nível de acesso ─────────────────────────────────────────
-- Nível do usuário logado num módulo da clínica: write para o Dono; senão o que o
-- cargo diz; none sem vínculo ativo. Único lugar que decide o nível.

CREATE OR REPLACE FUNCTION public.nivel_efetivo(p_clinic UUID, p_modulo TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  -- etapa 2: plano e situação entram aqui
  SELECT COALESCE((
    SELECT CASE
             WHEN r.is_owner THEN 'write'
             WHEN r.permissions->>p_modulo IN ('read','write') THEN r.permissions->>p_modulo
             ELSE 'none'
           END
    FROM clinic_users cu
    JOIN clinic_roles r ON r.id = cu.role_id AND r.clinic_id = cu.clinic_id
    WHERE cu.user_id = auth.uid() AND cu.clinic_id = p_clinic AND cu.active
  ), 'none')
$fn$;
REVOKE ALL ON FUNCTION public.nivel_efetivo(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nivel_efetivo(uuid, text) TO authenticated;

-- Clínicas do usuário em que algum dos módulos pode ser lido.
CREATE OR REPLACE FUNCTION public.clinicas_leitura(p_modulos TEXT[])
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT cu.clinic_id
  FROM clinic_users cu
  WHERE cu.user_id = auth.uid() AND cu.active
    AND EXISTS (SELECT 1 FROM unnest(p_modulos) m
                WHERE public.nivel_efetivo(cu.clinic_id, m) IN ('read','write'))
$fn$;
REVOKE ALL ON FUNCTION public.clinicas_leitura(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinicas_leitura(text[]) TO authenticated;

-- Clínicas do usuário em que algum dos módulos pode ser alterado.
CREATE OR REPLACE FUNCTION public.clinicas_escrita(p_modulos TEXT[])
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT cu.clinic_id
  FROM clinic_users cu
  WHERE cu.user_id = auth.uid() AND cu.active
    AND EXISTS (SELECT 1 FROM unnest(p_modulos) m
                WHERE public.nivel_efetivo(cu.clinic_id, m) = 'write')
$fn$;
REVOKE ALL ON FUNCTION public.clinicas_escrita(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinicas_escrita(text[]) TO authenticated;

-- ── Clínicas do usuário (base das policies) ─────────────────
-- Agora vem de clinic_users (vínculo ativo), não mais de professionals.user_id.
-- SECURITY DEFINER para não depender da RLS das tabelas (evita recursão).

CREATE OR REPLACE FUNCTION public.user_clinic_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT clinic_id FROM clinic_users WHERE user_id = auth.uid() AND active
$fn$;
REVOKE ALL ON FUNCTION public.user_clinic_ids() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_clinic_ids() TO authenticated;

-- ── Meu acesso ──────────────────────────────────────────────
-- Vínculo do usuário logado (inclusive inativo, com active:false), ou null.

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
                   FROM unnest(public.modulos_sistema()) m)
  )
  FROM clinic_users cu
  JOIN clinics c ON c.id = cu.clinic_id
  JOIN clinic_roles r ON r.id = cu.role_id
  LEFT JOIN professionals p ON p.id = cu.professional_id
  WHERE cu.user_id = auth.uid()
$fn$;
REVOKE ALL ON FUNCTION public.meu_acesso() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meu_acesso() TO authenticated;

-- ── Login por e-mail (convites; service role) ───────────────
-- auth_user_id_by_email: só logins com e-mail confirmado (um cadastro não confirmado com
-- o e-mail de outra pessoa não pode ser ligado a uma clínica). Mantida para buscas que só
-- aceitam conta confirmada; o fluxo de convite usa auth_user_by_email_any, logo abaixo.
-- Não apagar.

CREATE OR REPLACE FUNCTION public.auth_user_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT id FROM auth.users
  WHERE lower(email) = lower(p_email) AND email_confirmed_at IS NOT NULL
  LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION public.auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role;

-- Qualquer login com o e-mail, confirmado ou não (convites; service role). O servidor
-- usa para achar pré-cadastros não confirmados: sem vínculo, são apagados antes do convite.

CREATE OR REPLACE FUNCTION public.auth_user_by_email_any(p_email TEXT)
RETURNS TABLE (id UUID, confirmed BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
  SELECT u.id, u.email_confirmed_at IS NOT NULL FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
  LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION public.auth_user_by_email_any(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_user_by_email_any(text) TO service_role;

-- ── Trava do último Dono ────────────────────────────────────
-- Nenhuma alteração ou exclusão pode deixar a clínica sem um Dono ativo.
-- Exclusão da própria clínica (cascata) passa.

CREATE OR REPLACE FUNCTION public.clinic_users_guarda_dono()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  -- Só importa quando a linha antiga era um Dono ativo.
  IF NOT (OLD.active AND EXISTS (SELECT 1 FROM clinic_roles WHERE id = OLD.role_id AND is_owner)) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Continua Dono ativo na mesma clínica: nada muda.
  IF TG_OP = 'UPDATE' AND NEW.active AND NEW.clinic_id = OLD.clinic_id
     AND EXISTS (SELECT 1 FROM clinic_roles WHERE id = NEW.role_id AND is_owner) THEN
    RETURN NEW;
  END IF;

  -- A clínica está sendo excluída.
  IF NOT EXISTS (SELECT 1 FROM clinics WHERE id = OLD.clinic_id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM clinic_users cu
    JOIN clinic_roles r ON r.id = cu.role_id AND r.is_owner
    WHERE cu.clinic_id = OLD.clinic_id AND cu.active AND cu.id <> OLD.id
  ) THEN
    RAISE EXCEPTION 'ULTIMO_DONO' USING HINT = 'A clínica precisa de pelo menos um Dono ativo.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$fn$;
REVOKE ALL ON FUNCTION public.clinic_users_guarda_dono() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS clinic_users_guarda_dono ON clinic_users;
CREATE TRIGGER clinic_users_guarda_dono
  BEFORE UPDATE OR DELETE ON clinic_users
  FOR EACH ROW EXECUTE FUNCTION public.clinic_users_guarda_dono();

-- ── Cadastro: cria clínica + profissional + cargos + Dono ───
-- A tela /register envia name e clinic_name em user_metadata. O convite do servidor
-- cria o login com convite = 'true': esse login não ganha clínica (o servidor cria o
-- vínculo em clinic_users). Qualquer um pode pôr convite = 'true' num cadastro público,
-- mas fica sem clínica e sem acesso; e o convite (auth_user_by_email_any) só trata como
-- conta existente um login confirmado: pré-cadastro não confirmado sem vínculo é apagado antes.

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
BEGIN
  IF NEW.raw_user_meta_data->>'convite' = 'true'
     OR EXISTS (SELECT 1 FROM clinic_users WHERE user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  v_nome := COALESCE(NULLIF(NEW.raw_user_meta_data->>'name', ''), NEW.email);

  INSERT INTO clinics (name)
  VALUES (COALESCE(NULLIF(NEW.raw_user_meta_data->>'clinic_name', ''), 'Minha Clínica'))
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

-- ── Policies por módulo e nível ────────────────────────────
-- Cada tabela da clínica: leitura para quem lê algum dos módulos listados
-- (clinicas_leitura) e escrita para quem escreve algum deles (clinicas_escrita).
-- O nível vem de nivel_efetivo (Dono = write em tudo; vínculo inativo = nada).
-- Tabelas sem escrita aqui são gravadas só pelo servidor (service role).
-- Antes, todas as policies existentes destas tabelas são apagadas (inclusive as
-- antigas "clinic_member*"), para não sobrar nenhuma liberando acesso por fora.
-- Ficam como estão: tuss_procedures e glosa_reasons (leitura geral) e as tabelas
-- sem policy (payment_connections, payment_customers, payment_events,
-- whatsapp_connections, budget_links, ai_connections, ai_usage, import_links).

DO $pol$
DECLARE
  t   TEXT;
  pol RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clinics',
    'professionals',
    'insurance_plans',
    'patients',
    'appointments',
    'anamneses',
    'evolutions',
    'treatments',
    'treatment_teeth',
    'anamnesis_templates',
    'documents',
    'budgets',
    'budget_items',
    'budget_signatures',
    'budget_events',
    'payments',
    'expenses',
    'expense_recurrences',
    'cash_balances',
    'health_receipts',
    'fiscal_invoices',
    'commission_closings',
    'legacy_payments',
    'insurance_plan_procedures',
    'insurance_guides',
    'insurance_guide_items',
    'insurance_batches',
    'messages',
    'conversations',
    'message_settings',
    'prosthetics',
    'prosthetic_events',
    'laboratories',
    'inventory_items',
    'inventory_lots',
    'inventory_kits',
    'inventory_kit_items',
    'inventory_movements'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', pol.policyname, t);
    END LOOP;
  END LOOP;
END $pol$;

-- clinics: todos da clínica leem; só configuracoes altera (criação pelo cadastro).
CREATE POLICY "clinics_ler" ON clinics FOR SELECT TO authenticated
  USING (id IN (SELECT public.user_clinic_ids()));
CREATE POLICY "clinics_alterar" ON clinics FOR UPDATE TO authenticated
  USING (id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])))
  WITH CHECK (id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));

-- professionals: todos da clínica leem; configuracoes escreve
CREATE POLICY "professionals_ler" ON professionals FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.user_clinic_ids()));
CREATE POLICY "professionals_inserir" ON professionals FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));
CREATE POLICY "professionals_alterar" ON professionals FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));
CREATE POLICY "professionals_apagar" ON professionals FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));

-- insurance_plans: todos da clínica leem; configuracoes ou convenios escreve
CREATE POLICY "insurance_plans_ler" ON insurance_plans FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.user_clinic_ids()));
CREATE POLICY "insurance_plans_inserir" ON insurance_plans FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes','convenios'])));
CREATE POLICY "insurance_plans_alterar" ON insurance_plans FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes','convenios'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes','convenios'])));
CREATE POLICY "insurance_plans_apagar" ON insurance_plans FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes','convenios'])));

-- patients: leitura pacientes, agenda, orcamentos, financeiro, convenios, mensagens, protese, prontuario; escrita pacientes, agenda
CREATE POLICY "patients_ler" ON patients FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['pacientes','agenda','orcamentos','financeiro','convenios','mensagens','protese','prontuario'])));
CREATE POLICY "patients_inserir" ON patients FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes','agenda'])));
CREATE POLICY "patients_alterar" ON patients FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes','agenda'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes','agenda'])));
CREATE POLICY "patients_apagar" ON patients FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes','agenda'])));

-- appointments: leitura agenda, pacientes, prontuario; escrita agenda
CREATE POLICY "appointments_ler" ON appointments FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['agenda','pacientes','prontuario'])));
CREATE POLICY "appointments_inserir" ON appointments FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda'])));
CREATE POLICY "appointments_alterar" ON appointments FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda'])));
CREATE POLICY "appointments_apagar" ON appointments FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['agenda'])));

-- anamneses: leitura prontuario; escrita prontuario
CREATE POLICY "anamneses_ler" ON anamneses FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario'])));
CREATE POLICY "anamneses_inserir" ON anamneses FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));
CREATE POLICY "anamneses_alterar" ON anamneses FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));
CREATE POLICY "anamneses_apagar" ON anamneses FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));

-- evolutions: leitura prontuario; escrita prontuario
CREATE POLICY "evolutions_ler" ON evolutions FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario'])));
CREATE POLICY "evolutions_inserir" ON evolutions FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));
CREATE POLICY "evolutions_alterar" ON evolutions FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));
CREATE POLICY "evolutions_apagar" ON evolutions FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])));

-- treatments: leitura prontuario, orcamentos, financeiro, convenios; escrita prontuario, orcamentos
CREATE POLICY "treatments_ler" ON treatments FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario','orcamentos','financeiro','convenios'])));
CREATE POLICY "treatments_inserir" ON treatments FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos'])));
CREATE POLICY "treatments_alterar" ON treatments FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos'])));
CREATE POLICY "treatments_apagar" ON treatments FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos'])));

-- anamnesis_templates: leitura prontuario, configuracoes; escrita configuracoes
CREATE POLICY "anamnesis_templates_ler" ON anamnesis_templates FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario','configuracoes'])));
CREATE POLICY "anamnesis_templates_inserir" ON anamnesis_templates FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));
CREATE POLICY "anamnesis_templates_alterar" ON anamnesis_templates FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));
CREATE POLICY "anamnesis_templates_apagar" ON anamnesis_templates FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes'])));

-- documents: leitura pacientes; escrita pacientes
CREATE POLICY "documents_ler" ON documents FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['pacientes'])));
CREATE POLICY "documents_inserir" ON documents FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])));
CREATE POLICY "documents_alterar" ON documents FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])));
CREATE POLICY "documents_apagar" ON documents FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])));

-- budgets: leitura orcamentos, prontuario, financeiro; escrita orcamentos
CREATE POLICY "budgets_ler" ON budgets FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['orcamentos','prontuario','financeiro'])));
CREATE POLICY "budgets_inserir" ON budgets FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos'])));
CREATE POLICY "budgets_alterar" ON budgets FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos'])));
CREATE POLICY "budgets_apagar" ON budgets FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos'])));

-- budget_signatures: leitura orcamentos, prontuario; escrita só pelo servidor
CREATE POLICY "budget_signatures_ler" ON budget_signatures FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['orcamentos','prontuario'])));

-- payments: leitura financeiro; escrita financeiro
CREATE POLICY "payments_ler" ON payments FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));
CREATE POLICY "payments_inserir" ON payments FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "payments_alterar" ON payments FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "payments_apagar" ON payments FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));

-- expenses: leitura financeiro; escrita financeiro
CREATE POLICY "expenses_ler" ON expenses FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));
CREATE POLICY "expenses_inserir" ON expenses FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "expenses_alterar" ON expenses FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "expenses_apagar" ON expenses FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));

-- expense_recurrences: leitura financeiro; escrita financeiro
CREATE POLICY "expense_recurrences_ler" ON expense_recurrences FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));
CREATE POLICY "expense_recurrences_inserir" ON expense_recurrences FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "expense_recurrences_alterar" ON expense_recurrences FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "expense_recurrences_apagar" ON expense_recurrences FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));

-- cash_balances: leitura financeiro; escrita financeiro
CREATE POLICY "cash_balances_ler" ON cash_balances FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));
CREATE POLICY "cash_balances_inserir" ON cash_balances FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "cash_balances_alterar" ON cash_balances FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));
CREATE POLICY "cash_balances_apagar" ON cash_balances FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));

-- fiscal_invoices: leitura financeiro; escrita só pelo servidor
CREATE POLICY "fiscal_invoices_ler" ON fiscal_invoices FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));

-- commission_closings: leitura financeiro; escrita só pelo servidor
CREATE POLICY "commission_closings_ler" ON commission_closings FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));

-- legacy_payments: leitura financeiro; escrita só pelo servidor
CREATE POLICY "legacy_payments_ler" ON legacy_payments FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));

-- insurance_plan_procedures: prontuario e orcamentos também leem porque a aba Tratamentos do
-- paciente busca e mostra o procedimento da tabela do convênio ao lançar um tratamento.
CREATE POLICY "insurance_plan_procedures_ler" ON insurance_plan_procedures FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['convenios','configuracoes','prontuario','orcamentos'])));
CREATE POLICY "insurance_plan_procedures_inserir" ON insurance_plan_procedures FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['convenios'])));
CREATE POLICY "insurance_plan_procedures_alterar" ON insurance_plan_procedures FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['convenios'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['convenios'])));
CREATE POLICY "insurance_plan_procedures_apagar" ON insurance_plan_procedures FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['convenios'])));

-- insurance_guides: leitura convenios; escrita só pelo servidor
CREATE POLICY "insurance_guides_ler" ON insurance_guides FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['convenios'])));

-- insurance_guide_items: leitura convenios; escrita só pelo servidor
CREATE POLICY "insurance_guide_items_ler" ON insurance_guide_items FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['convenios'])));

-- insurance_batches: leitura convenios; escrita só pelo servidor
CREATE POLICY "insurance_batches_ler" ON insurance_batches FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['convenios'])));

-- messages: agenda e financeiro também leem porque a Agenda mostra a confirmação e o cancelamento
-- pelo WhatsApp de cada consulta e o A receber mostra quando a cobrança foi enviada.
CREATE POLICY "messages_ler" ON messages FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['mensagens','agenda','financeiro'])));

-- conversations: leitura mensagens; escrita só pelo servidor
CREATE POLICY "conversations_ler" ON conversations FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['mensagens'])));

-- prosthetics: leitura protese; escrita protese
CREATE POLICY "prosthetics_ler" ON prosthetics FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['protese'])));
CREATE POLICY "prosthetics_inserir" ON prosthetics FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "prosthetics_alterar" ON prosthetics FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "prosthetics_apagar" ON prosthetics FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));

-- prosthetic_events: leitura protese; escrita protese
CREATE POLICY "prosthetic_events_ler" ON prosthetic_events FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['protese'])));
CREATE POLICY "prosthetic_events_inserir" ON prosthetic_events FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "prosthetic_events_alterar" ON prosthetic_events FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "prosthetic_events_apagar" ON prosthetic_events FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));

-- laboratories: leitura protese, configuracoes; escrita protese
CREATE POLICY "laboratories_ler" ON laboratories FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['protese','configuracoes'])));
CREATE POLICY "laboratories_inserir" ON laboratories FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "laboratories_alterar" ON laboratories FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));
CREATE POLICY "laboratories_apagar" ON laboratories FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['protese'])));

-- inventory_items: leitura estoque; escrita estoque
CREATE POLICY "inventory_items_ler" ON inventory_items FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['estoque'])));
CREATE POLICY "inventory_items_inserir" ON inventory_items FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_items_alterar" ON inventory_items FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_items_apagar" ON inventory_items FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));

-- inventory_lots: leitura estoque; escrita estoque
CREATE POLICY "inventory_lots_ler" ON inventory_lots FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['estoque'])));
CREATE POLICY "inventory_lots_inserir" ON inventory_lots FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_lots_alterar" ON inventory_lots FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_lots_apagar" ON inventory_lots FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));

-- inventory_kits: leitura estoque; escrita estoque
CREATE POLICY "inventory_kits_ler" ON inventory_kits FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['estoque'])));
CREATE POLICY "inventory_kits_inserir" ON inventory_kits FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_kits_alterar" ON inventory_kits FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_kits_apagar" ON inventory_kits FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));

-- inventory_kit_items: leitura estoque; escrita estoque
CREATE POLICY "inventory_kit_items_ler" ON inventory_kit_items FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['estoque'])));
CREATE POLICY "inventory_kit_items_inserir" ON inventory_kit_items FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_kit_items_alterar" ON inventory_kit_items FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));
CREATE POLICY "inventory_kit_items_apagar" ON inventory_kit_items FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque'])));

-- treatment_teeth: pelo registro pai (treatments); leitura prontuario, orcamentos; escrita prontuario, orcamentos
CREATE POLICY "treatment_teeth_ler" ON treatment_teeth FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM treatments x WHERE x.id = treatment_teeth.treatment_id
                 AND x.clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario','orcamentos']))));
CREATE POLICY "treatment_teeth_inserir" ON treatment_teeth FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM treatments x WHERE x.id = treatment_teeth.treatment_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos']))));
CREATE POLICY "treatment_teeth_alterar" ON treatment_teeth FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM treatments x WHERE x.id = treatment_teeth.treatment_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos']))))
  WITH CHECK (EXISTS (SELECT 1 FROM treatments x WHERE x.id = treatment_teeth.treatment_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos']))));
CREATE POLICY "treatment_teeth_apagar" ON treatment_teeth FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM treatments x WHERE x.id = treatment_teeth.treatment_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario','orcamentos']))));

-- budget_items: pelo registro pai (budgets); leitura orcamentos, prontuario, financeiro; escrita orcamentos
CREATE POLICY "budget_items_ler" ON budget_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM budgets x WHERE x.id = budget_items.budget_id
                 AND x.clinic_id IN (SELECT public.clinicas_leitura(ARRAY['orcamentos','prontuario','financeiro']))));
CREATE POLICY "budget_items_inserir" ON budget_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM budgets x WHERE x.id = budget_items.budget_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos']))));
CREATE POLICY "budget_items_alterar" ON budget_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM budgets x WHERE x.id = budget_items.budget_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos']))))
  WITH CHECK (EXISTS (SELECT 1 FROM budgets x WHERE x.id = budget_items.budget_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos']))));
CREATE POLICY "budget_items_apagar" ON budget_items FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM budgets x WHERE x.id = budget_items.budget_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos']))));

-- inventory_movements: pelo produto (inventory_items), que tem de ser da mesma clínica do movimento.
CREATE POLICY "inventory_movements_ler" ON inventory_movements FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM inventory_items x WHERE x.id = inventory_movements.item_id
                 AND x.clinic_id = inventory_movements.clinic_id
                 AND x.clinic_id IN (SELECT public.clinicas_leitura(ARRAY['estoque']))));
CREATE POLICY "inventory_movements_inserir" ON inventory_movements FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM inventory_items x WHERE x.id = inventory_movements.item_id
                 AND x.clinic_id = inventory_movements.clinic_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque']))));
CREATE POLICY "inventory_movements_alterar" ON inventory_movements FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM inventory_items x WHERE x.id = inventory_movements.item_id
                 AND x.clinic_id = inventory_movements.clinic_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque']))))
  WITH CHECK (EXISTS (SELECT 1 FROM inventory_items x WHERE x.id = inventory_movements.item_id
                 AND x.clinic_id = inventory_movements.clinic_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque']))));
CREATE POLICY "inventory_movements_apagar" ON inventory_movements FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM inventory_items x WHERE x.id = inventory_movements.item_id
                 AND x.clinic_id = inventory_movements.clinic_id
                 AND x.clinic_id IN (SELECT public.clinicas_escrita(ARRAY['estoque']))));

-- budget_events: orcamentos lê; o usuário só registra contato feito por ele (o resto é do servidor).
CREATE POLICY "budget_events_ler" ON budget_events FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['orcamentos'])));
CREATE POLICY "budget_events_inserir" ON budget_events FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['orcamentos'])) AND type = 'contact' AND created_by = auth.uid());

-- health_receipts: financeiro lê, emite (para lançamento da mesma clínica) e apaga.
CREATE POLICY "health_receipts_ler" ON health_receipts FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])));
CREATE POLICY "health_receipts_inserir" ON health_receipts FOR INSERT TO authenticated
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro']))
              AND EXISTS (SELECT 1 FROM payments p
                          WHERE p.id = payment_id AND p.clinic_id = health_receipts.clinic_id));
CREATE POLICY "health_receipts_apagar" ON health_receipts FOR DELETE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])));

-- message_settings: mensagens lê e altera (as linhas nascem no cadastro). pacientes também lê
-- porque o envio de WhatsApp pela ficha do paciente usa os modelos de mensagem.
CREATE POLICY "message_settings_ler" ON message_settings FOR SELECT TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_leitura(ARRAY['mensagens','pacientes'])));
CREATE POLICY "message_settings_alterar" ON message_settings FOR UPDATE TO authenticated
  USING (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['mensagens'])))
  WITH CHECK (clinic_id IN (SELECT public.clinicas_escrita(ARRAY['mensagens'])));

-- Storage anneOdonto (documentos do paciente, pasta = clinic_id): pacientes.
-- Só as policies deste bucket são trocadas; as demais de storage.objects ficam.
DROP POLICY IF EXISTS "anneOdonto_select" ON storage.objects;
DROP POLICY IF EXISTS "anneOdonto_insert" ON storage.objects;
DROP POLICY IF EXISTS "anneOdonto_delete" ON storage.objects;
DROP POLICY IF EXISTS "anneOdonto_ler" ON storage.objects;
DROP POLICY IF EXISTS "anneOdonto_inserir" ON storage.objects;
DROP POLICY IF EXISTS "anneOdonto_apagar" ON storage.objects;
CREATE POLICY "anneOdonto_ler" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'anneOdonto'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_leitura(ARRAY['pacientes'])::text));
CREATE POLICY "anneOdonto_inserir" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'anneOdonto'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])::text));
CREATE POLICY "anneOdonto_apagar" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'anneOdonto'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])::text));

-- Storage expense-receipts (comprovantes de despesa, pasta = clinic_id): financeiro.
-- Só as policies deste bucket são trocadas; as demais de storage.objects ficam.
DROP POLICY IF EXISTS "expense_receipts_select" ON storage.objects;
DROP POLICY IF EXISTS "expense_receipts_insert" ON storage.objects;
DROP POLICY IF EXISTS "expense_receipts_delete" ON storage.objects;
DROP POLICY IF EXISTS "expense_receipts_ler" ON storage.objects;
DROP POLICY IF EXISTS "expense_receipts_inserir" ON storage.objects;
DROP POLICY IF EXISTS "expense_receipts_apagar" ON storage.objects;
CREATE POLICY "expense_receipts_ler" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'expense-receipts'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_leitura(ARRAY['financeiro'])::text));
CREATE POLICY "expense_receipts_inserir" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'expense-receipts'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])::text));
CREATE POLICY "expense_receipts_apagar" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'expense-receipts'
         AND (storage.foldername(name))[1] IN (SELECT public.clinicas_escrita(ARRAY['financeiro'])::text));

-- Aviso: outra policy de storage.objects que cite estes buckets (criada pelo painel, por
-- exemplo) continuaria valendo ao lado das de cima. Este bloco só lista; não apaga nada.
DO $avs$
DECLARE v_outras TEXT;
BEGIN
  SELECT string_agg(policyname, ', ' ORDER BY policyname) INTO v_outras
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname NOT IN ('anneOdonto_ler','anneOdonto_inserir','anneOdonto_apagar',
                           'expense_receipts_ler','expense_receipts_inserir','expense_receipts_apagar')
    AND (COALESCE(qual, '') || ' ' || COALESCE(with_check, '')) ~ '(anneOdonto|expense-receipts)';
  IF v_outras IS NOT NULL THEN
    RAISE NOTICE 'Atenção: outras policies de storage.objects citam anneOdonto ou expense-receipts e continuam valendo: %. Confira e apague as que não servem mais.', v_outras;
  END IF;
END $avs$;

COMMIT;
