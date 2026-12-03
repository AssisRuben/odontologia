# Planos, Admin e situações (etapa 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada clínica passa a ter plano (módulos liberados e limite de dentistas) e situação (em teste, ativa, atrasada, suspensa, cancelada), com suspensa/cancelada/teste vencido em somente leitura, automações paradas, e um `/admin` onde o dono do Sistema Dental cadastra planos, acompanha clínicas, muda plano e situação, estende teste e entra como a clínica (suporte).

**Architecture:** O nível de acesso continua decidido num único lugar, `nivel_efetivo` no banco, que passa a cruzar cargo × plano × situação e a reconhecer a sessão de suporte; como todas as policies, `meu_acesso`, `withClinic` e as telas já leem esse nível, plano e somente leitura valem em todas as camadas sem mexer tabela por tabela. O Admin é porte do B.IA (`C:\Workspace\B.IA`): tabelas só do servidor, guarda `withPlatformAdmin`, auditoria em `admin_audit_log` e, por clínica, em `clinic_events`. Cobrança automática (Asaas do Sistema Dental) e `/cadastro` ficam para a etapa 3: nesta etapa as situações mudam só pelo Admin, e o teste vencido é calculado pela data.

**Tech Stack:** Next.js 16 (middleware = `src/proxy.ts`; ler `node_modules/next/dist/docs/` antes de codar), Supabase Postgres + RLS, TypeScript, Zustand, Vitest, PGlite (`npm run test:rls`).

**Spec:** `docs/superpowers/specs/2026-11-29-admin-planos-cargos-design.md` (seções 6.1, 6.3, 6.4, 7 item 2, 8, 9). Etapa 1 (cargos e usuários) já está na `develop`: `supabase/2026-11-29-cargos-usuarios.sql`.

## Global Constraints

- Repositório público: nada de dado real de clínica em código, testes, docs ou commits; testes usam nomes e e-mails inventados (`@exemplo.com`).
- SQL da etapa em `supabase/2026-12-01-planos-admin.sql`, dentro de `BEGIN/COMMIT`, que pode ser rodado mais de uma vez; `supabase/schema.sql` atualizado igual para bancos novos. Aplicado à mão na homologação **antes** do merge; produção só no fim de todas as etapas, com autorização do dono.
- Situações (valores exatos): `em_teste`, `ativa`, `atrasada`, `suspensa`, `cancelada`.
- Somente leitura ("bloqueada") quando: `status IN ('suspensa','cancelada')` **ou** (`status = 'em_teste'` e `trial_ends_at < hoje em America/Sao_Paulo`). Bloqueada rebaixa `write` para `read`; leitura e exportação continuam (anti-objetivo: prontuário trancado).
- Módulos essenciais (sempre liberados, não podem ser tirados de plano): `agenda`, `pacientes`, `prontuario`, `orcamentos`, `financeiro`, `relatorios`, `configuracoes`. Opcionais: `convenios`, `mensagens`, `agente_ia`, `protese`, `estoque`.
- Módulo fora do plano = `none` para todos, inclusive o Dono.
- `plan_id` nulo = sem restrição de módulos (todas as clínicas que existiam antes recebem o plano Fundadora; nulo só sobra para cadastro sem plano público, ver Task 2).
- `max_professionals` nulo = sem limite; conta linhas de `professionals` da clínica; rebaixar plano abaixo do número atual é permitido, só impede cadastrar novos.
- Plano **Fundadora**: `public = false`, todos os módulos, `price_cents = 0`, `max_professionals` nulo, `trial_days = 0`; todas as clínicas existentes recebem esse plano e `status = 'ativa'`.
- Sessão de suporte: 2 horas, o admin age como **Dono** da clínica (sujeito a plano e situação); enquanto ativa, é a única clínica do admin; entrada e saída gravadas em `admin_audit_log` e `clinic_events`.
- Colunas de plano/situação/cobrança de `clinics` nunca são alteráveis pelo usuário da clínica (GRANT UPDATE por coluna).
- `platform_admins`, `support_sessions`, `admin_audit_log`, `clinic_events`: RLS ligada, sem policy, `REVOKE ALL` de `anon, authenticated` (só servidor).
- Toda rota `src/app/api/admin/**` usa `withPlatformAdmin`; o teste de cobertura de rotas passa a exigir isso.
- `clinic_events.detail` nunca carrega dado de paciente.
- Telas usam os tokens de cor do layout (petróleo/gengiva), como as telas da etapa 1.
- Textos em português, no tom do sistema; mensagens de erro da API no formato `{ error: '...' }`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Clínica suspensa vista pelo **Dono**: a etapa 1 deixa `usePode` e `rotaPermitida` liberarem tudo para `isOwner`; sem trocar isso, o Dono de clínica suspensa continua vendo botões de salvar que o banco recusa. Teste na Task 4.
- Telas de Configurações que gravam colunas de `clinics` pelo navegador (nome, taxas, mensagens, agente, validade de orçamento...) quebram em silêncio se faltar coluna no GRANT por coluna. Teste de RLS na Task 2 grava cada coluna liberada como Dono.
- Admin que também é login de uma clínica: com suporte ativo vê só a clínica do suporte; ao sair (ou expirar) volta à própria. Teste de RLS na Task 3.
- Teste grátis vencendo à meia-noite de São Paulo (servidor em UTC): `trial_ends_at = hoje` ainda libera; `ontem` bloqueia. Testes na Task 1 (TS) e Task 2 (SQL) com o mesmo instante.
- Rebaixar plano tirando um módulo que cargos usam: permissões do cargo ficam guardadas mas valem `none`; voltar o plano devolve o acesso sem reeditar cargos. Teste de RLS na Task 2 e tela de Cargos na Task 9.

