# Cadastro e cobrança (etapa 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma clínica desconhecida se cadastra sozinha em `/cadastro` (plano, clínica, dono, forma de pagamento), confirma o e-mail, usa o teste grátis e passa a pagar a mensalidade pela conta Asaas do Sistema Dental; a situação da clínica (ativa, atrasada, suspensa, cancelada) passa a mudar sozinha pela cobrança, e o Dono acompanha e cancela em Configurações → Plano e cobrança.

**Architecture:** O cadastro sai do trigger `handle_new_user` e vai para uma rota pública do servidor, que cria o login pelo `signUp` do Supabase (que manda o e-mail de confirmação) e a clínica numa função SQL única e atômica. Cliente e assinatura no Asaas só nascem depois da confirmação do e-mail (rota `/auth/confirmar`; um cron refaz o que falhar). A cobrança é porte do B.IA (`C:\Workspace\B.IA\src\lib\cobranca\*`, webhook e cron de billing): espelho das cobranças em `subscription_payments`, eventos com dedupe em `subscription_events`, e a situação recalculada a partir das cobranças por uma função pura. Tudo separado do Asaas das clínicas (`payment_connections`, `/api/webhooks/asaas`), com variáveis de ambiente próprias.

**Tech Stack:** Next.js 16 (middleware = `src/proxy.ts`; ler `node_modules/next/dist/docs/` antes de codar), Supabase Postgres + RLS + Auth, Asaas API v3, TypeScript, Vitest, PGlite (`npm run test:rls`).

**Spec:** `docs/superpowers/specs/2026-11-29-admin-planos-cargos-design.md` (seções 2, 3, 6.3 "Na clínica", 6.5, 7 item 3, 8, 9). Etapas 1 e 2 já estão na `develop` (`supabase/2026-11-29-cargos-usuarios.sql`, `supabase/2026-12-01-planos-admin.sql`). Referência de porte: `C:\Workspace\B.IA\src\lib\cobranca\{asaas,assinatura,documento,eventos,faixa,repo}.ts`, `C:\Workspace\B.IA\src\lib\empresa\situacao.ts`, `C:\Workspace\B.IA\src\app\api\webhooks\asaas\route.ts`, `C:\Workspace\B.IA\src\app\api\cron\billing\route.ts` e os testes em `C:\Workspace\B.IA\tests\cobranca\`.

## Global Constraints

- Repositório público: nada de dado real de clínica em código, testes, docs ou commits; testes usam nomes e e-mails inventados (`@exemplo.com`) e o CPF de teste `529.982.247-25`.
- **O servidor nunca recebe nem guarda número de cartão** (anti-objetivo). Nenhuma chamada ao Asaas leva `creditCard`, `creditCardHolderInfo` ou `creditCardToken`.
- SQL da etapa em `supabase/2026-12-02-cadastro-cobranca.sql`, dentro de `BEGIN/COMMIT`, que pode ser rodado mais de uma vez, rodado **depois** dos SQLs das etapas 1 e 2; `supabase/schema.sql` atualizado igual. Aplicado à mão na homologação **antes** do merge; produção só no fim, com autorização do dono.
- Conta Asaas do Sistema Dental, separada da das clínicas. Variáveis: `ASSINATURA_ASAAS_API_KEY`, `ASSINATURA_ASAAS_ENV` (só o valor exato `production` usa produção; qualquer outro, sandbox), `ASSINATURA_ASAAS_WEBHOOK_TOKEN`. Base: sandbox `https://api-sandbox.asaas.com/v3`, produção `https://api.asaas.com/v3`; cabeçalho `access_token`; `User-Agent: sistema-dental`; timeout 15 s.
- Forma de pagamento: `cartao` → assinatura `billingType: 'CREDIT_CARD'`; `pix_boleto` → `billingType: 'UNDEFINED'`. A assinatura é sempre criada **sem dados de cartão**; quem escolheu cartão paga a 1ª mensalidade pelo link da fatura (`invoiceUrl`) e o Asaas cobra as seguintes no mesmo cartão (fallback decidido pelo dono na spec 6.5; ver Task 10, conferência no sandbox).
- Assinatura mensal (`cycle: 'MONTHLY'`), valor = `plans.price_cents`, primeiro vencimento = `trial_ends_at` (nunca antes de hoje em São Paulo), descrição `Sistema Dental — plano <nome>`, `externalReference` = id da clínica.
- Situação pela cobrança (função pura, Task 1): pagamento confirmado → `ativa`; vencida há menos de `grace_days` em clínica que já pagou → `atrasada`; há `grace_days` ou mais → `suspensa`; teste vencido sem nenhum pagamento → `suspensa`; `cancelada` e `manual_suspension` nunca mudam pela cobrança.
- Status pagos do Asaas: `RECEIVED`, `CONFIRMED`, `RECEIVED_IN_CASH`. Vencida: `OVERDUE`. Cobrança com `deleted = true` é ignorada.
- Um teste grátis por CPF/CNPJ: documento que já existe em `clinics.billing_document` entra com `trial_ends_at = hoje` (sem teste).
- Cadastro não confirmado em 7 dias é apagado (clínica e login), só se `clinics.signup_pending = true`.
- Limites do cadastro: 5 tentativas por IP por hora e 3 por e-mail por dia; IP guardado só como hash SHA-256.
- Cancelamento pela clínica: com período pago, fica `ativa` até `cancel_at` (dia anterior ao próximo vencimento) e depois `cancelada`; sem pagamento (em teste), `cancelada` na hora. A assinatura no Asaas é removida no ato. `delete_after` = dia em que virou `cancelada` + 90.
- Tabelas novas (`subscription_payments`, `subscription_events`, `signup_attempts`): RLS ligada, sem policy, `REVOKE ALL` de `anon, authenticated` (só servidor).
- `clinic_events.detalhe` nunca leva dado de paciente nem CPF/CNPJ.
- Telas usam os tokens de cor do layout (petróleo/gengiva); textos em português; erros da API no formato `{ error: '...' }`.
- Toda rota nova em `src/app/api/**` que não seja `public`, `cron` ou `webhooks` usa `withClinic` ou `withPlatformAdmin` (o teste de cobertura de rotas já exige).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- **E-mail já cadastrado**: com a confirmação ligada, o `signUp` do Supabase não dá erro para e-mail existente; devolve um usuário sem `identities`. Sem tratar isso, o cadastro cria clínica órfã ou responde "confira seu e-mail" para um e-mail que nunca recebe nada. Teste na Task 6.
- **Duas assinaturas para a mesma clínica**: a confirmação do e-mail e o cron podem tentar criar a cobrança ao mesmo tempo, ou o Asaas pode cair entre criar o cliente e salvar a assinatura. Reaproveitar cliente e assinatura ativos pelo `externalReference` e gravar com compare-and-set. Teste na Task 4.
- **Webhook fora de ordem**: um `PAYMENT_OVERDUE` ou `PENDING` antigo chegando depois do `PAYMENT_RECEIVED` não pode rebaixar a cobrança paga nem a clínica. Teste na Task 5.
- **Teste vencido sem pagamento**: a 1ª fatura vence em `trial_ends_at`, vira `OVERDUE` no dia seguinte, e sem regra própria a clínica ficaria `atrasada` (com acesso total) por mais 10 dias. Precisa ir para `suspensa`; ao pagar, `ativa`. Teste na Task 1.
- **Dono de clínica suspensa precisa conseguir pagar**: a tela e a API de Plano e cobrança (link da fatura, trocar forma) não podem ser barradas pelo somente leitura. Teste na Task 9.

