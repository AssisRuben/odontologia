# Etapa 1 — Cargos e usuários: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada clínica passa a ter usuários com cargo (Dono, Dentista, Recepcionista e cargos próprios), com permissão por módulo (não vê / só vê / vê e altera) aplicada no banco, nas rotas do servidor e nas telas.

**Architecture:** O acesso deixa de vir de `professionals.user_id` e passa a vir de `clinic_users` + `clinic_roles`. Funções SQL `clinicas_leitura(modulos)` e `clinicas_escrita(modulos)` alimentam todas as policies (mesmo formato do `user_clinic_ids()` de hoje, avaliado uma vez por consulta). Uma RPC `meu_acesso()` entrega à tela e ao servidor as permissões efetivas; `withClinic` passa a exigir módulo e nível e devolve 403.

**Tech Stack:** Next.js 16 (App Router, `src/proxy.ts`), Supabase (Postgres RLS, Auth admin API), TypeScript, Zustand, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-admin-planos-cargos-design.md` (seções 6.1, 6.2, 6.4, 8, 9). Referência de código: `C:\Workspace\B.IA\src\lib\acesso\*`, `src\lib\usuarios\*`.

## Global Constraints

- Ler `node_modules/next/dist/docs/` antes de mexer em rotas, layout ou proxy (Next 16 tem mudanças).
- Branch `feat/admin-planos-cargos`. Commits pequenos, mensagem em português no padrão `feat(acesso): ...`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Repositório público: nenhum dado da clínica real (nomes, contagens) em código, testes, SQL ou commits.
- SQL novo em `supabase/2026-11-29-cargos-usuarios.sql`, rodável mais de uma vez; as mesmas definições copiadas em `supabase/schema.sql` (testes leem os dois arquivos).
- Telas usam os tokens de cor (`text-tinta`, `bg-petroleo`, `ring-linha`, `bg-porcelana` …), nunca hex soltos.
- Testes: `npm test` rodado a partir de `C:\Workspace\odontologia` com **C maiúsculo** (com `c:` o Vitest quebra no Windows). `npx tsc --noEmit` e `npm run lint` limpos ao fim de cada tarefa.
- Chaves de módulo, exatamente: `agenda, pacientes, prontuario, orcamentos, financeiro, convenios, mensagens, agente_ia, protese, estoque, relatorios, configuracoes`. Níveis: `none, read, write`.
- Nesta etapa não há planos: todas as clínicas têm todos os módulos. Deixar um único ponto (`nivel_efetivo`, Task 2) onde a etapa 2 vai somar plano e situação.
- Uma clínica por login: `clinic_users.user_id` é único.

## Review Focus

1. **Dono se trancando para fora** — trocar o próprio cargo, desativar a si mesmo ou rebaixar o último Dono ativo: recusado com mensagem clara (trigger no banco + validação na API). Teste na Task 2 (SQL) e na Task 7 (rota).
2. **Login sem acesso** — usuário desativado, ou cujo cargo não vê nenhum módulo, entra e vê uma mensagem explicando ("Seu acesso a esta clínica foi desativado" / "Seu cargo não tem acesso a nenhum módulo"), nunca tela em branco ou loop de redirecionamento. Teste na Task 6 (`estadoDoAcesso`).
3. **Convite para e-mail já existente** — e-mail já em outra clínica: 409 "Este e-mail já usa o sistema em outra clínica"; já nesta clínica: 409 "Este e-mail já é usuário desta clínica"; conta existente sem clínica: vincula sem mandar e-mail. Testes na Task 7.
4. **Endereço digitado à mão** — abrir `/financeiro` sem permissão mostra "Você não tem acesso a este módulo"; chamar a API devolve 403 `{ error: 'Sem permissão para este módulo.' }`; os contadores do menu não chamam APIs de módulos que o usuário não vê (sem erros no console). Testes nas Tasks 4, 5 e 6.
5. **Mesmo profissional ligado a dois logins** — recusado (índice único parcial + 409 "Este profissional já está ligado a outro usuário"). Teste nas Tasks 2 e 7.

---

### Task 1: Módulos, cargos prontos e regras puras de permissão

**Files:**
- Create: `src/lib/acesso/modulos.ts`, `src/lib/acesso/cargosProntos.ts`, `src/lib/acesso/permissoes.ts`
- Test: `tests/acesso/permissoes.test.ts`

**Interfaces:**
- Produces:
  - `MODULOS: readonly Modulo[]` (ordem da lista em Global Constraints), `type Modulo`, `type Nivel = 'none' | 'read' | 'write'`, `type Permissoes = Record<Modulo, Nivel>`, `ROTULO_MODULO: Record<Modulo, string>` (`Agenda, Pacientes, Prontuário, Orçamentos, Financeiro, Convênios, Mensagens, Agente de IA, Prótese, Estoque, Relatórios, Configurações`).
  - `CARGOS_PRONTOS: { nome: 'Dentista' | 'Recepcionista'; permissoes: Permissoes }[]` e `PERMISSOES_DONO: Permissoes` (tudo `write`).
  - `pode(p: Permissoes, modulos: Modulo | Modulo[], nivel: 'read' | 'write'): boolean` — verdadeiro se **algum** dos módulos atinge o nível (`write` satisfaz `read`).
  - `validarPermissoes(raw: unknown): { ok: true; permissoes: Permissoes } | { ok: false; error: string }` — chaves desconhecidas ou níveis inválidos → erro; módulo ausente → `none`.
  - `acessoDaRota(pathname: string): { modulos: Modulo[] } | { dono: true } | { livre: true }`.
  - `ABAS_PACIENTE: Record<string, Modulo>`.

Valores de `CARGOS_PRONTOS` (spec 6.2):

| | Dentista | Recepcionista |
|---|---|---|
| agenda, pacientes, orcamentos, protese, estoque | write | write |
| prontuario | write | none |
| financeiro | none | write |
| convenios, mensagens | read | write |
| agente_ia | none | write |
| relatorios, configuracoes | none | none |

Mapa de `acessoDaRota` (prefixo mais longo vence): `/configuracoes/usuarios` e `/configuracoes/cargos` → `{dono:true}`; `/configuracoes/agente` → `agente_ia`; `/configuracoes/mensagens` → `mensagens`; `/configuracoes/convenios` → `convenios`; `/configuracoes/laboratorios` → `protese`; `/configuracoes` (índice) → `[configuracoes, agente_ia, mensagens, convenios, protese]` (qualquer um abre o índice); demais `/configuracoes/*` → `configuracoes`; `/agenda` `/pacientes` `/orcamentos` `/financeiro` `/convenios` `/mensagens` `/protese` `/estoque` `/relatorios` → módulo homônimo; `/ajuda` e qualquer outra → `{livre:true}`.

`ABAS_PACIENTE`: `visao-geral→pacientes, consultas→agenda, anamneses→prontuario, orcamentos→orcamentos, tratamentos→prontuario, proteses→protese, pagamentos→financeiro, evolucoes→prontuario, documentos→pacientes`.

- [ ] **Step 1: Write the failing tests** em `tests/acesso/permissoes.test.ts`:
  - `MODULOS` tem as 12 chaves na ordem dada.
  - `CARGOS_PRONTOS` Recepcionista: `prontuario === 'none'`, `financeiro === 'write'`, `agente_ia === 'write'`, `configuracoes === 'none'`; Dentista: `prontuario === 'write'`, `financeiro === 'none'`, `convenios === 'read'`.
  - `pode(rec, 'financeiro', 'read') === true`; `pode(dent, 'convenios', 'write') === false`; `pode(dent, ['financeiro','prontuario'], 'read') === true`.
  - `validarPermissoes({ agenda: 'write', xyz: 'read' }).ok === false`; `validarPermissoes({ agenda: 'tudo' }).ok === false`; `validarPermissoes({ agenda: 'read' })` → `ok` com `financeiro: 'none'`.
  - `acessoDaRota('/configuracoes/usuarios')` → `{dono:true}`; `('/configuracoes/agente')` → `{modulos:['agente_ia']}`; `('/configuracoes/taxas')` → `{modulos:['configuracoes']}`; `('/financeiro')` → `{modulos:['financeiro']}`; `('/pacientes/abc')` → `{modulos:['pacientes']}`; `('/ajuda')` → `{livre:true}`.
- [ ] **Step 2:** Run `npx vitest run tests/acesso/permissoes.test.ts` — Expected: FAIL (módulos inexistentes).
- [ ] **Step 3:** Implementar os três arquivos com as interfaces acima.
- [ ] **Step 4:** Run o mesmo comando — Expected: PASS.
- [ ] **Step 5:** Commit `feat(acesso): módulos, cargos prontos e regras de permissão`.

---

### Task 2: SQL — tabelas, funções de acesso, cadastro e migração

**Files:**
- Create: `supabase/2026-11-29-cargos-usuarios.sql`
- Modify: `supabase/schema.sql` (substituir a definição de `user_clinic_ids()` em ~linha 415 e `handle_new_user()` em ~linha 1078; acrescentar o resto numa seção `-- ── Cargos e usuários ──`)
- Test: `tests/supabase/cargos-usuarios.test.ts`

**Interfaces:**
- Consumes: `MODULOS`, `CARGOS_PRONTOS` (Task 1) — o teste compara com o SQL.
- Produces (SQL):
  - `clinic_roles(id uuid pk, clinic_id fk clinics on delete cascade, name text not null, is_owner bool not null default false, permissions jsonb not null default '{}', created_at)`; único `(clinic_id, lower(name))`; no máximo um `is_owner` por clínica (índice único parcial).
  - `clinic_users(id uuid pk, clinic_id fk cascade, user_id fk auth.users on delete cascade UNIQUE, role_id fk clinic_roles, professional_id fk professionals on delete set null, name text, active bool not null default true, invited_at timestamptz, created_at)`; índice único parcial `(professional_id) WHERE professional_id IS NOT NULL`.
  - RLS ligada nas duas, **sem policy** e sem grant a `authenticated` (só servidor e funções `SECURITY DEFINER`).
  - `modulos_sistema() RETURNS text[]` — literal com as 12 chaves.
  - `nivel_efetivo(p_clinic uuid, p_modulo text) RETURNS text` — `write` se o cargo do `auth.uid()` ativo na clínica for `is_owner`; senão `permissions->>p_modulo` ou `none`; `none` sem vínculo ativo. Comentário: "etapa 2: plano e situação entram aqui".
  - `clinicas_leitura(p_modulos text[]) RETURNS SETOF uuid` e `clinicas_escrita(p_modulos text[]) RETURNS SETOF uuid` — clínicas do usuário em que algum módulo tem nível `read|write` / `write`.
  - `user_clinic_ids()` reescrita: `clinic_id` de `clinic_users` ativos do `auth.uid()`.
  - `meu_acesso() RETURNS jsonb` — `{clinic_id, clinic_name, role_id, role_name, is_owner, active, professional_id, professional_name, permissoes: {modulo: nivel}}` do vínculo do usuário (inclui o inativo, com `active:false`, para a tela explicar), ou `null`.
  - `seed_clinic_roles(p_clinic uuid) RETURNS uuid` — cria Dono + Dentista + Recepcionista se não existirem (pelo nome) e devolve o id do Dono.
  - `auth_user_id_by_email(p_email text) RETURNS uuid` — `lower(email)` em `auth.users`.
  - Trigger `clinic_users_guarda_dono` (BEFORE UPDATE OR DELETE): erro `'ULTIMO_DONO'` se a operação deixar a clínica sem nenhum vínculo ativo com cargo `is_owner`.
  - Todas `SECURITY DEFINER SET search_path = public`, `STABLE` onde só leem; `REVOKE ALL ... FROM PUBLIC`; `meu_acesso`, `clinicas_*`, `nivel_efetivo`, `user_clinic_ids` → `GRANT EXECUTE TO authenticated`; `seed_clinic_roles`, `auth_user_id_by_email` → só `service_role`.
  - `handle_new_user()`: se `raw_user_meta_data->>'convite' = 'true'` → `RETURN NEW` sem criar nada; senão cria a clínica e o profissional como hoje, chama `seed_clinic_roles` e insere `clinic_users` (Dono, `professional_id` = profissional criado, `name` = nome).
  - Migração (bloco `DO`, idempotente): **pré-verificação** — se algum `user_id` de `professionals` aparece em mais de uma clínica, ou alguma clínica tem mais de um `user_id` distinto ainda sem `clinic_users`, `RAISE EXCEPTION` com a contagem e a instrução "vincule manualmente antes de rodar" e nada muda. Depois: `seed_clinic_roles` para toda clínica; cada `professionals.user_id` não nulo sem vínculo vira `clinic_users` Dono (`professional_id` = esse profissional, mais antigo se houver mais de um). Ao fim, `RAISE NOTICE` com o total de vínculos criados.

- [ ] **Step 1: Write the failing test** `tests/supabase/cargos-usuarios.test.ts`, `describe.each(['2026-11-29-cargos-usuarios.sql', 'schema.sql'])` no padrão de `tests/supabase/cancelado-por.test.ts`:
  - contém `CREATE TABLE IF NOT EXISTS clinic_roles` e `CREATE TABLE IF NOT EXISTS clinic_users`, e `ENABLE ROW LEVEL SECURITY` para as duas.
  - o literal de `modulos_sistema()` (extraído por regex `ARRAY\[([^\]]+)\]` dentro da função) é igual a `MODULOS`.
  - o JSON do Dentista e da Recepcionista em `seed_clinic_roles` (extraído entre marcadores `-- cargo:Dentista` / `-- cargo:Recepcionista` seguidos de `'{...}'::jsonb`) faz `JSON.parse` igual a `CARGOS_PRONTOS[i].permissoes`.
  - `user_clinic_ids` lê `FROM clinic_users` e **não** contém `FROM professionals WHERE user_id = auth.uid()`.
  - `handle_new_user` contém `raw_user_meta_data->>'convite'` antes de `INSERT INTO clinics`.
  - contém `'ULTIMO_DONO'` e `RAISE EXCEPTION` na pré-verificação da migração.
  - `GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role` e nenhum grant dela a `authenticated`.
- [ ] **Step 2:** Run `npx vitest run tests/supabase/cargos-usuarios.test.ts` — Expected: FAIL (arquivo inexistente).
- [ ] **Step 3:** Escrever o SQL e copiar as definições em `schema.sql`.
- [ ] **Step 4:** Run o teste — Expected: PASS. Rodar o arquivo SQL duas vezes seguidas num Postgres local ou no SQL Editor de um projeto descartável com `schema.sql` aplicado — Expected: sem erro nas duas vezes; `select public.meu_acesso()` como o usuário criado devolve `is_owner: true`.
- [ ] **Step 5:** Commit `feat(acesso): tabelas de cargos e usuários, funções de acesso e migração`.

---

### Task 3: SQL — policies por módulo

**Files:**
- Modify: `supabase/2026-11-29-cargos-usuarios.sql` (seção nova ao fim), `supabase/schema.sql` (substituir os blocos de policy existentes das tabelas abaixo)
- Test: `tests/supabase/cargos-usuarios-policies.test.ts`

**Interfaces:**
- Consumes: `clinicas_leitura`, `clinicas_escrita`, `user_clinic_ids` (Task 2).
- Produces: para cada tabela abaixo, as policies antigas são removidas (laço em `pg_policies WHERE schemaname='public' AND tablename = t`) e recriadas com nomes `<tabela>_ler` (SELECT, `clinic_id IN (SELECT public.clinicas_leitura(ARRAY[...]))`) e, quando a coluna "Escrita" não diz "nenhuma", `<tabela>_inserir`, `<tabela>_alterar`, `<tabela>_apagar` com `clinicas_escrita(ARRAY[...])`. Tabelas filhas sem `clinic_id` usam `EXISTS` no pai com o mesmo teste. Tabelas hoje só de leitura continuam só de leitura (escrita só pelo servidor).

| Tabela | Leitura (algum de) | Escrita |
|---|---|---|
| clinics (`id` no lugar de `clinic_id`) | `user_clinic_ids()` | só UPDATE: configuracoes |
| professionals, insurance_plans | `user_clinic_ids()` | configuracoes (insurance_plans: configuracoes, convenios) |
| patients | pacientes, agenda, orcamentos, financeiro, convenios, mensagens, protese, prontuario | pacientes, agenda |
| appointments | agenda, pacientes, prontuario | agenda |
| anamneses, evolutions | prontuario | prontuario |
| treatments | prontuario, orcamentos, financeiro, convenios | prontuario, orcamentos |
| treatment_teeth (pai treatments) | prontuario, orcamentos | prontuario, orcamentos |
| anamnesis_templates | prontuario, configuracoes | configuracoes |
| documents | pacientes | pacientes |
| budgets, budget_items (pai budgets) | orcamentos, prontuario, financeiro | orcamentos |
| budget_signatures | orcamentos, prontuario | nenhuma |
| budget_events | orcamentos | só INSERT (policy de contato de hoje): orcamentos |
| payments, expenses, expense_recurrences, cash_balances | financeiro | financeiro |
| health_receipts | financeiro | INSERT e DELETE: financeiro (como hoje) |
| fiscal_invoices, commission_closings, legacy_payments | financeiro | nenhuma |
| insurance_plan_procedures | convenios, configuracoes | convenios |
| insurance_guides, insurance_guide_items, insurance_batches | convenios | nenhuma |
| messages, conversations | mensagens | nenhuma |
| message_settings | mensagens | só UPDATE: mensagens |
| prosthetics, prosthetic_events | protese | protese |
| laboratories | protese, configuracoes | protese |
| inventory_items, inventory_lots, inventory_kits, inventory_kit_items | estoque | estoque |
| inventory_movements (pai inventory_items) | estoque | estoque |
| storage `anneOdonto` | pacientes (pasta = clinic_id) | pacientes |
| storage `expense-receipts` | financeiro | financeiro |

Ficam como estão: `tuss_procedures`, `glosa_reasons` (leitura geral) e as tabelas sem policy (`payment_connections`, `payment_customers`, `payment_events`, `whatsapp_connections`, `budget_links`, `ai_connections`, `ai_usage`, `import_links`).

Antes de escrever, o implementador confere cada linha com `grep -rn "from('<tabela>')" src/components src/app` e, se uma tela de um módulo ler uma tabela que a coluna "Leitura" não cobre, acrescenta o módulo e anota o motivo num comentário SQL.

- [ ] **Step 1: Write the failing test** `tests/supabase/cargos-usuarios-policies.test.ts` (`describe.each` nos dois arquivos):
  - `it.each` das tabelas da tabela acima: contém `CREATE POLICY "<t>_ler" ON <t>`.
  - `CREATE POLICY "payments_ler"` usa `clinicas_leitura(ARRAY['financeiro'])`.
  - `anamneses_ler` usa `ARRAY['prontuario']` e não contém `'pacientes'`.
  - `messages` não tem `messages_inserir`; `fiscal_invoices` não tem `fiscal_invoices_alterar`.
  - na seção de policies do arquivo novo não sobra `user_clinic_ids()` fora de `clinics`, `professionals` e `insurance_plans`.
- [ ] **Step 2:** Run `npx vitest run tests/supabase/cargos-usuarios-policies.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Escrever as policies (um `DO` com um array de linhas `tabela, leitura[], escrita[], modo` gera as comuns; as especiais — filhas, `clinics`, `budget_events`, `health_receipts`, `message_settings`, storage — escritas à mão).
- [ ] **Step 4:** Run o teste — Expected: PASS. Rodar o SQL completo duas vezes no projeto descartável — Expected: sem erro.
- [ ] **Step 5:** Commit `feat(acesso): policies por módulo e nível`.

---

### Task 4: Acesso no servidor — `getAcesso`, `withClinic` e `exigirAcesso`

**Files:**
- Modify: `src/lib/auth/currentClinic.ts` (remove `getCurrentClinic`, cria `getAcesso`), `src/lib/ia/rotas.ts` (`withClinic`)
- Create: `src/lib/acesso/rota.ts` (`exigirAcesso`), `tests/acessoFalso.ts` (helper de teste)
- Test: `tests/acesso/rota.test.ts`

**Interfaces:**
- Consumes: `Modulo`, `Nivel`, `Permissoes`, `pode` (Task 1); RPC `meu_acesso` (Task 2).
- Produces:
  - `type Acesso = { userId: string; clinicId: string; clinicName: string; roleId: string; roleName: string; isOwner: boolean; active: boolean; professionalId: string | null; professionalName: string | null; permissoes: Permissoes }`
  - `getAcesso(): Promise<Acesso | null>` em `src/lib/auth/currentClinic.ts` — usuário pela sessão (`createClient` de `@/lib/supabase/server`), `supabase.rpc('meu_acesso')`; `null` sem usuário ou sem vínculo; erro do banco → `throw`.
  - `type Exigencia = { modulo: Modulo | Modulo[]; nivel: 'read' | 'write' } | { dono: true }`
  - `permitido(a: Acesso, e: Exigencia): boolean` — `active` falso → falso; `{dono:true}` → `isOwner`; senão `pode(...)`.
  - `withClinic(label: string, exige: Exigencia, run: (ctx: { clinicId: string; userId: string; admin: SupabaseClient; acesso: Acesso }) => Promise<{status:number; body:unknown}>): Promise<NextResponse>` — 401 sem acesso, **403 `{ error: 'Sem permissão para este módulo.' }`** sem permissão, resto igual ao de hoje.
  - `exigirAcesso(exige: Exigencia): Promise<{ ok: true; acesso: Acesso } | { ok: false; response: NextResponse }>` em `src/lib/acesso/rota.ts`, para rotas que não usam `withClinic`.
  - `tests/acessoFalso.ts`: `acessoFalso(over?: Partial<Acesso>): Acesso` (Dono ativo com tudo `write`, `clinicId` `00000000-0000-4000-8000-0000000000c1`, `userId` `u1`).

- [ ] **Step 1: Write the failing test** `tests/acesso/rota.test.ts` (mock de `@/lib/auth/currentClinic` → `getAcesso`, mock de `@/lib/supabase/admin`):
  - `withClinic('t', {modulo:'financeiro', nivel:'read'}, run)` com Recepcionista → chama `run`, status 200.
  - mesmo com Dentista → 403 e body `{ error: 'Sem permissão para este módulo.' }`, `run` não chamado.
  - `{modulo:'convenios', nivel:'write'}` com Dentista (`read`) → 403.
  - `{dono:true}` com Recepcionista → 403; com Dono → 200.
  - `active:false` com Dono → 403.
  - `getAcesso` devolvendo `null` → 401.
  - `exigirAcesso` espelha os mesmos casos (`ok:false` com `response.status`).
- [ ] **Step 2:** Run `npx vitest run tests/acesso/rota.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implementar. `npx tsc --noEmit` vai listar todas as chamadas antigas de `withClinic` e `getCurrentClinic` — elas são a Task 5; nesta tarefa só o teste novo precisa passar.
- [ ] **Step 4:** Run o teste — Expected: PASS.
- [ ] **Step 5:** Commit `feat(acesso): withClinic e exigirAcesso exigem módulo e nível`.

---

### Task 5: Todas as rotas da API exigindo módulo

**Files:**
- Modify: todas as `src/app/api/**/route.ts` que chamam `withClinic` ou `getCurrentClinic` (exceto `public/`, `cron/`, `webhooks/`); os 8 testes que mockam `@/lib/auth/currentClinic` (`tests/comissoes/rotas.test.ts`, `tests/convenios/rotas-guias.test.ts`, `tests/convenios/rotas-lotes.test.ts`, `tests/convenios/rotas-pagamentos.test.ts`, `tests/estoque/rotas.test.ts`, `tests/indicadores/rota.test.ts`, `tests/orcamentos/decisaoRoute.test.ts`, `tests/protese/rotas.test.ts`); `src/app/api/indicadores/route.ts`
- Test: `tests/acesso/rotas-cobertas.test.ts`

**Interfaces:**
- Consumes: `withClinic`, `exigirAcesso`, `Exigencia`, `acessoFalso` (Task 4).

Nível: `GET` → `read`; `POST/PUT/PATCH/DELETE` → `write`. Módulo por prefixo de `src/app/api/`:

| Prefixo | Módulo |
|---|---|
| `agente/` | agente_ia |
| `comissoes/`, `financeiro/`, `livro-caixa/`, `payments/`, `invoices/` | financeiro |
| `convenios/`, `guias/` | convenios |
| `conversas/`, `messages/`, `whatsapp/` | mensagens |
| `estoque/`, `tratamentos/*/material/`, `tratamentos/material/` | estoque |
| `evolucoes/`, `ia/anamnese/`, `ia/evolucao/`, `ia/transcrever/` | prontuario |
| `ia/conexao/`, `profissionais/` (escrita) | configuracoes |
| `profissionais/[id]/agenda` GET | agenda |
| `indicadores/` | relatorios |
| `laboratorios/`, `protese/` | protese |
| `orcamentos/` | orcamentos |

`indicadores` GET: se `!pode(acesso.permissoes, 'financeiro', 'read')`, o corpo sai sem o bloco financeiro (campo do bloco ausente; a tela da Task 6 esconde `BlocoFinanceiro`).

- [ ] **Step 1: Write the failing test** `tests/acesso/rotas-cobertas.test.ts`: percorre `src/app/api/**/route.ts` com `fs`, ignora `public/`, `cron/`, `webhooks/`, e falha listando os arquivos cujo texto não contém `withClinic(` com um segundo argumento `{ modulo:` / `{ dono:` nem `exigirAcesso(`. Também falha se algum arquivo de `src/` ainda importar `getCurrentClinic`.
- [ ] **Step 2:** Run `npx vitest run tests/acesso/rotas-cobertas.test.ts` — Expected: FAIL listando as ~70 rotas.
- [ ] **Step 3:** Atualizar as rotas pelo mapa. Nos 8 testes, trocar o mock para `getAcesso: async () => acessoFalso()`. Em `tests/indicadores/rota.test.ts`, acrescentar: com `acessoFalso({ isOwner:false, permissoes: { ...dentista, relatorios:'read' } })` o corpo não tem o bloco financeiro.
- [ ] **Step 4:** Run `npm test` e `npx tsc --noEmit` — Expected: tudo PASS, zero erros de tipo.
- [ ] **Step 5:** Commit `feat(acesso): rotas da API exigem módulo e nível`.

---

### Task 6: Acesso nas telas

**Files:**
- Modify: `src/store/clinicStore.ts`, `src/components/layout/ClinicProvider.tsx`, `src/components/layout/Navbar.tsx`, `src/components/layout/BuscaRapida.tsx`, `src/components/layout/SinoPendencias.tsx`, `src/app/(dashboard)/layout.tsx`, `src/app/(dashboard)/configuracoes/page.tsx`, `src/app/(dashboard)/pacientes/[id]/page.tsx`, `src/app/(dashboard)/agenda/page.tsx`, `src/app/(dashboard)/relatorios/page.tsx`; páginas de cada módulo para os botões de ação
- Create: `src/components/layout/GuardaModulo.tsx`, `src/lib/acesso/tela.ts`
- Test: `tests/acesso/tela.test.ts`

**Interfaces:**
- Consumes: `Permissoes`, `pode`, `acessoDaRota`, `ABAS_PACIENTE` (Task 1); RPC `meu_acesso` (Task 2).
- Produces:
  - `clinicStore` ganha `permissoes: Permissoes | null`, `isOwner: boolean`, `roleName: string | null`; `professionalId`/`professionalName` passam a `string | null`.
  - `usePode(modulo: Modulo | Modulo[], nivel: 'read' | 'write'): boolean` e `useEhDono(): boolean` em `src/lib/acesso/tela.ts`.
  - `estadoDoAcesso(dados: unknown): 'ok' | 'sem-clinica' | 'desativado' | 'sem-modulos'` em `src/lib/acesso/tela.ts` (puro).
  - `rotaPermitida(pathname: string, p: Permissoes, isOwner: boolean): boolean` em `src/lib/acesso/tela.ts`.
  - `primeiraRotaPermitida(p: Permissoes, isOwner: boolean): string` — ordem `/agenda, /pacientes, /orcamentos, /financeiro, /mensagens, /convenios, /protese, /estoque, /relatorios, /configuracoes`; o proxy continua mandando para `/agenda` e o `GuardaModulo` redireciona para cá quando `/agenda` não é permitida.

Comportamento:
- `ClinicProvider` chama `supabase.rpc('meu_acesso')`. `estadoDoAcesso`: `null` → mensagem atual de "não vinculada" com o texto "Peça ao responsável pela clínica para convidar você em Configurações → Usuários."; `active:false` → "Seu acesso a esta clínica foi desativado. Fale com o responsável pela clínica."; nenhum módulo ≠ `none` e não é Dono → "Seu cargo ainda não tem acesso a nenhum módulo. Fale com o responsável pela clínica.". Os três com botão Sair.
- `GuardaModulo` (dentro de `ClinicProvider`, envolvendo `{children}` no layout) usa `usePathname`; sem permissão mostra cartão "Você não tem acesso a este módulo" com link para `primeiraRotaPermitida`.
- Navbar (lateral e inferior) e `BuscaRapida` só mostram links permitidos (`rotaPermitida`). Os contadores só fazem `fetch` quando o módulo é permitido: conversas pendentes → `mensagens` read; convênios → `convenios` read; orçamentos aprovados → `orcamentos` read. A busca rápida só busca pacientes com `pacientes` read.
- Configurações: cada cartão aparece se `rotaPermitida('/configuracoes/<id>')`; cartões **Usuários** e **Cargos** (novos, Task 8) só para o Dono.
- Ficha do paciente: abas filtradas por `ABAS_PACIENTE`; na Visão Geral, o cartão "Últimas Evoluções" e seu botão Adicionar só com `prontuario` read/write.
- Agenda: ações que abrem `ModalEvolucao` só com `prontuario` write.
- Relatórios: `BlocoFinanceiro` só com `financeiro` read.
- "Só vê": nas páginas de cada módulo, os botões de criar/editar/apagar principais (Nova consulta, Novo paciente, Novo orçamento, lançamentos do Financeiro, Nova guia/lote, Novo produto/Entrada/Saída, Nova prótese, Nova evolução, Nova anamnese) ficam escondidos com `usePode(modulo, 'write')`. O banco recusa o que escapar; a mensagem de erro de RLS que já aparece no toast é aceitável.

- [ ] **Step 1: Write the failing test** `tests/acesso/tela.test.ts`:
  - `estadoDoAcesso(null) === 'sem-clinica'`; `({ active:false, ... }) === 'desativado'`; Recepcionista com tudo `none` e `is_owner:false` → `'sem-modulos'`; mesmo com `is_owner:true` → `'ok'`.
  - `rotaPermitida('/financeiro', dentista, false) === false`; `('/configuracoes', recepcionista, false) === true` (tem `mensagens`); `('/configuracoes/usuarios', recepcionista, false) === false`; `('/configuracoes/usuarios', qualquer, true) === true`.
  - `primeiraRotaPermitida({...tudoNone, financeiro:'read'}, false) === '/financeiro'`.
- [ ] **Step 2:** Run `npx vitest run tests/acesso/tela.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Implementar `tela.ts` e depois as telas da lista.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit`, `npm run lint` — Expected: limpos. `npm run dev` com o SQL aplicado no banco de desenvolvimento: logado como o Dono da conta demo, todo o menu aparece igual a antes.
- [ ] **Step 5:** Commit `feat(acesso): menu, páginas e ações respeitam o cargo`.

---

### Task 7: API de Usuários e Cargos

**Files:**
- Create: `src/lib/usuarios/repo.ts`, `src/lib/usuarios/validar.ts`, `src/app/api/usuarios/route.ts`, `src/app/api/usuarios/[id]/route.ts`, `src/app/api/usuarios/[id]/reenviar/route.ts`, `src/app/api/cargos/route.ts`, `src/app/api/cargos/[id]/route.ts`
- Test: `tests/usuarios/validar.test.ts`, `tests/usuarios/rotas.test.ts`

**Interfaces:**
- Consumes: `withClinic` com `{ dono: true }` (Task 4), `validarPermissoes` (Task 1), `auth_user_id_by_email`, trigger `ULTIMO_DONO` (Task 2).
- Produces (todas exigem `{ dono: true }`; `id` = `clinic_users.id` / `clinic_roles.id`, validados com `isUuid`):
  - `GET /api/usuarios` → `{ usuarios: { id, userId, nome, email, cargoId, cargoNome, ehDono, ativo, profissionalId, profissionalNome, convitePendente }[] }` (`email` e `convitePendente` = `!last_sign_in_at` via `admin.auth.admin.getUserById`).
  - `POST /api/usuarios` body `{ email, nome, cargoId, profissionalId? }` → 201 `{ id, convidado: boolean }`.
  - `PATCH /api/usuarios/[id]` body `{ cargoId?, ativo?, profissionalId? | null }` → 200.
  - `POST /api/usuarios/[id]/reenviar` → 200.
  - `GET /api/cargos` → `{ cargos: { id, nome, ehDono, permissoes, usuarios: number }[] }`; `POST /api/cargos` `{ nome, permissoes }` → 201 `{ id }`; `PATCH /api/cargos/[id]` `{ nome?, permissoes? }`; `DELETE /api/cargos/[id]`.
  - `validarConvite(raw)`, `validarEdicaoUsuario(raw)`, `validarCargo(raw)` em `validar.ts`, no estilo `{ok:true, input} | {ok:false, error}`.
  - `createUsuariosRepo(admin: SupabaseClient)` em `repo.ts` com os métodos que as rotas usam; dependências injetadas para o teste com `fakeAdmin`.

Regras:
- Convite: e-mail normalizado (`trim().toLowerCase()`). `auth_user_id_by_email` → se o id existe e já tem `clinic_users` nesta clínica: 409 `'Este e-mail já é usuário desta clínica.'`; em outra: 409 `'Este e-mail já usa o sistema em outra clínica.'`; existe sem vínculo: cria o vínculo, `convidado:false`. Não existe: `admin.auth.admin.inviteUserByEmail(email, { data: { convite: 'true', name: nome }, redirectTo: \`${process.env.APP_URL}/definir-senha\` })`, depois cria o vínculo com `invited_at = now()`, `convidado:true`. Se criar o vínculo falhar depois do convite, apaga o usuário convidado (`admin.auth.admin.deleteUser`).
- `profissionalId`: precisa ser da clínica; já ligado a outro vínculo → 409 `'Este profissional já está ligado a outro usuário.'`. Ao ligar/desligar, atualizar também `professionals.user_id` (código existente, como `src/lib/orcamentos/repo.ts:105`, ainda procura o profissional por ele).
- Cargo de Dono só pode ser dado/tirado por esta rota; o Dono não pode mudar o próprio cargo nem se desativar: 422 `'Você não pode alterar o seu próprio acesso.'`. Erro `ULTIMO_DONO` do banco → 422 `'A clínica precisa de pelo menos um Dono ativo.'`.
- Reenviar: só com `convitePendente`; chama `inviteUserByEmail` de novo; se o Supabase recusar por já existir, usa `admin.auth.resetPasswordForEmail(email, { redirectTo: .../definir-senha })`.
- Cargos: o cargo `is_owner` não pode ser editado nem apagado (422 `'O cargo Dono sempre tem acesso a tudo.'`); nome único na clínica (409 `'Já existe um cargo com esse nome.'`); apagar cargo com usuários → 409 `'Mude o cargo dos usuários antes de apagar.'`.

- [ ] **Step 1: Write the failing tests**:
  - `validar.test.ts`: e-mail inválido → erro; nome vazio → erro; `cargoId` não-uuid → erro; `validarCargo({ nome:'Auxiliar', permissoes:{ estoque:'write' } })` ok com demais `none`; permissão com módulo desconhecido → erro.
  - `rotas.test.ts` (mocks de `getAcesso` com `acessoFalso`, de `createAdminClient` com `fakeAdmin` + `auth.admin` e `rpc` falsos): Recepcionista em `GET /api/usuarios` → 403; convite novo chama `inviteUserByEmail` com `data.convite === 'true'` e `redirectTo` terminando em `/definir-senha` → 201 `convidado:true`; e-mail de outra clínica → 409 com a mensagem exata; e-mail sem vínculo → 201 `convidado:false` e `inviteUserByEmail` não chamado; Dono alterando o próprio cargo → 422; erro `ULTIMO_DONO` → 422 com a mensagem; profissional já ligado → 409; `PATCH /api/cargos/<dono>` → 422; `DELETE` de cargo com usuários → 409.
- [ ] **Step 2:** Run `npx vitest run tests/usuarios` — Expected: FAIL.
- [ ] **Step 3:** Implementar repo, validações e rotas.
- [ ] **Step 4:** Run `npx vitest run tests/usuarios` e `npx vitest run tests/acesso/rotas-cobertas.test.ts` — Expected: PASS.
- [ ] **Step 5:** Commit `feat(usuarios): convidar, editar e desativar usuários; cargos da clínica`.

---

### Task 8: Telas de Usuários, Cargos e definir senha

**Files:**
- Create: `src/app/(dashboard)/configuracoes/usuarios/page.tsx`, `src/app/(dashboard)/configuracoes/cargos/page.tsx`, `src/components/usuarios/ModalConvite.tsx`, `src/components/usuarios/GradePermissoes.tsx`, `src/app/(auth)/definir-senha/page.tsx`
- Modify: `src/app/(dashboard)/configuracoes/page.tsx` (cartões Usuários e Cargos, ícones `UserCog` e `ShieldCheck`), `src/proxy.ts`
- Test: `tests/acesso/proxy.test.ts` (se o proxy não tiver teste, testar a função pura extraída `rotaSemLogin(pathname): boolean`)

**Interfaces:**
- Consumes: rotas da Task 7; `MODULOS`, `ROTULO_MODULO` (Task 1); `useEhDono` (Task 6).

Telas (seguindo o estilo de `configuracoes/profissionais`):
- **Usuários:** tabela Nome · E-mail · Cargo · Profissional da agenda · Situação ("Ativo", "Convite enviado", "Desativado"). Botão **Convidar usuário** abre `ModalConvite` (Nome, E-mail, Cargo — select dos cargos, Profissional da agenda — select opcional com "Nenhum"). Por linha: trocar cargo (select), ligar profissional, Desativar/Reativar, Reenviar convite (só pendente). A linha do próprio Dono não tem essas ações. Sucesso do convite: toast "Convite enviado para {email}." ou "{nome} já tinha conta e já pode entrar.".
- **Cargos:** lista com nome e nº de usuários; Dono aparece com selo "Acesso total" e sem editar. Editar/Novo abre `GradePermissoes`: uma linha por módulo (`ROTULO_MODULO`), três opções em segmentos "Não vê · Só vê · Vê e altera". Novo cargo tem "Copiar de" (select de cargos). Apagar só sem usuários.
- **Definir senha** (`/definir-senha`): lê a sessão do link (tratar `?code=` com `exchangeCodeForSession` e `#access_token`/`refresh_token` com `setSession`); campos Nova senha + Confirmar (mín. 6); `supabase.auth.updateUser({ password })`; depois `/agenda`. Link inválido/expirado: "Este link expirou. Peça ao responsável pela clínica para reenviar o convite.".
- `proxy.ts`: `/definir-senha` passa sem login e **sem** redirecionar quem já tem sessão (mesmo tratamento de `/orcamento/`).

- [ ] **Step 1: Write the failing test**: `rotaSemLogin('/definir-senha') === true`, `rotaSemLogin('/orcamento/abc') === true`, `rotaSemLogin('/agenda') === false`.
- [ ] **Step 2:** Run `npx vitest run tests/acesso/proxy.test.ts` — Expected: FAIL.
- [ ] **Step 3:** Extrair `rotaSemLogin` no `proxy.ts` e implementar as telas.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit`, `npm run lint` — Expected: limpos. No `npm run dev`: como Dono, criar o cargo "Auxiliar" (só Estoque) e convidar um e-mail de teste; abrir o link do e-mail, definir a senha e conferir que o menu mostra só Estoque.
- [ ] **Step 5:** Commit `feat(usuarios): telas de usuários, cargos e definir senha`.

---

### Task 9: Manual, roteiro de homologação e PR

**Files:**
- Create: `src/content/ajuda/usuarios.md`, `docs/superpowers/specs/2026-11-29-cargos-roteiro-homologacao.md`
- Modify: `src/content/ajuda/indice.ts`, `tests/ajuda/manual.test.ts` (`toHaveLength(21)` → `22`), `src/content/ajuda/acesso.md` (remover "vincular login a profissional" se descrito)

- [ ] **Step 1:** Escrever o capítulo "Usuários e cargos" (convidar, cargos prontos e o que cada um vê, criar cargo, desativar, o que acontece com "só vê", o Dono sempre vê tudo) e registrá-lo no índice depois de "Profissionais".
- [ ] **Step 2:** Run `npx vitest run tests/ajuda` — Expected: PASS.
- [ ] **Step 3:** Escrever o roteiro de homologação: (1) no Supabase da homologação, em Authentication → URL Configuration, incluir `https://homolog.sistemadental.com.br/definir-senha` (e o de produção antes da etapa de produção) e conferir o modelo de e-mail "Invite user" em português; (2) rodar `supabase/2026-11-29-cargos-usuarios.sql` duas vezes; (3) checar `select count(*) from clinic_users` = número de logins de antes; (4) testar com três logins (Dono, Dentista, Recepcionista) cada item do Review Focus, incluindo abrir `/financeiro` e chamar `/api/comissoes` como Dentista; (5) na produção, só com autorização do dono e após backup conferido: mesma sequência, conferindo que a Anne entra como Dono e vê tudo.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — Expected: todos limpos.
- [ ] **Step 5:** Commit `docs(ajuda): capítulo de usuários e cargos; roteiro de homologação`. Push da branch e PR para `develop` no fork `fiusajr/odontologia` com a descrição pedindo para rodar o SQL na homologação **antes** do merge (o dono abre o PR se o `gh` não estiver logado).