---

### Task 1: Módulos essenciais e regra de situação (TS puro)

**Files:**
- Modify: `src/lib/acesso/modulos.ts`
- Create: `src/lib/plataforma/situacao.ts`
- Test: `tests/plataforma/situacao.test.ts`, `tests/acesso/modulos.test.ts` (criar se não existir)

**Interfaces:**
- Produces:
  - `MODULOS_ESSENCIAIS: readonly Modulo[]` e `MODULOS_OPCIONAIS: readonly Modulo[]` em `modulos.ts` (valores da Global Constraints, na ordem de `MODULOS`).
  - `type Situacao = 'em_teste'|'ativa'|'atrasada'|'suspensa'|'cancelada'` e `SITUACOES: readonly Situacao[]` em `situacao.ts`.
  - `ROTULO_SITUACAO: Record<Situacao,string>` (`Em teste`, `Ativa`, `Atrasada`, `Suspensa`, `Cancelada`).
  - `hojeSaoPaulo(agora: Date): string` → `'YYYY-MM-DD'`.
  - `clinicaBloqueada(c: { status: Situacao; trialEndsAt: string|null }, agora: Date): boolean`.
  - `diasDeTeste(trialEndsAt: string|null, agora: Date): number|null` (dias restantes contando hoje como 0; nulo sem data).
  - `modulosDoPlano(modulos: string[]|null): Modulo[]` (nulo → todos; sempre inclui essenciais; ignora chaves desconhecidas).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/plataforma/situacao.test.ts