---

### Task 1: Regras puras da cobrança

**Files:**
- Create: `src/lib/assinatura/documento.ts`, `src/lib/assinatura/regras.ts`
- Test: `tests/assinatura/documento.test.ts`, `tests/assinatura/regras.test.ts`

**Interfaces:**
- Consumes: `Situacao`, `hojeSaoPaulo` de `src/lib/plataforma/situacao.ts`.
- Produces:
  - `validarCpfCnpj(v: string): string | null` (porte de B.IA `documento.ts`: só dígitos, 11 ou 14, rejeita todos iguais, dígitos verificadores mod 11; devolve os dígitos).
  - `type FormaPagamento = 'cartao' | 'pix_boleto'`; `FORMAS: readonly FormaPagamento[]`; `ROTULO_FORMA: Record<FormaPagamento, string>` (`Cartão de crédito`, `Pix ou boleto`); `billingTypeDe(f: FormaPagamento): 'CREDIT_CARD' | 'UNDEFINED'`.
  - `type CobrancaAssinatura = { asaasId: string; vencimento: string; valorCentavos: number; status: string; link: string | null; pagaEm: string | null; excluida: boolean }`.
  - `STATUS_PAGOS: readonly string[]` (`RECEIVED`, `CONFIRMED`, `RECEIVED_IN_CASH`).
  - `situacaoPelaCobranca(c: { status: Situacao; manualSuspension: boolean; temAssinatura: boolean; graceDays: number; trialEndsAt: string | null; cancelAt: string | null }, cobrancas: CobrancaAssinatura[], agora: Date): Situacao`.
  - `cobrancaEmAberto(cobrancas: CobrancaAssinatura[]): CobrancaAssinatura | null` (vencida mais antiga, senão pendente mais próxima; ignora excluídas).
  - `linkSeguro(url: string | null): string | null` (só `https:`).
  - `fimDoPeriodo(cobrancas: CobrancaAssinatura[], agora: Date): string | null` (dia anterior ao vencimento pendente mais próximo; sem pendente e com paga, vencimento da última paga + 1 mês − 1 dia; sem nenhuma paga, `null`).
  - `ROTULO_STATUS_COBRANCA: Record<string, string>` (`PENDING` Em aberto, `OVERDUE` Vencida, os três pagos Paga, `REFUNDED` Estornada; desconhecido mostra o próprio código).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/assinatura/documento.test.ts
expect(validarCpfCnpj('529.982.247-25')).toBe('52998224725')
expect(validarCpfCnpj('11.222.333/0001-81')).toBe('11222333000181')
expect(validarCpfCnpj('111.111.111-11')).toBeNull()
expect(validarCpfCnpj('529.982.247-26')).toBeNull()
expect(validarCpfCnpj('123')).toBeNull()

