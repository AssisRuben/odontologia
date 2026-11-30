-- ============================================================
-- CARGOS E USUÁRIOS DA CLÍNICA
-- Acrescenta: clinic_roles (cargos e permissões por módulo) e clinic_users (quem
-- entra em qual clínica, com qual cargo), as funções de acesso que as policies usam
-- (nivel_efetivo, clinicas_leitura, clinicas_escrita, meu_acesso), a nova versão de
-- user_clinic_ids (agora lê clinic_users), o cadastro que cria o Dono e não cria
-- clínica para convidado, a trava do último Dono e a migração dos logins antigos:
-- cada professionals.user_id vira Dono da sua clínica.
--
-- Pré-verificação: se um login aparece em mais de uma clínica, ou uma clínica tem
-- mais de um login, o arquivo para com erro, lista os ids e NADA muda. Deixe um só
-- login por clínica (professionals.user_id = NULL nos demais), rode de novo e convide
-- os outros em Configurações → Usuários. Só clínicas ainda sem nenhum vínculo em
-- clinic_users são migradas; rodar de novo não cria Donos.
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
-- Só logins com e-mail confirmado: um cadastro não confirmado com o e-mail de outra
-- pessoa não pode ser ligado a uma clínica.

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
-- A tela /register envia name e clinic_name em user_metadata. Login criado por
-- convite (auth.users.invited_at, que o Supabase preenche só em inviteUserByEmail)
-- não ganha clínica: o servidor cria o vínculo em clinic_users. Não usar
-- user_metadata para isso: qualquer um pode preenchê-lo num cadastro público.
-- O Supabase grava invited_at num UPDATE logo depois do INSERT (mesma transação), por
-- isso o gatilho é adiado para o fim da transação e relê a linha de auth.users.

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
  v_invited_at  TIMESTAMPTZ;
BEGIN
  SELECT u.invited_at INTO v_invited_at FROM auth.users u WHERE u.id = NEW.id;
  IF NOT FOUND OR v_invited_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM clinic_users WHERE user_id = NEW.id) THEN
    RETURN NULL;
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

  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE CONSTRAINT TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

COMMIT;