const t = (iso: string) => new Date(iso)
it('hojeSaoPaulo usa o fuso de São Paulo', () => {
  expect(hojeSaoPaulo(t('2026-12-02T02:59:00Z'))).toBe('2026-12-01')
  expect(hojeSaoPaulo(t('2026-12-02T03:00:00Z'))).toBe('2026-12-02')
})
it('bloqueia suspensa e cancelada', () => {
  expect(clinicaBloqueada({ status: 'suspensa', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(true)
  expect(clinicaBloqueada({ status: 'cancelada', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(true)
})
it('ativa e atrasada não bloqueiam', () => {
  for (const status of ['ativa', 'atrasada'] as const)
    expect(clinicaBloqueada({ status, trialEndsAt: '2020-01-01' }, t('2026-12-01T12:00:00Z'))).toBe(false)
})
it('teste: último dia libera, dia seguinte bloqueia (meia-noite de São Paulo)', () => {
  const c = { status: 'em_teste' as const, trialEndsAt: '2026-12-01' }
  expect(clinicaBloqueada(c, t('2026-12-02T02:59:00Z'))).toBe(false)
  expect(clinicaBloqueada(c, t('2026-12-02T03:00:00Z'))).toBe(true)
})
it('teste sem data não bloqueia', () => {
  expect(clinicaBloqueada({ status: 'em_teste', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(false)
})
it('diasDeTeste', () => {
  expect(diasDeTeste('2026-12-11', t('2026-12-01T12:00:00Z'))).toBe(10)
  expect(diasDeTeste('2026-12-01', t('2026-12-01T12:00:00Z'))).toBe(0)
  expect(diasDeTeste(null, t('2026-12-01T12:00:00Z'))).toBeNull()
})
it('modulosDoPlano', () => {
  expect(modulosDoPlano(null)).toEqual([...MODULOS])
  expect(modulosDoPlano(['estoque', 'xyz'])).toEqual(MODULOS.filter((m) => MODULOS_ESSENCIAIS.includes(m) || m === 'estoque'))
})
```

```ts
// tests/acesso/modulos.test.ts
it('essenciais + opcionais = MODULOS, sem repetir', () => {
  expect([...MODULOS_ESSENCIAIS, ...MODULOS_OPCIONAIS].sort()).toEqual([...MODULOS].sort())
  expect(MODULOS_OPCIONAIS).toEqual(['convenios', 'mensagens', 'agente_ia', 'protese', 'estoque'])
})
```

- [ ] **Step 2: Run** `npx vitest run tests/plataforma tests/acesso/modulos.test.ts` (do `C:\`, PowerShell, como nas outras tarefas). Expected: FAIL (exports inexistentes).
- [ ] **Step 3: Implement** as interfaces acima. `hojeSaoPaulo` com `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })`.
- [ ] **Step 4: Run** de novo. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plataforma): módulos essenciais e regra de situação da clínica`

---

### Task 2: SQL — planos, situação e nível efetivo

**Files:**
- Create: `supabase/2026-12-01-planos-admin.sql` (esta task escreve as seções de planos/situação; a Task 3 acrescenta Admin/suporte no mesmo arquivo)
- Modify: `supabase/schema.sql`
- Modify: `tests/integracao/rls/run.mjs` (passa a aplicar também o arquivo novo nos cenários "banco novo" e "migração"; novos cenários)
- Test: `tests/supabase/planos-admin.test.ts` (texto do SQL: espelho TS ↔ SQL)

**Interfaces:**
- Consumes: `MODULOS_ESSENCIAIS`, `MODULOS_OPCIONAIS` (Task 1).
- Produces (SQL, todos `SECURITY DEFINER SET search_path = public`):
  - Tabela `plans (id uuid pk, name text not null, description text, price_cents int not null default 0 check >=0, max_professionals int null check >0, trial_days int not null default 14 check 0..90, modules text[] not null default '{}', public boolean not null default false, active boolean not null default true, sort_order int not null default 0, created_at timestamptz)`, `unique(lower(name))`. RLS: `plans_ler` SELECT TO authenticated USING (true). `REVOKE ALL FROM anon, authenticated; GRANT SELECT TO authenticated`.
  - `clinics` ganha: `plan_id uuid references plans(id)`, `status text not null default 'em_teste' check (status in (...5 valores))`, `trial_ends_at date`, `manual_suspension boolean not null default false`, `grace_days int not null default 10 check 1..60`, `cancelled_at timestamptz`, `delete_after date`, `billing_document text`, `billing_email text`, `billing_method text check (billing_method in ('cartao','pix_boleto'))`, `asaas_customer_id text`, `asaas_subscription_id text` (as `billing_*`/`asaas_*` ficam vazias até a etapa 3).
  - GRANT por coluna em `clinics`: `REVOKE UPDATE ON clinics FROM authenticated; GRANT UPDATE (<colunas editáveis pela clínica>) ON clinics TO authenticated`. A lista é **exatamente** as colunas que o código grava pelo navegador: rodar `rg "from\('clinics'\)" src` e ler cada `.update(` — hoje incluem pelo menos `name, cnpj, phone, address, card_rates, whatsapp_key, whatsapp_phone, messaging_config, budget_validity_days, agent_config`. Coluna nova da etapa 2 nunca entra.
  - `public.clinica_bloqueada(p_clinic uuid) returns boolean` (STABLE): regra da Global Constraints com `(now() AT TIME ZONE 'America/Sao_Paulo')::date`. GRANT EXECUTE a `authenticated, service_role`.
  - `public.modulos_essenciais() returns text[]` (IMMUTABLE), igual a `MODULOS_ESSENCIAIS`.
  - `public.modulo_no_plano(p_clinic uuid, p_modulo text) returns boolean`: plano nulo → true; essencial → true; senão `p_modulo = ANY(plans.modules)`.
  - `nivel_efetivo` (substitui o da etapa 1, mesma assinatura): nível do cargo (como hoje; a Task 3 acrescenta o suporte) → `none` se `NOT modulo_no_plano` → `read` se era `write` e `clinica_bloqueada`.
  - `meu_acesso()` ganha as chaves `status`, `trial_ends_at`, `somente_leitura` (= `clinica_bloqueada`), `plano` (`{id,name}` ou null), `modulos_plano` (array: todos se plano nulo).
  - Trigger `professionals_limite` BEFORE INSERT em `professionals`: se `max_professionals` do plano não é nulo e a clínica já tem `>=` esse número de linhas, `RAISE EXCEPTION 'LIMITE_PROFISSIONAIS' USING HINT = 'O plano permite até % dentistas.'`.
  - `handle_new_user`: a clínica nova nasce `status='em_teste'`, `plan_id` = plano `public AND active` de menor `sort_order` (nulo se não houver), `trial_ends_at = hoje SP + trial_days` desse plano (14 se não houver plano); e grava `clinic_events (tipo 'cadastro')` (tabela da Task 3 — por isso a Task 3 cria `clinic_events` **antes** desta função no arquivo final; nesta task, deixe o INSERT do evento para a Task 3 acrescentar).
  - `generate_recurring_expenses(p_clinic)`: não gera nada se `clinica_bloqueada(p_clinic)`.
  - Migração: cria (se não existir) o plano `Fundadora` com os valores da Global Constraints e `modules` = todos os opcionais; `UPDATE clinics SET plan_id = <Fundadora>, status = 'ativa' WHERE plan_id IS NULL AND <clínica criada antes deste arquivo>` — use o critério "clínica sem `plan_id` e com `status = 'em_teste'` e `trial_ends_at IS NULL`", que só as antigas têm (a coluna nasce com default `em_teste` e `trial_ends_at` nulo). Rodar de novo não muda nada.

- [ ] **Step 1: Write the failing tests** — em `tests/supabase/planos-admin.test.ts`: `modulos_essenciais()` no SQL lista exatamente `MODULOS_ESSENCIAIS`; o GRANT por coluna de `clinics` contém toda coluna que `src/**` grava em `clinics` via `.update(` (o teste extrai as chaves dos objetos passados — se for frágil, mantenha uma lista `COLUNAS_CLINICA_EDITAVEIS` exportada de `src/lib/plataforma/clinica.ts` e use-a em ambos). Em `tests/integracao/rls/run.mjs`, novo `cenario('planos e situação', ...)` com:
  - Dono de clínica com plano sem `estoque`: `meu_acesso().permissoes.estoque = 'none'`, não lê `inventory_items`; plano trocado para um com `estoque` → volta a ler sem editar cargos.
  - Dentista com `estoque: write` no cargo e plano sem estoque: `none`.
  - `status='suspensa'`: Dono lê `patients` e não insere; `meu_acesso().somente_leitura = true`.
  - `em_teste` com `trial_ends_at` = ontem (SP): somente leitura; = hoje: escreve.
  - Dono não consegue `UPDATE clinics SET status/plan_id/trial_ends_at/manual_suspension`; consegue `UPDATE` de cada coluna liberada.
  - `plans`: authenticated lê; não insere/altera.
  - Limite: plano `max_professionals = 2` com 2 profissionais → terceiro INSERT falha com `LIMITE_PROFISSIONAIS`; sem limite → passa.
  - Migração no schema antigo: clínicas existentes ficam `ativa` com Fundadora; segunda execução não muda nada; cadastro novo depois da migração nasce `em_teste`.
  - `generate_recurring_expenses` não gera para clínica suspensa.
- [ ] **Step 2: Run** `npm test -- tests/supabase` e `npm run test:rls`. Expected: FAIL.
- [ ] **Step 3: Implement** o SQL e o espelho em `schema.sql`.
- [ ] **Step 4: Run** `npm run test:rls` (0 falhas) e `npm test`.
- [ ] **Step 5: Commit** `feat(plataforma): planos, situação e nível efetivo por plano`

---

### Task 3: SQL — Admin, suporte e eventos da clínica

**Files:**
- Modify: `supabase/2026-12-01-planos-admin.sql`, `supabase/schema.sql`, `tests/integracao/rls/run.mjs`

**Interfaces:**
- Consumes: `nivel_efetivo`, `meu_acesso`, `handle_new_user` da Task 2.
- Produces:
  - `platform_admins (user_id uuid pk references auth.users on delete cascade, name text not null, created_at)`.
  - `support_sessions (id, admin_user_id uuid not null references auth.users on delete cascade, clinic_id uuid not null references clinics on delete cascade, started_at default now(), expires_at default now() + interval '2 hours', ended_at)` + índice `(admin_user_id, ended_at)`.
  - `admin_audit_log (id, admin_user_id references auth.users on delete set null, clinic_id references clinics on delete set null, action text not null, details jsonb not null default '{}', created_at)`.
  - `clinic_events (id, clinic_id uuid not null references clinics on delete cascade, created_at default now(), tipo text not null, quem_user_id uuid, quem_nome text, detalhe jsonb not null default '{}')` + índice `(clinic_id, created_at desc)`.
  - As quatro: RLS ligada, sem policy, `REVOKE ALL FROM PUBLIC, anon, authenticated`.
  - `public.sessao_suporte() returns uuid` (STABLE): `clinic_id` da sessão do `auth.uid()` com `ended_at IS NULL AND expires_at > now()`, a mais recente; nulo se não houver.
  - `user_clinic_ids()`: se `sessao_suporte()` não é nulo, devolve só ela; senão como hoje.
  - `nivel_efetivo`: se `p_clinic = sessao_suporte()`, parte de `write` (como Dono) e aplica plano e bloqueio; se há sessão e `p_clinic` é outra, `none`.
  - `meu_acesso()`: com sessão ativa devolve a clínica da sessão com `role_name = 'Suporte'`, `is_owner = true`, `active = true`, `professional_id = null` e chave `suporte = { expires_at }`; sem sessão, `suporte = null`.
  - `public.sou_admin_plataforma() returns boolean` GRANT a `authenticated`.
  - `handle_new_user`: grava `clinic_events (clinic_id, 'cadastro', NEW.id, v_nome, '{}')`; também **não** cria clínica quando `raw_user_meta_data->>'admin_plataforma' = 'true'`.
- [ ] **Step 1: Write the failing tests** — `cenario('suporte e admin', ...)` em `run.mjs`:
  - Admin (login sem clínica) com sessão ativa na clínica B lê `patients` de B e escreve; `meu_acesso().suporte` preenchido e `role_name = 'Suporte'`.
  - Sessão com `ended_at` ou `expires_at` no passado: não lê nada de B.
  - Admin que também é Dono da clínica A: com sessão em B não lê A; sem sessão volta a A.
  - Clínica B suspensa: admin em suporte lê e não escreve.
  - Usuário comum não lê `platform_admins`, `support_sessions`, `admin_audit_log`, `clinic_events`; `sou_admin_plataforma()` falso para ele e verdadeiro para o admin.
  - Cadastro grava um `clinic_events` `cadastro`; login com `admin_plataforma = 'true'` não ganha clínica.
- [ ] **Step 2: Run** `npm run test:rls`. Expected: FAIL.
- [ ] **Step 3: Implement.** Ordem no arquivo: tabelas novas → funções → `handle_new_user` → migração → policies. Atualize o cabeçalho do arquivo (o que faz, ordem de aplicação, "pode rodar de novo").
- [ ] **Step 4: Run** `npm run test:rls` (0 falhas) e `npm test`.
- [ ] **Step 5: Commit** `feat(plataforma): admin da plataforma, sessão de suporte e eventos da clínica`

---

### Task 4: Acesso no app — situação, plano, suporte e somente leitura

**Files:**
- Modify: `src/lib/auth/currentClinic.ts`, `src/lib/acesso/rota.ts`, `src/lib/acesso/tela.ts`, `src/store/clinicStore.ts`, `src/components/layout/ClinicProvider.tsx`, `tests/acessoFalso.ts`
- Modify: rotas de escrita "só Dono": `src/app/api/usuarios/route.ts` (POST), `src/app/api/usuarios/[id]/route.ts`, `src/app/api/usuarios/[id]/reenviar/route.ts`, `src/app/api/cargos/route.ts` (POST), `src/app/api/cargos/[id]/route.ts`
- Create: `src/lib/plataforma/eventos.ts`
- Test: `tests/acesso/rota.test.ts`, `tests/acesso/tela.test.ts`, `tests/usuarios/*` (ajustar), `tests/plataforma/eventos.test.ts`

**Interfaces:**
- Consumes: chaves novas de `meu_acesso` (Tasks 2 e 3); `Situacao` (Task 1).
- Produces:
  - `Acesso` ganha `situacao: Situacao`, `trialEndsAt: string|null`, `somenteLeitura: boolean`, `plano: {id:string;nome:string}|null`, `modulosPlano: Modulo[]`, `suporte: {expiresAt:string}|null`. `acessoFalso` ganha defaults (`ativa`, false, todos os módulos, null).
  - `Exigencia = { modulo: Modulo|Modulo[]; nivel: 'read'|'write' } | { dono: true; nivel?: 'read'|'write' }`; `permitido` recusa `{dono:true, nivel:'write'}` quando `somenteLeitura`. As rotas de escrita listadas acima passam a usar `{ dono: true, nivel: 'write' }` (o teste de cobertura continua casando `{ dono:`).
  - `usePode(modulo, nivel)` e `rotaPermitida(pathname, p, isOwner)`: o Dono **não** tem mais atalho para módulos (o banco já entrega `write` ao Dono via `permissoes`); `isOwner` continua só para rotas `{dono:true}` (Usuários, Cargos).
  - Store ganha `situacao`, `trialEndsAt`, `somenteLeitura`, `plano`, `modulosPlano`, `suporte`; hooks `useSomenteLeitura(): boolean`, `useSuporte()`.
  - `ClinicProvider`: estado `sem-clinica` + `rpc('sou_admin_plataforma')` verdadeiro → `router.replace('/admin')`.
  - `registrarEvento(admin: SupabaseClient, e: { clinicId: string; tipo: TipoEvento; quemUserId: string|null; quemNome: string|null; detalhe?: Record<string, unknown> }): Promise<void>` — nunca lança (loga e segue); `TipoEvento = 'cadastro'|'plano'|'situacao'|'teste'|'suporte_entrada'|'suporte_saida'|'usuario_convidado'|'usuario_alterado'|'cargo_criado'|'cargo_alterado'|'cargo_apagado'`.
  - Rotas de usuários e cargos chamam `registrarEvento` depois de cada escrita bem-sucedida (`detalhe`: ids e nomes de cargo/usuário; sem e-mail de paciente — e-mail do usuário convidado é permitido).
- [ ] **Step 1: Write the failing tests**
  - `permitido(acessoFalso({ somenteLeitura: true }), { dono: true, nivel: 'write' })` → false; `{ dono: true }` → true.
  - `permitido(acessoFalso({ permissoes: {...tudo 'read'} }), { modulo: 'agenda', nivel: 'write' })` → false mesmo com `isOwner: true`.
  - `rotaPermitida('/estoque', permissoesCom({ estoque: 'none' }), true)` → false; `rotaPermitida('/configuracoes/usuarios', qualquer, true)` → true.
  - `getAcesso` mapeia as chaves novas (mock do rpc com `status:'suspensa', somente_leitura:true, suporte:{expires_at:'...'}`).
  - Rotas: `POST /api/cargos` com `somenteLeitura` → 403; com sucesso grava `clinic_events` `cargo_criado` (fakeAdmin registra insert em `clinic_events`).
  - `registrarEvento` engole erro do insert.
- [ ] **Step 2: Run** `npx vitest run tests/acesso tests/usuarios tests/plataforma`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` e `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(acesso): situação, plano e suporte no acesso; somente leitura vale para o Dono`

---

### Task 5: Automações respeitam a situação

**Files:**
- Modify: `src/lib/messaging/cycle.ts` (`prepareClinic`, ~l.143), `src/lib/messaging/incoming.ts` (após resolver a clínica, ~l.96, e antes de `sendAutoReply`, ~l.198), `src/lib/agente/agente.ts` (`runAgent`, gate ~l.134) e `src/lib/agente/repo.ts` (`loadClinic`, ~l.45), `src/lib/payments/reconcile.ts` não muda (só sincroniza registros), `src/lib/orcamentos/aprovacao.ts` não muda.
- Create: `src/lib/plataforma/bloqueio.ts`
- Test: `tests/messaging/*`, `tests/agente/*`, `tests/plataforma/bloqueio.test.ts`

**Interfaces:**
- Consumes: `clinicaBloqueada` (Task 1); colunas `status`, `trial_ends_at` (Task 2).
- Produces: `clinicaBloqueadaNoBanco(admin: SupabaseClient, clinicId: string, agora: Date): Promise<boolean>` (lê `status, trial_ends_at` e aplica `clinicaBloqueada`; erro de leitura → `false` e log, para não parar clínica ativa por falha momentânea). Onde a função já lê `clinics`, acrescente as duas colunas e use `clinicaBloqueada` direto em vez de uma segunda consulta.
- Regra (spec 9): mensagem recebida **continua sendo gravada**; param: envios do ciclo agendado (`prepareClinic` devolve "pular"), resposta automática sim/não, agente de IA.
- [ ] **Step 1: Write the failing tests** — com os fakes/deps existentes de cada módulo:
  - `runCycle` com duas clínicas conectadas, uma `suspensa`: só a ativa envia.
  - `handleIncoming` em clínica `cancelada`: grava a mensagem, não chama `sendAutoReply`, não dispara agente.
  - `runAgent` com clínica em teste vencido: não responde.
  - `clinicaBloqueadaNoBanco` com erro de leitura → false.
- [ ] **Step 2: Run** os testes. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(plataforma): mensagens automáticas e agente param com a clínica bloqueada`

---

### Task 6: Infra do Admin — guarda, proxy, auditoria e primeiro admin

**Files:**
- Create: `src/lib/plataforma/admin.ts`, `scripts/criar-admin.mjs`
- Modify: `src/proxy.ts`, `tests/acesso/rotas-cobertas.test.ts`, `README.md` (seção curta "Primeiro admin")
- Test: `tests/plataforma/admin.test.ts`, `tests/acesso/proxy.test.ts`

**Interfaces:**
- Porte de `B.IA/src/lib/acesso/contexto.ts` (`getPlatformAdmin`), `B.IA/src/lib/acesso/rotas.ts` (`withPlatformAdmin`), `B.IA/src/lib/admin/repo.ts` (`registrarAuditoria`), `B.IA/scripts/criar-admin.mjs`, sem o papel `vendedor` (só existe admin).
- Produces:
  - `getPlatformAdmin(): Promise<{ userId: string; nome: string } | null>` (sessão do usuário + leitura de `platform_admins` com a chave de serviço).
  - `withPlatformAdmin(label: string, run: (ctx: { userId: string; nome: string; admin: SupabaseClient }) => Promise<{ status: number; body: unknown }>): Promise<NextResponse>` — 401 sem login ou não admin; 500 com log em exceção (mesmo formato de `withClinic`).
  - `registrarAuditoria(admin: SupabaseClient, e: { adminUserId: string; clinicId: string|null; acao: string; detalhes?: Record<string, unknown> }): Promise<void>` (lança em erro: auditoria do admin é obrigatória).
  - `decidirAdmin(pathname: string, ehAdmin: boolean): 'seguir' | { redirect: string }` (puro): `/admin*` sem admin → `/agenda`.
  - `proxy.ts`: só para caminhos `/admin` (páginas), consulta `platform_admins` com a chave de serviço e aplica `decidirAdmin`. Nenhuma consulta extra nos demais caminhos.
  - Teste de cobertura: rotas em `api/admin/**` precisam conter `withPlatformAdmin(`; rotas fora de `api/admin/` não podem usar `withPlatformAdmin`.
  - `scripts/criar-admin.mjs <email> <senha> <nome>` (`node --env-file=.env.local`): cria o login confirmado com `user_metadata: { name, admin_plataforma: 'true' }` e insere `platform_admins`; se o insert falhar, apaga o login.
- [ ] **Step 1: Write the failing tests** — `withPlatformAdmin`: 401 sem usuário; 401 para usuário fora de `platform_admins`; chama `run` para admin; 500 quando `run` lança. `decidirAdmin('/admin/planos', false)` → `{ redirect: '/agenda' }`; `('/admin', true)` → `'seguir'`; `('/agenda', false)` → `'seguir'`. Cobertura: um arquivo falso em `api/admin` sem a guarda falha.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): guarda do admin da plataforma, auditoria e script do primeiro admin`

---

### Task 7: API do Admin — planos, clínicas e suporte

**Files:**
- Create: `src/lib/plataforma/planos.ts` (validação), `src/lib/plataforma/clinicasRepo.ts`, `src/lib/plataforma/suporte.ts`
- Create: `src/app/api/admin/planos/route.ts` (GET, POST), `src/app/api/admin/planos/[id]/route.ts` (PATCH), `src/app/api/admin/clinicas/route.ts` (GET), `src/app/api/admin/clinicas/[id]/route.ts` (GET, PATCH), `src/app/api/admin/clinicas/[id]/entrar/route.ts` (POST), `src/app/api/admin/suporte/sair/route.ts` (POST)
- Test: `tests/plataforma/planos.test.ts`, `tests/plataforma/clinicasRotas.test.ts`, `tests/plataforma/suporte.test.ts`

**Interfaces:**
- Consumes: `withPlatformAdmin`, `registrarAuditoria` (Task 6); `registrarEvento` (Task 4); `MODULOS_ESSENCIAIS/OPCIONAIS` (Task 1).
- Porte de `B.IA/src/lib/admin/suporte.ts` (`entrarComo`, `sairDeSuporte`), `B.IA/src/app/api/admin/**`, `B.IA/src/lib/admin/planos` (`validarPlano`).
- Produces:
  - `validarPlano(raw: unknown, { parcial }: { parcial?: boolean }): { ok: true; input: PlanoInput } | { ok: false; error: string }` — `PlanoInput = { nome, descricao, precoCentavos, maxProfissionais: number|null, diasTeste, modulos: Modulo[] (só opcionais; essenciais são descartados), publico, ativo, ordem }`. Limites: nome 1–60; preço inteiro ≥ 0; dentistas nulo ou 1–999; dias 0–90; ordem inteiro.
  - `GET /api/admin/planos` → `{ planos: [{ id, nome, descricao, precoCentavos, maxProfissionais, diasTeste, modulos, publico, ativo, ordem, clinicas: number }] }`. `POST` → 201 `{ id }`; nome repetido → 409 `Já existe um plano com esse nome.`. `PATCH` parcial → 200. Cada escrita audita `plano.criar` / `plano.editar`.
  - `GET /api/admin/clinicas?busca=&situacao=&plano=` → `{ clinicas: [{ id, nome, plano: {id,nome}|null, situacao, bloqueada, trialEndsAt, profissionais, maxProfissionais, criadaEm }] }`, ordem `criadaEm` desc; `situacao` inválida → 422.
  - `GET /api/admin/clinicas/[id]` → `{ clinica: { id, nome, cnpj, telefone, endereco, plano, situacao, bloqueada, trialEndsAt, manualSuspension, cancelledAt, deleteAfter, criadaEm }, usuarios: [{ nome, email, cargo, ativo }], eventos: [{ quando, tipo, quemNome, detalhe }] (últimos 50), aApagar: boolean }`. 404 se não existe. Sem dados de pacientes.
  - `PATCH /api/admin/clinicas/[id]` com **uma** ação por chamada, `{ acao, ... }`:
    - `{ acao: 'plano', planoId }`: plano precisa existir e estar ativo (422 `Plano desativado.`); grava `plan_id`; evento `plano` `{ de, para }`; auditoria `clinica.plano`.
    - `{ acao: 'teste', ate: 'YYYY-MM-DD' }`: só em `em_teste` (409 senão); `ate` ≥ hoje SP (422); evento `teste`; auditoria `clinica.teste`.
    - `{ acao: 'suspender' }`: `status='suspensa', manual_suspension=true`; 409 se cancelada.
    - `{ acao: 'reativar' }`: `status='ativa', manual_suspension=false, cancelled_at=null, delete_after=null`.
    - `{ acao: 'cancelar' }`: `status='cancelada', cancelled_at=now(), delete_after = hoje SP + 90 dias`; 409 se já cancelada.
    - Situação: evento `situacao` `{ de, para }` e auditoria `clinica.situacao`.
  - `entrarComo(deps, adminId, clinicId, agora): Promise<{ ok: true; sessionId: string } | { ok: false; status: 404 }>` e `sairDeSuporte(deps, adminId, agora): Promise<void>` como no B.IA (encerra sessões abertas antes de abrir outra; 2 h); `POST .../entrar` → `{ redirect: '/agenda' }`; `POST /api/admin/suporte/sair` → `{ redirect: '/admin' }`; ambos gravam auditoria (`suporte.entrar`/`suporte.sair`) e evento (`suporte_entrada`/`suporte_saida`).
- [ ] **Step 1: Write the failing tests** — com `fakeAdmin` e guarda mockada: validação de plano (limites, essenciais descartados, nome repetido 409); filtros e 422 da lista; cada ação do PATCH (estado inválido → 409, plano desativado → 422, data no passado → 422, evento + auditoria gravados com `de/para`); `entrarComo` 404, expira em 2 h, encerra sessão anterior; `sairDeSuporte` encerra e audita.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` (inclui o teste de cobertura de rotas). Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): API de planos, clínicas e sessão de suporte`

---

### Task 8: Telas do Admin

**Files:**
- Create: `src/app/admin/layout.tsx`, `src/app/admin/page.tsx` (clínicas), `src/app/admin/clinicas/[id]/page.tsx`, `src/app/admin/planos/page.tsx`, `src/components/admin/*` (porte de `B.IA/src/components/admin/*`: `PlanosClient`, `SairAdmin`, rótulos de situação)
- Test: `tests/admin/telas.test.ts` (funções puras de formatação/filtro extraídas dos componentes)

**Interfaces:**
- Consumes: rotas da Task 7; `ROTULO_SITUACAO`, `MODULOS_ESSENCIAIS`, `ROTULO_MODULO`.
- Produces:
  - Layout: server component que chama `getPlatformAdmin()` e redireciona para `/login` se nulo; cabeçalho "Admin — Sistema Dental" com links Clínicas e Planos e botão Sair (logout).
  - **Clínicas**: busca por nome, filtro de situação e de plano; colunas nome, plano, situação (selo; "teste vencido" quando `em_teste` e `bloqueada`), fim do teste, dentistas/limite, criada em; linha leva à ficha. Bloco "Clínicas a apagar" (`delete_after` ≤ hoje) só listado — a exclusão vem em etapa futura com exportação.
  - **Ficha**: dados gerais; plano (trocar, com seletor só de planos ativos); situação com botões Suspender / Reativar / Cancelar (cada um com confirmação; Cancelar exige digitar o nome da clínica); teste (estender com data); usuários; auditoria (`eventos`); botão "Entrar como esta clínica".
  - **Planos**: lista e formulário; módulos por checkbox, essenciais marcados e travados com a dica "essencial"; preço em reais (converte para centavos); "público" e "ativo".
  - Valores formatados: `formatarCentavos(c: number): string` (`R$ 1.234,56`) e `rotuloLimite(max: number|null): string` (`Sem limite`).
- [ ] **Step 1: Write the failing tests** para `formatarCentavos`, `rotuloLimite`, `filtrarClinicas(lista, { busca, situacao, plano })` (sem acento/caixa).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** telas e funções.
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit`, `npm run lint` (sem erros novos além da linha de base de 12) e `npm run build`.
- [ ] **Step 5: Commit** `feat(admin): telas de clínicas, ficha e planos`

---

### Task 9: Telas da clínica — faixas, plano nos cargos e limite de dentistas

**Files:**
- Create: `src/components/layout/FaixaSituacao.tsx`, `src/components/layout/FaixaSuporte.tsx`, `src/lib/plataforma/faixa.ts`
- Modify: `src/app/(dashboard)/layout.tsx` (faixas junto do `WhatsAppBanner`), `src/components/usuarios/GradePermissoes.tsx` e `src/app/(dashboard)/configuracoes/cargos/page.tsx`, `src/app/(dashboard)/configuracoes/profissionais/page.tsx`
- Test: `tests/plataforma/faixa.test.ts`, `tests/usuarios/grade.test.ts` (ou o teste existente da grade)

**Interfaces:**
- Consumes: store da Task 4 (`situacao`, `trialEndsAt`, `somenteLeitura`, `modulosPlano`, `suporte`, `isOwner`); `diasDeTeste` (Task 1); `POST /api/admin/suporte/sair` (Task 7).
- Produces:
  - `textoFaixa(s: { situacao: Situacao; trialEndsAt: string|null; somenteLeitura: boolean; isOwner: boolean }, agora: Date): { tom: 'info'|'alerta'|'bloqueio'; texto: string } | null`:
    - `em_teste` e não bloqueada: `Teste grátis: faltam N dias.` (`Último dia do teste grátis.` quando 0) — `info`, para todos.
    - `em_teste` bloqueada: `O teste grátis terminou. O sistema está em modo somente leitura.` — `bloqueio`.
    - `atrasada`: só para o Dono, `Há uma mensalidade em atraso.` — `alerta`.
    - `suspensa`: `Conta suspensa. O sistema está em modo somente leitura; seus dados continuam disponíveis.` — `bloqueio`.
    - `cancelada`: `Conta cancelada. O sistema está em modo somente leitura; seus dados continuam disponíveis.` — `bloqueio`.
    - `ativa`: null.
  - `FaixaSuporte`: fixa no topo, `Você está como {clínica} (suporte) — Sair`, botão chama a rota de saída e vai para `/admin`.
  - Grade de cargos: módulo fora de `modulosPlano` aparece desabilitado com `Não incluso no seu plano`, mantendo o valor salvo.
  - Profissionais: erro `LIMITE_PROFISSIONAIS` do insert mostra `Seu plano permite até N dentistas. Fale com o suporte para mudar de plano.`; com `somenteLeitura` o botão de adicionar já some (via `usePode`).
- [ ] **Step 1: Write the failing tests** — `textoFaixa` para cada linha acima (incluindo `atrasada` para não-Dono → null e "faltam 1 dia" → `falta 1 dia`); grade com `modulosPlano` sem `estoque` marca `estoque` como desabilitado e preserva o valor.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit`, `npm run build`.
- [ ] **Step 5: Commit** `feat(plataforma): faixas de situação e suporte, plano na grade de cargos e limite de dentistas`

---

### Task 10: Ajuda e roteiro de homologação

**Files:**
- Modify: `src/content/ajuda/usuarios.md` (plano e somente leitura afetam o que cada cargo vê), `src/content/ajuda/indice.ts` se surgir capítulo novo
- Create: `docs/superpowers/specs/2026-12-01-planos-admin-roteiro-homologacao.md`

**Interfaces:**
- Roteiro no mesmo formato do da etapa 1 (`docs/superpowers/specs/2026-11-29-cargos-roteiro-homologacao.md`): 0) backup e contagem (`select status, count(*) from clinics group by 1` depois); 1) rodar o SQL duas vezes; conferir que as clínicas existentes ficaram `ativa` + Fundadora; 2) `node --env-file=.env.local scripts/criar-admin.mjs` com um e-mail de teste; 3) `/admin`: criar plano "Básico" sem Estoque e com limite 2, trocar a clínica de teste, conferir que Estoque some e que o 3º dentista é recusado; 4) suspender → faixa e somente leitura para Dono e Dentista, WhatsApp automático parado; reativar; 5) teste: pôr a clínica de teste `em_teste` (via SQL de teste) com data de ontem e conferir bloqueio; estender pelo Admin; 6) entrar como, faixa de suporte, sair, auditoria na ficha; 7) usuário comum abrindo `/admin` vai para `/agenda`. Produção: **adiada** — no fim de todas as etapas, SQLs na ordem (etapa 1, etapa 2, ...).
- [ ] **Step 1:** escrever o roteiro e o texto da ajuda.
- [ ] **Step 2: Run** `npm test` (testes de conteúdo da ajuda, se houver).
- [ ] **Step 3: Commit** `docs: ajuda e roteiro de homologação da etapa 2`