// tests/assinatura/regras.test.ts (agora = 2026-12-10T15:00:00Z, hoje SP = 2026-12-10)
const base = { status: 'ativa', manualSuspension: false, temAssinatura: true, graceDays: 10, trialEndsAt: null, cancelAt: null }
const cob = (status: string, vencimento: string, extra = {}) => ({ asaasId: vencimento, vencimento, valorCentavos: 9900, status, link: null, pagaEm: null, excluida: false, ...extra })
it('paga → ativa, inclusive vindo de suspensa sem suspensão manual', ...)        // [cob('RECEIVED','2026-11-01')] com status 'suspensa' → 'ativa'
it('vencida há 9 dias em clínica que já pagou → atrasada; há 10 → suspensa', ...) // [cob('RECEIVED','2026-10-01'), cob('OVERDUE','2026-12-01')] → 'atrasada'; OVERDUE '2026-11-30' → 'suspensa'
it('teste vencido sem nenhum pagamento → suspensa (não atrasada)', ...)          // status 'em_teste', trialEndsAt '2026-12-09', [cob('OVERDUE','2026-12-09')] → 'suspensa'
it('teste vencido sem cobrança alguma → suspensa; último dia do teste → em_teste', ...) // trialEndsAt '2026-12-09' → 'suspensa'; '2026-12-10' → 'em_teste'
it('em teste com fatura pendente continua em_teste', ...)
it('cancelada e suspensão manual nunca mudam', ...)
it('cancelAt no passado → cancelada; cancelAt hoje → continua', ...)              // cancelAt '2026-12-09' → 'cancelada'; '2026-12-10' → 'ativa'
it('sem assinatura não muda', ...)
it('ignora cobrança excluída', ...)                                               // OVERDUE excluída → 'ativa'
it('cobrancaEmAberto prefere a vencida mais antiga', ...)
it('fimDoPeriodo', ...)  // pendente 2027-01-05 → '2027-01-04'; só paga 2026-12-05 → '2027-01-04'; nenhuma paga → null
it('linkSeguro aceita só https', ...)
it('billingTypeDe', ...) // cartao → CREDIT_CARD; pix_boleto → UNDEFINED
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run tests/assinatura` → FAIL (módulos não existem).
- [ ] **Step 3: Implement** `documento.ts` (porte direto de B.IA) e `regras.ts`. Ordem das regras em `situacaoPelaCobranca`: (1) `cancelada` ou `manualSuspension` → igual; (2) `cancelAt` e hoje > `cancelAt` → `cancelada`; (3) sem assinatura → igual; (4) há vencida: sem nenhuma paga → `suspensa`, senão dias desde a vencida mais antiga ≥ `graceDays` → `suspensa`, senão `atrasada`; (5) há paga → `ativa`; (6) `em_teste` com `trialEndsAt` < hoje → `suspensa`; (7) igual. Por causa da regra (3), a (6) só vale para quem tem assinatura; o teste vencido sem assinatura já é somente leitura pela data (etapa 2).
- [ ] **Step 4: Run** — `npx vitest run tests/assinatura` → PASS.
- [ ] **Step 5: Commit** — `feat(assinatura): regras puras de documento, situação e período`.

---

### Task 2: SQL — tabelas da cobrança, cadastro atômico e trigger parado

**Files:**
- Create: `supabase/2026-12-02-cadastro-cobranca.sql`
- Modify: `supabase/schema.sql`, `tests/integracao/rls/run.mjs` (e o carregador de SQL dos testes de RLS, para aplicar o arquivo novo depois do da etapa 2), `tests/supabase/` (novo `cadastro-cobranca.test.ts`, mesmo padrão de `planos-admin.test.ts`)

**Interfaces:**
- Produces (banco):
  - `clinics.signup_pending BOOLEAN NOT NULL DEFAULT false`, `clinics.cancel_at DATE`; índice único parcial em `clinics(asaas_subscription_id) WHERE asaas_subscription_id IS NOT NULL`.
  - `subscription_payments` (id uuid, clinic_id → clinics ON DELETE CASCADE, asaas_payment_id text, asaas_subscription_id text, due_date date, value_cents int, status text, invoice_url text, paid_at date, deleted bool default false, updated_at timestamptz default now(); `UNIQUE (clinic_id, asaas_payment_id)`).
  - `subscription_events` (id uuid, asaas_event_id text NOT NULL UNIQUE, clinic_id → clinics ON DELETE SET NULL, event text, payload jsonb, received_at timestamptz default now(), processed_at timestamptz).
  - `signup_attempts` (id uuid, ip_hash text NOT NULL, email text NOT NULL, created_at timestamptz default now(); índices por `(ip_hash, created_at)` e `(email, created_at)`).
  - `criar_clinica_cadastro(p_user UUID, p_nome TEXT, p_email TEXT, p_clinica TEXT, p_documento TEXT, p_telefone TEXT, p_endereco TEXT, p_plano UUID, p_forma TEXT) RETURNS UUID`, `SECURITY DEFINER`, EXECUTE só para `service_role`. Faz o que o trigger fazia (clínica, profissional, `seed_message_settings`, `seed_clinic_roles`, `clinic_users` Dono, evento `cadastro`) e mais: plano precisa ser `public AND active` (senão `RAISE EXCEPTION 'PLANO_INVALIDO'`); `trial_ends_at` = hoje em São Paulo + `trial_days`, ou + 0 se `p_documento` já existe em outra clínica; `billing_document`, `billing_email`, `billing_method`, `phone`, `address`, `cnpj` (só se 14 dígitos), `signup_pending = true`, `status = 'em_teste'`. Detalhe do evento: `{ "plano": <nome>, "forma": <forma>, "semTeste": <bool> }` (sem documento).
  - `handle_new_user()` recriada para não criar nada (só `RETURN NEW`; comentário explicando que o cadastro agora é da rota `/api/public/cadastro`).

- [ ] **Step 1: Write the failing tests** (PGlite, `npm run test:rls` e `tests/supabase/cadastro-cobranca.test.ts`):
  - `authenticated` não lê nem grava `subscription_payments`, `subscription_events`, `signup_attempts`.
  - `authenticated` não executa `criar_clinica_cadastro` (`permission denied`).
  - Novo login em `auth.users` com `name`/`clinic_name` não cria clínica nem `clinic_users`.
  - `criar_clinica_cadastro` com plano público: clínica `em_teste`, `signup_pending`, `trial_ends_at` = hoje SP + `trial_days`, três cargos, Dono ligado ao profissional, evento `cadastro` sem o documento no detalhe.
  - Segundo cadastro com o mesmo documento: `trial_ends_at` = hoje SP; evento com `semTeste: true`.
  - Plano não público ou inativo → `PLANO_INVALIDO`, nada criado.
  - Dono não altera `signup_pending` nem `cancel_at` (fora do GRANT por coluna).
  - O arquivo roda duas vezes sem erro.
- [ ] **Step 2: Run** — `npm run test:rls` e `npx vitest run tests/supabase` → FAIL.
- [ ] **Step 3: Write the SQL** (cabeçalho no padrão do arquivo da etapa 2: o que faz, ordem "etapa 1 → etapa 2 → este", como rodar) e espelhar em `schema.sql`.
- [ ] **Step 4: Run** — os dois comandos → PASS, sem regressão nas verificações anteriores.
- [ ] **Step 5: Commit** — `feat(assinatura): SQL do cadastro atômico e das tabelas da cobrança`.

---

### Task 3: Cliente Asaas da plataforma

**Files:**
- Create: `src/lib/assinatura/asaas.ts`
- Test: `tests/assinatura/asaas.test.ts`

**Interfaces:**
- Consumes: `CobrancaAssinatura`, `FormaPagamento`, `billingTypeDe` (Task 1).
- Produces (porte de B.IA `cobranca/asaas.ts`, com os nomes abaixo):
  - `class AsaasAssinaturaError extends Error { kind: 'no_key'|'invalid_key'|'invalid_data'|'not_found'|'unavailable'|'timeout'; detail?: string }`.
  - `parseCobranca(raw: unknown): CobrancaAssinatura | null`.
  - `interface AsaasAssinaturaClient` com: `criarCliente({ nome, cpfCnpj, email, telefone?, referencia }): Promise<{ id: string }>`; `atualizarCliente(id, { cpfCnpj, email, telefone? })`; `clientePorReferencia(referencia): Promise<{ id: string } | null>`; `criarAssinatura({ clienteId, valorCentavos, proximoVencimento, descricao, referencia, forma }): Promise<{ id: string }>`; `assinaturaAtivaDoCliente(clienteId, referencia): Promise<{ id: string } | null>`; `atualizarAssinatura(id, { valorCentavos?, proximoVencimento?, forma? }): Promise<void>`; `removerAssinatura(id): Promise<void>`; `cobrancasDaAssinatura(id): Promise<CobrancaAssinatura[]>`.
  - `createAsaasAssinatura(opts: { apiKey: string; environment: 'sandbox'|'production'; fetchImpl?: typeof fetch }): AsaasAssinaturaClient`; `getAsaasAssinatura(): AsaasAssinaturaClient` (lê as variáveis `ASSINATURA_ASAAS_*` a cada chamada).
- Regras: `criarCliente` manda `notificationDisabled: false` (o Asaas avisa o cliente das faturas por e-mail). `atualizarAssinatura` manda `updatePendingPayments: true` quando muda vencimento ou forma, e `false` quando só muda valor (preço novo vale a partir da próxima cobrança). Nenhum corpo leva campo de cartão.

- [ ] **Step 1: Write the failing tests** com `fetchImpl` falso (como `C:\Workspace\B.IA\tests\cobranca\asaas.test.ts`): cabeçalhos `access_token` e `User-Agent: sistema-dental`; URL do sandbox sem `ASSINATURA_ASAAS_ENV` e de produção com `production`; `criarAssinatura({ forma: 'cartao' })` manda `billingType: 'CREDIT_CARD'`, `cycle: 'MONTHLY'`, `value: 99` para 9900 centavos, `nextDueDate`; `forma: 'pix_boleto'` manda `UNDEFINED`; nenhum corpo enviado contém as chaves `creditCard`, `creditCardHolderInfo`, `creditCardToken`; `atualizarAssinatura` com `proximoVencimento` manda `updatePendingPayments: true`, só com valor manda `false`; mapa de erros 401→`invalid_key`, 400→`invalid_data`, 404→`not_found`, 500→`unavailable`, aborto→`timeout`; sem chave → `no_key`; `cobrancasDaAssinatura` pagina enquanto `hasMore`; `parseCobranca` converte reais em centavos e `deleted`.
- [ ] **Step 2: Run** — `npx vitest run tests/assinatura/asaas.test.ts` → FAIL.
- [ ] **Step 3: Implement** portando de B.IA.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(assinatura): cliente Asaas da conta do Sistema Dental`.

---

### Task 4: Serviço da cobrança (ativar, reconciliar, trocar valor/vencimento/forma, cancelar)

**Files:**
- Create: `src/lib/assinatura/cobranca.ts`, `src/lib/assinatura/repo.ts`
- Test: `tests/assinatura/cobranca.test.ts`, `tests/assinatura/repo.test.ts`

**Interfaces:**
- Consumes: Tasks 1 e 3; `registrarEvento` de `src/lib/plataforma/eventos.ts`; `registrarAuditoria` de `src/lib/plataforma/admin.ts`.
- Produces:
  - `type ClinicaCobranca = { id; nome; telefone: string|null; status: Situacao; trialEndsAt: string|null; cancelAt: string|null; graceDays: number; manualSuspension: boolean; signupPending: boolean; documento: string|null; emailCobranca: string|null; forma: FormaPagamento|null; clienteId: string|null; assinaturaId: string|null; plano: { id; nome; precoCentavos: number } | null }`.
  - `type ResultadoCobranca = { ok: true } | { ok: false; status: 404 | 409 | 422 | 502; error: string }`.
  - `type Quem = { adminUserId: string | null; nome: string | null }` (nulo = sistema).
  - `interface CobrancaDeps { asaas(): AsaasAssinaturaClient; carregar(clinicId): Promise<ClinicaCobranca|null>; salvarClienteSeVazio(clinicId, clienteId): Promise<boolean>; salvarAssinaturaSeVazia(clinicId, assinaturaId): Promise<boolean>; salvar(clinicId, colunas: Record<string, unknown>): Promise<void>; salvarSituacaoSeIgual(clinicId, de: { status: Situacao; assinaturaId: string|null }, para: Record<string, unknown>): Promise<boolean>; salvarCobrancas(clinicId, cobrancas: CobrancaAssinatura[], assinaturaId): Promise<void>; marcarAusentesExcluidas(clinicId, assinaturaId, idsVivos: string[]): Promise<void>; cobrancas(clinicId, assinaturaId): Promise<CobrancaAssinatura[]>; evento(clinicId, tipo, quem: Quem, detalhe): Promise<void>; auditoria(quem: Quem, clinicId, acao, detalhe): Promise<void> }`.
  - `ativarCobranca(deps, clinicId, opts: { vencimento?: string }, quem: Quem, agora: Date): Promise<ResultadoCobranca>` — 404 sem clínica; 409 se `signupPending`, se já tem `assinaturaId`, ou se `cancelada`; 422 sem plano, sem documento, sem e-mail ou sem forma. Plano com preço 0: não chama o Asaas, põe `em_teste` em `ativa`, evento `cobranca` `{ acao: 'sem_cobranca' }`. Senão: cliente por `clientePorReferencia(clinicId)` ou `criarCliente`, `salvarClienteSeVazio`, assinatura por `assinaturaAtivaDoCliente` ou `criarAssinatura` com vencimento = `opts.vencimento` ou `max(trialEndsAt, hoje)`, `salvarAssinaturaSeVazia` (falso → `removerAssinatura` da que acabou de criar e 409), depois `atualizarDoAsaas`. Evento `cobranca` `{ acao: 'ativada', forma, vencimento }`. `AsaasAssinaturaError` → 502 `Asaas: <detalhe>` ou `Não foi possível falar com o Asaas. Tente de novo.`.
  - `atualizarDoAsaas(deps, clinicId, agora, quem?: Quem): Promise<ResultadoCobranca>` — busca as cobranças, `salvarCobrancas` (sem rebaixar uma cobrança já paga para `PENDING`/`OVERDUE`), `marcarAusentesExcluidas`, recalcula com `situacaoPelaCobranca` e grava com `salvarSituacaoSeIgual`; ao virar `cancelada` grava também `cancelled_at` e `delete_after` (+90). Mudou: evento `situacao` `{ de, para, origem: 'asaas' }`.
  - `trocarValor(deps, clinicId, precoCentavos): Promise<ResultadoCobranca>` (sem assinatura: ok sem fazer nada).
  - `mudarVencimento(deps, clinicId, data: string): Promise<ResultadoCobranca>` (sem assinatura: ok sem fazer nada).
  - `trocarForma(deps, clinicId, forma, quem, agora): Promise<ResultadoCobranca>` (Asaas antes do banco; grava `billing_method`; evento `cobranca` `{ acao: 'forma', de, para }`).
  - `cancelarAssinatura(deps, clinicId, quem, agora): Promise<ResultadoCobranca & { cancelaEm?: string | null }>` — 409 se já `cancelada` ou `cancel_at` marcado. Remove no Asaas (404 tolerado), limpa `asaas_subscription_id`; com `fimDoPeriodo` → grava `cancel_at`, situação não muda; sem → `cancelada`, `cancelled_at`, `delete_after`. Evento `cobranca` `{ acao: 'cancelada', cancelaEm }`.
  - `createCobrancaDeps(admin: SupabaseClient, asaas = getAsaasAssinatura): CobrancaDeps` em `repo.ts` (compare-and-set por `.is('asaas_customer_id', null)` / `.is('asaas_subscription_id', null)` / `.eq('status', de.status)`).

- [ ] **Step 1: Write the failing tests** com deps em memória (`mkDeps()` e `mkAsaas()` como em `C:\Workspace\B.IA\tests\cobranca\assinatura.test.ts`), agora fixo `2026-12-01T15:00:00Z`:
  - ativar: cria cliente e assinatura com vencimento = `trialEndsAt` e `forma`; vencimento passado vira hoje; reaproveita cliente e assinatura ativos (não cria segunda); `salvarAssinaturaSeVazia` falso → remove a assinatura criada e 409; Asaas fora → 502 e nada gravado de assinatura; `signupPending` → 409; preço 0 → `ativa` sem chamar o Asaas.
  - **duas ativações seguidas** (confirmação e cron): a segunda devolve 409 e o Asaas recebe um único `criarAssinatura`.
  - reconciliar: pagamento → `ativa`; não rebaixa cobrança paga; `manualSuspension` não muda; virar `cancelada` por `cancelAt` grava `delete_after`.
  - cancelar: com cobrança paga → `cancel_at` e situação mantida; em teste sem pagamento → `cancelada` na hora; assinatura removida nos dois; segunda chamada → 409.
  - trocarForma e mudarVencimento: Asaas chamado antes de gravar; erro do Asaas → nada gravado.
  - `repo.test.ts` (com `fakeAdmin`): os compare-and-set usam os filtros certos; `salvarCobrancas` faz upsert com `onConflict: 'clinic_id,asaas_payment_id'`.
- [ ] **Step 2: Run** — `npx vitest run tests/assinatura` → FAIL.
- [ ] **Step 3: Implement** portando de B.IA `assinatura.ts`/`repo.ts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(assinatura): serviço da cobrança com reconciliação e cancelamento`.

---

### Task 5: Webhook da assinatura e cron

**Files:**
- Create: `src/lib/assinatura/eventos.ts`, `src/app/api/webhooks/assinatura/route.ts`, `src/app/api/cron/assinaturas/route.ts`
- Modify: `supabase/agendamentos.sql` (rotina `assinaturas`, `'0 * * * *'`, POST em `<APP_URL>/api/cron/assinaturas`, no mesmo padrão das outras)
- Test: `tests/assinatura/eventos.test.ts`, `tests/assinatura/rotas.test.ts`

**Interfaces:**
- Consumes: Task 4; `authorized(header)` de `src/lib/auth/cronAuth.ts`; `createAdminClient`.
- Produces:
  - `tokenValido(token: string | null): boolean` (timingSafeEqual com `ASSINATURA_ASAAS_WEBHOOK_TOKEN`; vazio → ninguém passa).
  - `interface EventoDeps { clinicaPorAssinatura(assinaturaId): Promise<string|null>; registrarEvento({ asaasEventId, clinicId, evento, payload }): Promise<{ id: string } | null>; removerEvento(id); marcarProcessado(id); clinicasComAssinatura(): Promise<string[]>; pendentesDeCobranca(): Promise<string[]>; cadastrosVencidos(agora): Promise<{ clinicId: string; userIds: string[] }[]>; apagarCadastro(c): Promise<void> }` (implementado em `repo.ts`, junto de `createCobrancaDeps`).
  - `processarWebhook(token, body, deps: CobrancaDeps & EventoDeps, agora): Promise<{ status: 200 | 401 | 500; result?: 'ok' | 'duplicate' | 'ignored' }>` (porte de B.IA: token antes de ler o corpo; evento sem `id`/`event` → ignored; dedupe por `asaas_event_id` (23505 → duplicate); payload mínimo sem dados do cliente; clínica achada só por `payment.subscription`; aplica a cobrança do corpo e chama `atualizarDoAsaas`; erro depois de gravar o evento → `removerEvento` e 500).
  - `rodarCron(deps, agora): Promise<{ ativadas: number; reconciliadas: number; mudancas: number; apagados: number; erros: number }>`: (1) `ativarCobranca` para `pendentesDeCobranca()` (confirmadas, sem assinatura, `em_teste`, com forma); (2) `atualizarDoAsaas` para `clinicasComAssinatura()` e para clínicas com `cancel_at` vencido; (3) apaga `cadastrosVencidos` (`signup_pending = true` e criados há mais de 7 dias: apaga a clínica e os logins). Erro numa clínica conta em `erros` e segue.
  - Rotas: webhook `POST` (`runtime = 'nodejs'`, `maxDuration = 30`), lê `asaas-access-token`; cron `POST` com `authorized`, 401 sem segredo, devolve o resumo em JSON.

- [ ] **Step 1: Write the failing tests:** token errado → 401 e nada gravado; evento repetido → duplicate; assinatura desconhecida → ignored; `PAYMENT_RECEIVED` → clínica `ativa`; **`PAYMENT_OVERDUE` antigo depois do `PAYMENT_RECEIVED` da mesma cobrança não rebaixa**; erro no processamento → evento removido e 500 (reentrega processa); payload salvo não tem `customer`/`cpfCnpj`; cron: atrasada há 10 dias sem webhook → `suspensa`; cria a cobrança pendente; apaga só cadastro `signup_pending` de mais de 7 dias (confirmado nunca é apagado, mesmo antigo); `cancel_at` de ontem → `cancelada`; erro numa clínica não para as outras; rota do cron sem `Authorization` → 401.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** `npx vitest run tests/assinatura tests/acesso` → PASS (inclui o teste de cobertura de rotas).
- [ ] **Step 5: Commit** — `feat(assinatura): webhook da assinatura e cron de cobrança`.

---

### Task 6: API pública — planos, cadastro e confirmação do e-mail

**Files:**
- Create: `src/lib/assinatura/cadastro.ts`, `src/app/api/public/planos/route.ts`, `src/app/api/public/cadastro/route.ts`, `src/app/auth/confirmar/route.ts`
- Modify: `src/lib/auth/rotaSemLogin.ts` (`/auth/` sem login)
- Test: `tests/assinatura/cadastro.test.ts`, `tests/assinatura/rotasPublicas.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 4.
- Produces:
  - `GET /api/public/planos` → `{ planos: { id, nome, descricao, precoCentavos, maxProfissionais, diasTeste, modulos }[] }` (só `public AND active`, ordem `sort_order, name`), cabeçalhos `Access-Control-Allow-Origin: *` e `Cache-Control: public, max-age=300`.
  - `type CadastroInput = { planoId: string; clinica: { nome: string; documento: string; telefone: string; endereco: string }; voce: { nome: string; email: string; senha: string }; forma: FormaPagamento }`.
  - `validarCadastro(raw: unknown): { ok: true; input: CadastroInput } | { ok: false; error: string }` — nome da clínica 2–120; documento por `validarCpfCnpj`; telefone 10 ou 11 dígitos; endereço 5–300; nome 2–120; e-mail válido, minúsculo, até 254; senha 8–72; forma em `FORMAS`; `planoId` uuid.
  - `interface CadastroDeps { tentativas(ipHash, email, agora): Promise<{ porIp: number; porEmail: number }>; registrarTentativa(ipHash, email): Promise<void>; planoPublico(id): Promise<boolean>; signUp(email, senha, nome): Promise<{ userId: string } | 'existente'>; criarClinica(userId, input): Promise<string>; apagarLogin(userId): Promise<void> }`.
  - `cadastrar(deps, input, ip: string, agora): Promise<{ status: 201 | 409 | 422 | 429 | 500; body }>` — ordem: limites (`porIp >= 5` na última hora ou `porEmail >= 3` no último dia → 429 `Muitas tentativas. Tente de novo mais tarde.`), registrar tentativa, plano (422 `Plano indisponível.`), `signUp` (`'existente'` → 409 `Este e-mail já tem cadastro. Entre ou use "Esqueci a senha".`), `criarClinica` (erro → `apagarLogin` e 500). Sucesso: 201 `{ ok: true }`.
  - `signUp` real: cliente anônimo do Supabase no servidor (`createClient(URL, ANON_KEY)`), `options: { data: { name, cadastro: 'true' }, emailRedirectTo: <APP_URL>/auth/confirmar }`; resposta com `user.identities` vazio = `'existente'`. Antes disso, e-mail já em `clinic_users` ou `platform_admins` também é `'existente'`.
  - `GET /auth/confirmar?token_hash=&type=` → `verifyOtp({ token_hash, type })` com o cliente de servidor (cookies); sucesso: `signup_pending = false` na clínica do usuário, evento `email_confirmado`, `ativarCobranca` (erro só registrado; o cron refaz) e redireciona para `/agenda`; falha → `/login?erro=link`.

- [ ] **Step 1: Write the failing tests** (deps falsas e rotas com mocks como em `tests/plataforma/clinicasRotas.test.ts`): validação de cada campo (documento inválido → `CPF ou CNPJ inválido.`); 6ª tentativa do mesmo IP na hora → 429; 4ª do mesmo e-mail no dia → 429; **e-mail existente → 409 e `criarClinica` não chamada**; erro em `criarClinica` → `apagarLogin` chamado e 500; sucesso → 201; `/api/public/planos` só lista públicos ativos e manda o CORS; `/auth/confirmar` com token inválido → redirect `/login?erro=link`; válido → `signup_pending` falso, `ativarCobranca` chamada, redirect `/agenda`, e erro do Asaas não impede o redirect.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; IP do primeiro valor de `x-forwarded-for` (como `clientIp` em `src/lib/orcamentos/publico.ts`), hash SHA-256.
- [ ] **Step 4: Run** `npx vitest run tests/assinatura tests/acesso` → PASS.
- [ ] **Step 5: Commit** — `feat(cadastro): API pública de planos, cadastro e confirmação do e-mail`.

---

### Task 7: Tela `/cadastro` e login

**Files:**
- Create: `src/app/(auth)/cadastro/page.tsx` (e componentes em `src/components/cadastro/` se passar de ~250 linhas)
- Modify: `src/app/(auth)/register/page.tsx` (vira `redirect('/cadastro')` preservando `?plano`), `src/proxy.ts` (`/cadastro` em `publicPaths`; logado vai para `/agenda`), `src/app/(auth)/login/page.tsx` (link "Criar conta" para `/cadastro`; mensagens abaixo; botão "Reenviar e-mail de confirmação" com `supabase.auth.resend({ type: 'signup', email })`)
- Test: `tests/cadastro/tela.test.ts` (funções puras da tela) e ajuste do teste do proxy

**Interfaces:**
- Consumes: `GET /api/public/planos`, `POST /api/public/cadastro` (Task 6); `validarCpfCnpj`, `ROTULO_FORMA` (Task 1); `formatarCentavos`, `rotuloLimite` de `src/lib/plataforma/formatoAdmin.ts`; `NOME_MODULO` (ou equivalente) de `src/lib/acesso/modulos.ts`.
- Produces: `passoValido(passo: 1|2|3|4, dados): string | null` (mensagem do primeiro erro do passo, mesmas regras de `validarCadastro`), exportado para teste.
- Textos fixos:
  - Passos: `1. Plano`, `2. Clínica`, `3. Você`, `4. Pagamento`.
  - Cartão: `Cartão de crédito — você paga a 1ª mensalidade pelo link da fatura até o fim do teste, e as seguintes são cobradas sozinhas no mesmo cartão. Nós nunca vemos o número do cartão.`
  - Pix/boleto: `Pix ou boleto — a fatura chega por e-mail antes do fim do teste e também aparece no sistema.`
  - Fim: `Enviamos um link de confirmação para <e-mail>. Abra o e-mail para entrar no sistema.`
  - Login, e-mail não confirmado: `Confirme seu e-mail pelo link que enviamos antes de entrar.`; `?erro=link`: `O link de confirmação expirou ou já foi usado. Entre com seu e-mail e senha ou peça um novo link.`

- [ ] **Step 1: Write the failing tests** para `passoValido` (cada passo, CPF inválido, senha curta) e para o proxy (`/cadastro` aberto sem login; logado → `/agenda`; `/register?plano=x` → `/cadastro?plano=x`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** a tela (passo 1 mostra preço, dentistas, módulos opcionais incluídos e dias grátis; `?plano=<id>` já marca o plano; sem plano público mostra `Cadastro indisponível no momento.`), o redirect e o login.
- [ ] **Step 4: Run** `npx vitest run tests/cadastro tests/acesso`, `npx tsc --noEmit`, `npm run build` → PASS.
- [ ] **Step 5: Commit** — `feat(cadastro): página de cadastro em quatro passos`.

---

### Task 8: Admin — cobrança na ficha e ações ligadas ao Asaas

**Files:**
- Modify: `src/app/api/admin/clinicas/[id]/route.ts`, `src/lib/plataforma/clinicasRepo.ts`, telas em `src/app/admin/clinicas/[id]/page.tsx`, `src/app/admin/page.tsx` e componentes em `src/components/admin/`
- Test: `tests/plataforma/clinicasRotas.test.ts`, `tests/admin/telas.test.ts`

**Interfaces:**
- Consumes: Task 4 (`createCobrancaDeps`, `ativarCobranca`, `atualizarDoAsaas`, `trocarValor`, `mudarVencimento`, `cancelarAssinatura`).
- Produces:
  - PATCH `plano`: com assinatura, `trocarValor` **antes** de gravar o plano; erro do Asaas → 502 e plano não muda.
  - PATCH `teste`: com assinatura, `mudarVencimento(ate)` antes de gravar `trial_ends_at`.
  - PATCH `cancelar`: com assinatura, remove no Asaas antes (404 tolerado) e limpa `asaas_subscription_id`; cancelamento do Admin é sempre na hora.
  - PATCH novo `assinatura` `{ vencimento }` → `ativarCobranca` com esse vencimento (data válida, não antes de hoje); serve para clínica reativada ou que ficou sem cobrança.
  - PATCH novo `atualizar` → `atualizarDoAsaas` com `quem` = admin.
  - Ficha ganha `cobranca: { forma, emailCobranca, documentoFinal: string|null (só os 4 últimos dígitos), temAssinatura, cancelaEm, cobrancas: { vencimento, valorCentavos, status, link }[] (12 mais recentes) }`.
  - Lista ganha `proximaCobranca: string | null` (menor `due_date` `PENDING` não excluída).
  - Tela: bloco "Cobrança" na ficha com a tabela de faturas (link "Abrir fatura"), botões "Atualizar do Asaas" e "Gerar assinatura" (só sem assinatura); coluna "Próxima cobrança" na lista.
- [ ] **Step 1: Write the failing tests:** ordem Asaas → banco em `plano` e `teste`; 502 sem gravar; `assinatura` com data passada → 422; ficha nunca devolve o documento inteiro; lista com `proximaCobranca`; telas mostram os botões certos.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run tests/plataforma tests/admin` → PASS.
- [ ] **Step 5: Commit** — `feat(admin): cobrança da clínica na ficha e ações ligadas ao Asaas`.

---

### Task 9: Clínica — Plano e cobrança e faixa com link

**Files:**
- Create: `src/app/api/assinatura/route.ts`, `src/app/api/assinatura/cancelar/route.ts`, `src/app/(dashboard)/configuracoes/plano/page.tsx`
- Modify: `src/app/(dashboard)/configuracoes/page.tsx` (card `plano`, título `Plano e cobrança`), `src/lib/acesso/permissoes.ts` (`['/configuracoes/plano', { dono: true }]`), `src/lib/plataforma/faixa.ts`, `src/components/layout/FaixaSituacao.tsx`
- Test: `tests/assinatura/rotaClinica.test.ts`, `tests/plataforma/faixa.test.ts`, `tests/acesso/*` (regra nova)

**Interfaces:**
- Consumes: Tasks 1 e 4; `withClinic` com `{ dono: true }` **sem** `nivel: 'write'` (para a clínica suspensa conseguir pagar e trocar a forma).
- Produces:
  - `GET /api/assinatura` → `{ plano: { nome, precoCentavos } | null, situacao, trialEndsAt, forma, cancelaEm, emAberto: { vencimento, valorCentavos, link } | null, cobrancas: { vencimento, valorCentavos, status, link }[] }` (12 mais recentes; links por `linkSeguro`).
  - `PATCH /api/assinatura` `{ forma }` → `trocarForma`.
  - `POST /api/assinatura/cancelar` → `cancelarAssinatura`; resposta `{ ok: true, cancelaEm }`.
  - `EntradaFaixa` ganha `linkPagamento: string | null` e `cancelaEm: string | null`; `textoFaixa` devolve `{ tom, texto, link?: { href, rotulo } }`. Só para o Dono: em teste com fatura aberta, `link` rótulo `Pagar a 1ª mensalidade`; `atrasada` e `suspensa` (não manual) com fatura, rótulo `Pagar agora`; `cancelaEm` → tom `info`, texto `Assinatura cancelada: o acesso continua até <dd/mm/aaaa>.`.
  - `FaixaSituacao` busca `GET /api/assinatura` só quando `isOwner` e mostra o link (abre em nova aba).
  - Tela: plano e preço, situação, fim do teste, forma (trocar entre as duas), fatura em aberto com botão, lista de faturas, "Cancelar assinatura" com confirmação explicando a regra (com período pago, acesso até o fim dele; em teste, cancela na hora; os dados ficam 90 dias e depois são apagados).
- [ ] **Step 1: Write the failing tests:** não Dono → 403; **Dono de clínica suspensa abre o GET e troca a forma** (não recebe a mensagem de somente leitura); cancelar duas vezes → 409; faixa com link só para o Dono e só com `https`; texto de `cancelaEm`; `rotaPermitida('/configuracoes/plano', ...)` só para o Dono.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run tests/assinatura tests/plataforma tests/acesso`, `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** — `feat(assinatura): Plano e cobrança na clínica e faixa com link da fatura`.

---

### Task 10: Ajuda, README e roteiro de homologação

**Files:**
- Modify: `src/content/ajuda/usuarios.md` (seção "Plano e cobrança": forma de pagamento, fatura, atraso e suspensão, cancelamento), `README.md` (variáveis `ASSINATURA_ASAAS_*`, rotina `assinaturas`, confirmação de e-mail ligada e o template)
- Create: `docs/superpowers/specs/2026-12-02-cadastro-cobranca-roteiro-homologacao.md`

O roteiro, na ordem:
1. Rodar `supabase/2026-12-02-cadastro-cobranca.sql` (depois das etapas 1 e 2).
2. Asaas **sandbox** do Sistema Dental: criar a chave e preencher `ASSINATURA_ASAAS_API_KEY` e `ASSINATURA_ASAAS_ENV=sandbox` no Coolify da homologação; gerar um token aleatório (32+ caracteres, sem sequência numérica) para `ASSINATURA_ASAAS_WEBHOOK_TOKEN`; cadastrar o webhook `https://homolog.sistemadental.com.br/api/webhooks/assinatura` com esse token e os eventos `PAYMENT_*`.
3. Supabase da homologação: ligar "Confirm email"; no template "Confirm signup", link `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=email`; liberar `/auth/confirmar` em Redirect URLs.
4. Rodar de novo `supabase/agendamentos.sql` (rotina `assinaturas`).
5. No Admin, criar um plano **público** com preço (o cadastro não abre sem um).
6. Testes: cadastro com Pix/boleto e com cartão; e-mail repetido; CPF repetido sem teste; confirmação; fatura criada no sandbox e link na faixa; pagar no sandbox → `ativa`; vencer no sandbox → `atrasada`/`suspensa`; trocar forma; cancelar; Admin: estender teste muda o vencimento no Asaas, trocar plano muda o valor.
7. **Conferência do cartão** (decide se o fallback basta): numa assinatura com cartão, pagar a 1ª fatura pelo link com o cartão de teste do sandbox e conferir no painel do Asaas que a próxima cobrança fica no mesmo cartão e é cobrada sozinha. Se não ficar, anotar e falar com o dono antes da produção.
8. Produção (no fim de todas as etapas): mesma ordem, chave de produção, `ASSINATURA_ASAAS_ENV=production`, webhook com o domínio de produção.

- [ ] **Step 1:** escrever os três arquivos.
- [ ] **Step 2:** `npm test`, `npm run test:rls`, `npx tsc --noEmit`, `npm run lint` (só os 12 erros antigos), `npm run build` → tudo verde.
- [ ] **Step 3: Commit** — `docs: ajuda e roteiro de homologação do cadastro e da cobrança`.
