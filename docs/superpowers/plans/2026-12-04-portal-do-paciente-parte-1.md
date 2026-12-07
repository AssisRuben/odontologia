# Portal do paciente — parte 1 (portal base) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O paciente abre `/p/<código>` pelo WhatsApp, confirma a data de nascimento e vê/mexe em consultas, tratamento e parcelas; a clínica liga e configura o portal e manda o link.

**Architecture:** Páginas e rotas públicas em `src/app/p/[token]/` (mesmo app Next.js, padrão de `/orcamento/[token]`), lendo e gravando só pelo servidor com o cliente admin, sempre filtrado por `clinic_id` + `patient_id` da sessão. Sessão = cookie HMAC por link (`Path=/p/<token>`, 30 dias). Regras puras em `src/lib/portal/*` (testadas com Vitest), acesso a dados em `src/lib/portal/repo.ts`. A agenda reaproveita `calcularHorarios` e a função SQL de marcação do agente do WhatsApp.

**Tech Stack:** Next.js 16.2 (App Router; ler `node_modules/next/dist/docs/` — ex.: `cookies()` é assíncrono e só grava em Route Handler/Server Function), Supabase (Postgres, service role), Vitest, PGlite (`npm run test:rls`), Tailwind com os tokens de `globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-04-portal-do-paciente-design.md` (§6 e §6.4.1). Mockup aprovado: `.superpowers/brainstorm/8833-1796411657/content/portal-marca-v2.html` (no repositório principal `c:\Workspace\odontologia`, fora do git) e tela "4. Marcar" em `portal-inicio.html`.

## Global Constraints

- Trabalhar na worktree `c:\Workspace\odontologia-portal`, branch `feat/portal-paciente`. `node_modules` não existe na worktree: rodar `npm install` uma vez na Tarefa 1.
- Vitest no Windows: rodar a partir de `C:/` maiúsculo (`cd C:/Workspace/odontologia-portal && npx vitest run …`).
- Respostas públicas: `Cache-Control: no-store`, `X-Robots-Tag: noindex` (reusar `PUBLIC_HEADERS`/`publicJson` de `src/lib/orcamentos/publicoHttp.ts`); páginas com `robots: { index: false, follow: false }`.
- Nunca colocar nome, telefone, data de nascimento ou ids do paciente em URL ou `console.*`. Só o token opaco na URL.
- Toda consulta do portal ao banco filtra por `clinic_id` **e** `patient_id` da sessão; ids recebidos do navegador (consulta, profissional, tipo) são sempre conferidos contra esses dois.
- Cores só pelos tokens (`bg-petroleo`, `text-tinta`, `bg-gengiva`, `border-linha`, `bg-porcelana-2`…), nunca hex solto em componente (o SVG da marca é exceção, copiar de `src/components/layout/LogoDente.tsx`).
- Textos de tela em português do Brasil, como no mockup.
- SQL novo em `supabase/2026-12-04-portal-paciente.sql`, idempotente ("pode rodar mais de uma vez"), e as mesmas mudanças refletidas em `supabase/schema.sql`.
- Nova variável de ambiente `PORTAL_SECRET` (≥ 32 caracteres) em `.env.example` com comentário; sem ela o portal responde "Portal indisponível".
- Fuso: `clinics.messaging_config.timezone` via `normalizeMessagingConfig` (padrão `America/Sao_Paulo`).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Família no mesmo celular** — dois pacientes (mãe e filho) abertos no mesmo navegador: cada link tem sua própria sessão; entrar no do filho não abre o da mãe. Teste na Tarefa 3 (`cookie de um link não vale em outro`).
2. **Paciente sem `whatsapp`/`phone` ou com `whatsapp_opt_out`** — "Enviar link do portal" responde 422 com a mensagem do `sendManual`, e o botão "Copiar link" continua funcionando. Teste na Tarefa 8.
3. **Consulta que a recepção alterou depois que a tela abriu** (já cancelada ou já `waiting`) — remarcar/desmarcar/confirmar devolve 409 "Esta consulta mudou. Atualize a página." sem gravar. Teste na Tarefa 5.
4. **Data de nascimento digitada em formatos diferentes** (`05/03/1990`, `5/3/1990`, `05031990`) — todas aceitas; data impossível (`31/02/1990`) conta como erro de formato, **não** como tentativa errada. Teste na Tarefa 2.
5. **Clínica com teste vencido / suspensa** — o portal abre só para ver; nenhuma rota de agenda grava (403 "A clínica está com o sistema bloqueado. Fale com a clínica."). Teste na Tarefa 5.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/2026-12-04-portal-paciente.sql` (+ `schema.sql`) | tabelas, coluna, funções, módulo nos planos |
| `src/lib/acesso/modulos.ts`, `src/lib/plataforma/planos.ts`, telas de plano | módulo de plano `portal_paciente` |
| `src/lib/portal/config.ts` | `PortalConfig`, normalizar/validar |
| `src/lib/portal/sessao.ts` | assinar/verificar cookie |
| `src/lib/portal/acesso.ts` | data de nascimento, travas, decisão de acesso |
| `src/lib/portal/repo.ts` | todo acesso a dados do portal (cliente admin) |
| `src/lib/portal/contexto.ts` | `abrirSessao`: token + cookie → sessão ou motivo |
| `src/lib/portal/visao.ts` | montar Início, Consultas, Tratamento, Pagar (puro) |
| `src/lib/portal/agenda.ts` | regras de marcar/remarcar/desmarcar/confirmar |
| `src/lib/portal/links.ts` | `portalUrl`, garantir link (equipe e mensagens) |
| `src/app/p/[token]/**` | páginas, rotas `api/*`, manifest |
| `src/app/api/portal/**` | rotas da equipe (config, paciente) |
| `src/app/(dashboard)/configuracoes/portal/page.tsx` | configuração |
| `src/components/portal/**` | componentes das telas do paciente |
| `src/components/paciente/PortalDoPaciente.tsx` | ações no prontuário |
| `src/lib/messaging/*` | variável `{portal}` |
| `src/components/agenda/*` | marca "Portal" |
| `tests/portal/**`, `tests/integracao/rls/run.mjs` | testes |

---

### Task 1: SQL do portal, módulo de plano e testes de banco

**Files:**
- Create: `supabase/2026-12-04-portal-paciente.sql`
- Modify: `supabase/schema.sql` (mesmas definições, nos lugares das tabelas/funções equivalentes)
- Modify: `tests/integracao/rls/run.mjs` (constante `PORTAL` + cenário)
- Modify: `src/lib/acesso/modulos.ts`, `src/lib/plataforma/planos.ts`, `src/components/cadastro/PassoPlano.tsx`, formulário de plano do Admin (`grep -rn "MODULOS_OPCIONAIS" src` e usar a lista nova onde a lista é de **plano**)
- Modify: `.env.example`
- Test: `tests/plataforma/planos.test.ts` (o existente; acrescentar casos)

**Interfaces:**
- Produces (SQL):
  - `patient_portal_links(id UUID PK, clinic_id UUID NOT NULL → clinics ON DELETE CASCADE, patient_id UUID NOT NULL → patients ON DELETE CASCADE, token TEXT NOT NULL UNIQUE, session_version INT NOT NULL DEFAULT 1, failed_attempts INT NOT NULL DEFAULT 0, total_failed INT NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ, blocked_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ, last_access_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`; índice único parcial `(patient_id) WHERE revoked_at IS NULL`; RLS ligada, **sem policies**; `REVOKE ALL … FROM anon, authenticated`.
  - `portal_events(id UUID PK, clinic_id, patient_id, link_id → patient_portal_links ON DELETE SET NULL, kind TEXT NOT NULL CHECK (kind IN ('acesso_ok','acesso_erro','travado','confirmou','remarcou','desmarcou','marcou','abriu_pagamento')), appointment_id UUID NULL, created_at TIMESTAMPTZ DEFAULT now())`; índice `(clinic_id, patient_id, created_at DESC)`; RLS ligada sem policies; revoke igual.
  - `ALTER TABLE clinics ADD COLUMN IF NOT EXISTS portal_config JSONB NOT NULL DEFAULT '{}'::jsonb` (fora de `COLUNAS_CLINICA_EDITAVEIS`: só o servidor grava).
  - `portal_registrar_erro(p_link UUID, p_now TIMESTAMPTZ) RETURNS TEXT` — atômica (`UPDATE … RETURNING`): `failed_attempts+1`, `total_failed+1`; se `total_failed >= 10` → `blocked_at = p_now`, retorna `'bloqueado'`; senão se `failed_attempts >= 5` → `locked_until = p_now + 15 min`, `failed_attempts = 0`, retorna `'espera'`; senão `'ok'`. Grant só `service_role`.
  - `portal_registrar_acerto(p_link UUID, p_now TIMESTAMPTZ) RETURNS VOID` — zera `failed_attempts`, `total_failed`, `locked_until`; `last_access_at = p_now`. Grant só `service_role`.
  - `portal_garantir_link(p_clinic UUID, p_patient UUID, p_token TEXT) RETURNS TABLE(id UUID, token TEXT)` — devolve o link ativo do paciente ou insere um com `p_token` (corrida resolvida por `ON CONFLICT` no índice parcial + novo SELECT); `CONSULTA_INVALIDA` se o paciente não for da clínica. Grant só `service_role`.
  - `book_whatsapp_appointment(…, p_replace_id UUID DEFAULT NULL, p_source TEXT DEFAULT 'whatsapp')` — `DROP FUNCTION` da assinatura antiga de 7 parâmetros antes do `CREATE`; `p_source IN ('whatsapp','portal')` senão `CONSULTA_INVALIDA`; com `p_replace_id`, a linha nova recebe o `source` da consulta antiga; sem, recebe `p_source`. Resto do corpo igual ao de `2026-11-26-cancelado-por.sql`. Grant só `service_role`.
  - `UPDATE plans SET modules = array_append(modules, 'portal_paciente') WHERE NOT ('portal_paciente' = ANY(modules));` e `ALTER TABLE plans ALTER COLUMN modules SET DEFAULT '{portal_paciente}'`.
- Produces (TS, `src/lib/acesso/modulos.ts`): `export const MODULOS_SO_DE_PLANO = ['portal_paciente'] as const; export type ModuloDePlano = Modulo | (typeof MODULOS_SO_DE_PLANO)[number]; export const MODULOS_OPCIONAIS_DE_PLANO: readonly ModuloDePlano[]` (= `MODULOS_OPCIONAIS` + `portal_paciente`); `export const ROTULO_MODULO_DE_PLANO: Record<ModuloDePlano, string>` (`portal_paciente: 'Portal do paciente'`). `MODULOS`, `Permissoes` e a tela de cargos **não mudam**.

- [ ] **Step 1:** `cd C:/Workspace/odontologia-portal && npm install` — termina sem erro.
- [ ] **Step 2: Teste de planos que falha** — em `tests/plataforma/planos.test.ts`: `it('aceita portal_paciente como módulo de plano')` (validar plano com `modulos: ['portal_paciente']` → `ok: true`) e `it('plano novo vem com portal_paciente marcado')` (valor inicial do formulário/normalização → contém `'portal_paciente'`; usar a função de planos.ts que monta o plano vazio, ou criá-la como `planoVazio(): { modulos: ModuloDePlano[] … }` se não existir).
- [ ] **Step 3:** `npx vitest run tests/plataforma/planos.test.ts` → FAIL (módulo inválido).
- [ ] **Step 4:** Implementar as listas em `modulos.ts`, trocar `MODULOS_OPCIONAIS` por `MODULOS_OPCIONAIS_DE_PLANO`/`ROTULO_MODULO_DE_PLANO` em `planos.ts`, `PassoPlano.tsx` e formulário do Admin. Rodar de novo → PASS.
- [ ] **Step 5: SQL** — escrever `2026-12-04-portal-paciente.sql` (cabeçalho no estilo de `2026-11-26-cancelado-por.sql`: o que faz, "Rode depois de supabase/2026-12-03-excluir-paciente.sql", como aplicar) e refletir em `schema.sql`.
- [ ] **Step 6: Cenário RLS que falha primeiro** — em `run.mjs`: `export const PORTAL = ler(path.join(REPO, 'supabase/2026-12-04-portal-paciente.sql'))` e `await cenario('Portal do paciente (banco novo + arquivo 2x)', …)` que, com `novoBanco(SCHEMA_NOVO)` + `rodar(db, PORTAL)` duas vezes, verifica:
  - `authenticated` e `anon` não leem nem gravam `patient_portal_links` / `portal_events` (erro de permissão);
  - `portal_registrar_erro` 5× → 5º retorna `'espera'` e `locked_until` ≈ now+15min; mais 5× → 10º acumulado retorna `'bloqueado'` e `blocked_at` preenchido; `portal_registrar_acerto` zera tudo;
  - `portal_garantir_link` 2× para o mesmo paciente devolve o mesmo `id`; paciente de outra clínica → `CONSULTA_INVALIDA`;
  - marcação nova com `p_source => 'portal'` grava `source='portal'`; remarcação (`p_replace_id`) de consulta com `source='manual'`/nulo grava a nova com o mesmo `source` e a antiga `cancelled`/`cancelled_by='patient'`; `p_source => 'x'` → `CONSULTA_INVALIDA`;
  - todo plano existente passa a conter `portal_paciente` e rodar 2× não duplica.
  Também o cenário com banco antigo + etapas: usar o padrão de `EXCLUIR` (aplicar `PORTAL` depois de `MIGRACAO`, `PLANOS`, `CADASTRO`, `FLUXO`, `EXCLUIR`).
- [ ] **Step 7:** `npm run test:rls` → todos os cenários OK (incluindo os antigos).
- [ ] **Step 8:** `.env.example`: `PORTAL_SECRET=` com comentário "segredo do cookie do portal do paciente; 32+ caracteres; trocar desconecta todos os pacientes".
- [ ] **Step 9: Commit** — `feat(portal): tabelas, funções, módulo de plano e testes de banco`.

---

### Task 2: Regras puras — configuração, cookie e acesso

**Files:**
- Create: `src/lib/portal/config.ts`, `src/lib/portal/sessao.ts`, `src/lib/portal/acesso.ts`
- Test: `tests/portal/config.test.ts`, `tests/portal/sessao.test.ts`, `tests/portal/acesso.test.ts`

**Interfaces:**
- Produces:
  - `type PortalConfig = { enabled: boolean; booking_enabled: boolean; tipos_liberados: string[]; horas_minimas_alterar: number }`; `PORTAL_CONFIG_PADRAO = { enabled: false, booking_enabled: false, tipos_liberados: [], horas_minimas_alterar: 24 }`; `normalizePortalConfig(raw: unknown): PortalConfig`; `validatePortalConfig(raw: unknown, idsTipos: Set<string>): { ok: true; config: PortalConfig } | { ok: false; error: string }` (horas inteiras 0–168; tipos devem existir em `idsTipos`, duplicados removidos).
  - `type SessaoCookie = { l: string /* link id */; v: number /* session_version */; e: number /* exp, ms */ }`; `SESSAO_DIAS = 30`; `nomeCookie(): 'portal_sessao'`; `assinarSessao(s: SessaoCookie, segredo: string): string` (`base64url(JSON).base64url(HMAC-SHA256)`); `lerSessao(valor: string | undefined, segredo: string, agora: Date): SessaoCookie | null` (assinatura via `timingSafeEqual`, vencida → null, formato ruim → null).
  - `parseDataNascimento(texto: string): string | null` → `'YYYY-MM-DD'`; aceita `dd/mm/aaaa`, `d/m/aaaa`, `ddmmaaaa`, `dd-mm-aaaa`; rejeita data impossível e ano < 1900 ou no futuro.
  - `type EstadoLink = { revoked_at: string | null; blocked_at: string | null; locked_until: string | null }`; `situacaoDoLink(l: EstadoLink, agora: Date): 'ok' | 'revogado' | 'bloqueado' | 'espera'`.
  - Textos: `TEXTO_ESPERA = 'Muitas tentativas. Tente de novo em 15 minutos.'`, `TEXTO_BLOQUEADO = 'Acesso travado por segurança. Fale com a clínica para liberar.'`, `TEXTO_INDISPONIVEL = 'Portal indisponível. Fale com a clínica.'`, `TEXTO_DATA_ERRADA = 'Data de nascimento não confere.'`, `TEXTO_DATA_FORMATO = 'Digite a data como dd/mm/aaaa.'`.

- [ ] **Step 1: Testes que falham**
  - `config.test.ts`: `normalizePortalConfig(null)` = padrão; `normalizePortalConfig({ horas_minimas_alterar: 'x' }).horas_minimas_alterar === 24`; `validatePortalConfig({ ...padrão, tipos_liberados: ['a','a','zz'] }, new Set(['a']))` → `ok:false` (tipo inexistente); com `['a','a']` → `ok:true`, `tipos_liberados` `['a']`; `horas_minimas_alterar: 200` → `ok:false`.
  - `sessao.test.ts`: ida e volta (`lerSessao(assinarSessao(s, K), K, agora)` igual a `s`); outro segredo → `null`; um caractere trocado no payload → `null`; `e` no passado → `null`; `undefined`/`'lixo'` → `null`.
  - `acesso.test.ts`: `parseDataNascimento('05/03/1990')`, `('5/3/1990')`, `('05031990')`, `('05-03-1990')` → `'1990-03-05'`; `('31/02/1990')`, `('1990-03-05')`, `('05/03/1890')`, data de amanhã → `null`. `situacaoDoLink`: revogado ganha de tudo; `blocked_at` → `'bloqueado'`; `locked_until` futuro → `'espera'`, passado → `'ok'`.
- [ ] **Step 2:** `npx vitest run tests/portal` → FAIL (módulos inexistentes).
- [ ] **Step 3:** Implementar os três arquivos (`node:crypto` `createHmac`/`timingSafeEqual`; `normalize*` no estilo de `src/lib/agente/agendamento/config.ts`).
- [ ] **Step 4:** `npx vitest run tests/portal` → PASS.
- [ ] **Step 5: Commit** — `feat(portal): configuração, cookie assinado e regras de acesso`.

---

### Task 3: Repositório, abertura de sessão e tela de acesso

**Files:**
- Create: `src/lib/portal/repo.ts`, `src/lib/portal/contexto.ts`, `src/lib/portal/links.ts`
- Create: `src/app/p/[token]/page.tsx` (decide entre acesso e Início), `src/app/p/[token]/api/entrar/route.ts`, `src/app/p/[token]/api/sair/route.ts`, `src/components/portal/TelaAcesso.tsx`, `src/components/portal/MarcaDental.tsx`
- Modify: `src/lib/auth/rotaSemLogin.ts` (+ `pathname.startsWith('/p/')`) e seu teste
- Test: `tests/portal/contexto.test.ts`, `tests/portal/entrar.test.ts`, teste existente de `rotaSemLogin`

**Interfaces:**
- Consumes: Task 1 (tabelas/funções), Task 2 (`lerSessao`, `assinarSessao`, `parseDataNascimento`, `situacaoDoLink`, `normalizePortalConfig`).
- Produces:
  - `TOKEN_RE` reaproveitado de `src/lib/orcamentos/links.ts` (exportar de lá) e `newToken()` idem.
  - `interface PortalDeps { buscarLink(token: string): Promise<LinkPortal | null>; registrarErro(linkId: string, agora: Date): Promise<'ok'|'espera'|'bloqueado'>; registrarAcerto(linkId: string, agora: Date): Promise<void>; registrarEvento(e: EventoPortal): Promise<void>; /* + leituras das Tasks 4–5 */ }` com `LinkPortal = { id, clinic_id, patient_id, token, session_version, revoked_at, blocked_at, locked_until, birthdate: string | null, patient_first_name: string, clinic: { name: string; status: Situacao; trial_ends_at: string | null; portal_config: PortalConfig; modulo_liberado: boolean; timezone: string; whatsapp: string | null } }` (um SELECT com joins + `modulo_no_plano` via RPC). `createPortalDeps(admin: SupabaseClient): PortalDeps`.
  - `type EventoPortal = { clinic_id: string; patient_id: string; link_id: string; kind: 'acesso_ok'|'acesso_erro'|'travado'|'confirmou'|'remarcou'|'desmarcou'|'marcou'|'abriu_pagamento'; appointment_id?: string | null }`.
  - `type SessaoPortal = { linkId: string; clinicId: string; patientId: string; primeiroNome: string; clinica: LinkPortal['clinic']; somenteLeitura: boolean }`.
  - `abrirSessao(token: string, cookie: string | undefined, agora: Date, deps: PortalDeps, segredo: string | undefined): Promise<{ kind: 'sessao'; sessao: SessaoPortal } | { kind: 'acesso'; primeiroNome: string; clinica: string; aviso: string | null } | { kind: 'indisponivel'; texto: string }>` — `indisponivel` se: sem segredo, token inválido/inexistente/revogado, portal desligado, módulo fora do plano. `acesso` (com `aviso` = `TEXTO_ESPERA`/`TEXTO_BLOQUEADO` quando for o caso) se não há cookie válido **para este link** (`s.l === link.id` e `s.v === link.session_version`). `somenteLeitura = clinicaBloqueada(...)`.
  - `entrar(token: string, dataDigitada: string, agora: Date, deps: PortalDeps, segredo: string): Promise<{ status: 200; cookie: string } | { status: 401|403|422|404; error: string }>`: formato ruim → 422 `TEXTO_DATA_FORMATO` (não conta tentativa); espera → 403 `TEXTO_ESPERA`; bloqueado → 403 `TEXTO_BLOQUEADO`; paciente sem `birthdate` → 403 `TEXTO_INDISPONIVEL`; errada → `registrarErro` + evento `acesso_erro` (e `travado` se virou espera/bloqueado) → 401 `TEXTO_DATA_ERRADA` ou o texto da trava; certa → `registrarAcerto` + evento `acesso_ok` + cookie assinado `{ l, v, e: agora+30d }`.
  - Rota `POST /p/[token]/api/entrar` body `{ data: string }` → grava cookie `portal_sessao` com `httpOnly, secure (produção), sameSite 'lax', path: '/p/<token>', maxAge 30 dias`. `POST /p/[token]/api/sair` apaga o cookie.
  - `portalUrl(token: string): string` (base `PUBLIC_APP_URL || APP_URL`, `/p/<token>`); `garantirLinkPortal(admin, clinicId, patientId): Promise<{ id: string; token: string; url: string }>` (RPC `portal_garantir_link` com `newToken()`).

- [ ] **Step 1: Testes que falham** (`contexto.test.ts`, `entrar.test.ts`, com `PortalDeps` falso em memória):
  - `abrirSessao` sem segredo → `indisponivel`; token `'abc'` → `indisponivel`; portal `enabled:false` → `indisponivel` com `TEXTO_INDISPONIVEL`; `modulo_liberado:false` → `indisponivel`.
  - cookie válido do link → `sessao` com `clinicId`/`patientId` do link; **cookie de um link não vale em outro** (cookie assinado com `l` = link da mãe, abrindo o token do filho → `acesso`); `session_version` antiga → `acesso`; clínica `suspensa` → `sessao` com `somenteLeitura: true`.
  - `entrar` com `'31/02/1990'` → 422 e `registrarErro` **não** chamado; data errada → 401 e `registrarErro` chamado uma vez + evento `acesso_erro`; quando `registrarErro` devolve `'bloqueado'` → 403 `TEXTO_BLOQUEADO` + evento `travado`; data certa → 200, `registrarAcerto` chamado, `lerSessao(cookie)` devolve `l` = id do link e `v` = `session_version`.
  - `rotaSemLogin('/p/abc')` → `true`; `rotaSemLogin('/pacientes')` → `false`.
- [ ] **Step 2:** `npx vitest run tests/portal tests/auth` → FAIL.
- [ ] **Step 3:** Implementar `repo.ts` (parte de link/eventos), `contexto.ts`, `links.ts`, as rotas e `rotaSemLogin`.
- [ ] **Step 4:** Implementar `TelaAcesso` (mockup v2: marca Dental grande, "Olá, <primeiro nome> 👋", "A <clínica> pede que você confirme sua data de nascimento.", campo com máscara dd/mm/aaaa e `inputMode="numeric"`, botão Entrar, "Este celular fica lembrado por 30 dias.", mensagens de erro da rota) e `MarcaDental` (SVG de `LogoDente` + "Dental", tamanhos `grande`/`pequena`). `page.tsx`: `dynamic = 'force-dynamic'`, `metadata.robots` noindex, lê o cookie com `await cookies()`, chama `abrirSessao`; `indisponivel` → cartão com o texto; `acesso` → `TelaAcesso`; `sessao` → (por enquanto) "Olá, <nome>" — o Início vem na Task 4.
- [ ] **Step 5:** `npx vitest run tests/portal tests/auth` → PASS; `npx tsc --noEmit` sem erros.
- [ ] **Step 6: Commit** — `feat(portal): link do paciente, sessão por cookie e tela de acesso`.

---

### Task 4: Telas de leitura — Início, Consultas, Tratamento, Pagar

**Files:**
- Create: `src/lib/portal/visao.ts`
- Modify: `src/lib/portal/repo.ts` (leituras)
- Create: `src/app/p/[token]/layout.tsx` (topo + abas, só quando há sessão), `src/app/p/[token]/consultas/page.tsx`, `tratamento/page.tsx`, `pagar/page.tsx`, `docs/page.tsx`, `src/app/p/[token]/manifest.webmanifest/route.ts`, `src/app/p/[token]/api/pagamento/[id]/route.ts`
- Create: `src/components/portal/{TopoPortal,AbasPortal,CartaoProximaConsulta,CartaoParcela,AtalhosInicio,ListaConsultas,ListaTratamento,ListaPagamentos}.tsx`
- Test: `tests/portal/visao.test.ts`, `tests/portal/isolamento.test.ts`

**Interfaces:**
- Consumes: Task 3 (`abrirSessao`, `SessaoPortal`, `PortalDeps`); `statusExibido` (`src/lib/payments/statusExibido.ts`); `nomeExibicao` (`src/lib/agenda/nome.ts`) para nomes de dentista.
- Produces (leituras em `PortalDeps`, **todas** com `clinicId` e `patientId` obrigatórios e filtrados nos dois):
  - `consultas(clinicId, patientId, desde: Date): Promise<ConsultaPortal[]>` — `ConsultaPortal = { id, start_time, end_time, status, procedure: string | null, professional_id, professional_name, source: string | null }`, últimos 12 meses + futuras, sem `notes`.
  - `tratamentos(clinicId, patientId): Promise<{ id: string; procedure: string; status: 'planned'|'in_progress'|'completed'|'cancelled'; executado_em: string | null }[]>` (sem `value`; usar a coluna de execução existente — conferir nome em `trocaSituacao.ts`).
  - `parcelas(clinicId, patientId): Promise<{ id, amount, due_date, status, installment_number, installment_count, description, invoice_url }[]>`.
  - `orcamentoPendente(clinicId, patientId): Promise<{ token: string } | null>` (link ativo de `budget_links` de orçamento `sent` do paciente).
- Produces (`visao.ts`, puro):
  - `montarInicio(args: { consultas: ConsultaPortal[]; parcelas: ParcelaPortal[]; tratamentos: TratamentoPortal[]; orcamento: { token: string } | null; agora: Date; config: PortalConfig; tz: string }): InicioView` com `proxima: ConsultaPortal | null` (primeira futura `scheduled`/`confirmed`), `parcelaDestaque` (atrasada mais antiga; senão a pendente de vencimento mais próximo; senão null), `tratamento: { feitos: number; total: number }` (sem cancelados), `emAberto: number`, `podeMarcar: boolean` (= `booking_enabled && tipos_liberados.length > 0`), `orcamentoToken`.
  - `separarTratamento(t): { falta: TratamentoPortal[]; feito: TratamentoPortal[] }` (cancelados fora; `feito` ordenado por `executado_em` desc).
  - `listarParcelas(p, hoje: string): { id; valor; vencimento; rotulo: string /* "Parcela 3/6" ou descrição */; situacao: 'pendente'|'atrasada'|'paga'; pagavel: boolean /* pendente/atrasada com invoice_url */ }[]` — canceladas/estornadas fora; abertas primeiro (vencimento asc), depois pagas (desc).
- Rota `GET /p/[token]/api/pagamento/[id]` (com sessão): confere que a parcela é do paciente, registra evento `abriu_pagamento` e redireciona (302) para `invoice_url`; senão 404. Os botões "Pagar" apontam para ela.
- `manifest.webmanifest`: `name: '<Clínica> · Dental'`, `short_name: 'Dental'`, `start_url: '/p/<token>'`, `scope: '/p/<token>'`, `display: 'standalone'`, `theme_color` petróleo, ícones a partir do SVG da marca (`/p/icone.svg` estático em `public/` ou rota). Só responde com token válido; sem dados do paciente. O `layout.tsx` declara o manifest em `metadata.manifest` (ou `<link rel="manifest">`).

- [ ] **Step 1: Testes que falham** (`visao.test.ts`): `proxima` ignora canceladas e passadas; com uma atrasada (`status:'pending'`, vencida) e uma pendente futura, `parcelaDestaque` é a atrasada; `separarTratamento` deixa cancelados fora e `in_progress` em `falta`; `listarParcelas` marca `pagavel:false` sem `invoice_url` e para `paid`; `podeMarcar` false quando `tipos_liberados` vazio mesmo com `booking_enabled:true`.
- [ ] **Step 2: Teste de isolamento que falha** (`isolamento.test.ts`, com `fakeSupabase` de `tests/fakeSupabase.ts` semeado com dois pacientes A e B na clínica 1 e um paciente C na clínica 2): `createPortalDeps(fake).consultas('c1','A',…)`/`tratamentos`/`parcelas`/`orcamentoPendente` não devolvem nenhuma linha de B nem de C; a rota de pagamento com sessão de A e id de parcela de B → 404.
- [ ] **Step 3:** `npx vitest run tests/portal` → FAIL.
- [ ] **Step 4:** Implementar `visao.ts` e leituras do `repo.ts` → testes PASS.
- [ ] **Step 5:** Implementar layout e telas conforme mockup v2: topo petróleo com `MarcaDental` pequena + "Portal do paciente · Dental", nome da clínica, "Olá, <primeiro nome>"; abas inferiores fixas **Início · Consultas · Tratamento · Pagar · Docs e cuidados** (aba ativa pelo caminho); rodapé "Portal do paciente Dental". Início com os cartões e atalhos do `InicioView` (atalho "Marcar consulta" só com `podeMarcar`; cartão "Você tem um orçamento para aprovar" → `/orcamento/<token>`). Docs e cuidados: estado vazio "Aqui vão aparecer seus documentos e cuidados após os procedimentos." Pagar sem `invoice_url`: botão "Falar com a clínica" (`https://wa.me/<whatsapp da clínica só dígitos>`; sem número, só o texto "Fale com a clínica para pagar"). Toda página chama `abrirSessao`; sem sessão → redireciona para `/p/<token>`.
- [ ] **Step 6:** `npx tsc --noEmit` e `npm run lint` limpos; conferir no navegador com `npm run dev` (dados de homologação/demonstração) que as quatro abas abrem num celular de 375 px sem rolagem horizontal.
- [ ] **Step 7: Commit** — `feat(portal): início, consultas, tratamento e pagamentos`.

---

### Task 5: Agenda pelo portal — confirmar, desmarcar, remarcar, marcar

**Files:**
- Create: `src/lib/portal/agenda.ts`
- Modify: `src/lib/portal/repo.ts`, `src/lib/agente/agendamento/executar.ts` (`GravarArgs.source?`), `src/lib/agente/agendamento/repo.ts` (`gravar` passa `p_source`)
- Create: `src/app/p/[token]/api/agenda/{horarios,marcar,remarcar,desmarcar,confirmar}/route.ts`, `src/app/p/[token]/marcar/page.tsx`, `src/app/p/[token]/remarcar/[id]/page.tsx`, `src/components/portal/{EscolherHorario,AcoesConsulta}.tsx`
- Test: `tests/portal/agenda.test.ts`, `tests/agente/agendamento/*` (os existentes continuam passando)

**Interfaces:**
- Consumes: `calcularHorarios`, `ProfissionalAgenda`, `Ocupado`, `Candidato` (`horarios.ts`); `normalizeTipos`, `normalizeRegras`, `TipoConsulta` (`agendamento/config.ts`); `normalizeAgentConfig` (`agente/config.ts`) para `hours`; `createAgendaDeps(admin).carregar/gravar/desmarcar`; Task 3 `SessaoPortal`, `registrarEvento`.
- Produces (`agenda.ts`):
  - `HORAS_LIVRES: AgentConfig['hours']` = todos os dias `['00:00','23:59']` — usado quando a clínica não preencheu `agent_config.hours` (só na **remarcação**).
  - `podeAlterar(c: ConsultaPortal, agora: Date, horasMinimas: number): boolean` — `scheduled`/`confirmed` e `start_time - agora >= horasMinimas h`.
  - `horariosRemarcar(args: { consulta: ConsultaPortal; profissional: ProfissionalAgenda | undefined; ocupados: Ocupado[]; clinicHours: AgentConfig['hours'] | null; regras: RegrasAgendamento; agora: Date; tz: string; dia: string /* YYYY-MM-DD */ }): Candidato[] | 'sem_expediente'` — duração = `end - start` da consulta; só o dentista dela, **ignorando `whatsappBooking`**; `clinicHours` vazio/null → `HORAS_LIVRES`; ocupados excluem a própria consulta; filtra candidatos do `dia` pedido.
  - `horariosMarcar(args: { tipo: TipoConsulta; profissionais: (ProfissionalAgenda & { whatsappBooking: boolean })[]; profissionalId: string | null; ocupados; clinicHours: AgentConfig['hours'] | null; regras; agora; tz; dia }): Candidato[] | 'sem_horario_clinica'` — só `whatsappBooking`, filtrado por `tipo.profissionais`, opcionalmente por `profissionalId`; sem `clinicHours` → `'sem_horario_clinica'`.
  - `diasDisponiveis(regras, agora, tz): string[]` — de hoje até `dias_a_frente`.
  - Erros de rota (texto exato): `ERRO_MUDOU = 'Esta consulta mudou. Atualize a página.'` (409), `ERRO_PRAZO = 'Faltam menos de {h} horas. Fale com a clínica.'` (409), `ERRO_OCUPADO = 'Esse horário acabou de ser ocupado. Escolha outro.'` (409), `ERRO_LIMITE = 'Você já tem uma consulta marcada pelo portal. Para marcar outra, fale com a clínica.'` (409), `ERRO_TIPO = 'Este tipo de consulta não pode ser marcado pelo portal.'` (422), `ERRO_BLOQUEADA = 'A clínica está com o sistema bloqueado. Fale com a clínica.'` (403).
  - `executarAcao(acao: AcaoPortal, sessao: SessaoPortal, agora: Date, deps: PortalAgendaDeps): Promise<{ status: number; body: Record<string, unknown> }>` com `AcaoPortal = { tipo: 'confirmar'|'desmarcar'; consultaId: string } | { tipo: 'remarcar'; consultaId: string; inicio: string } | { tipo: 'marcar'; tipoId: string; profissionalId: string; inicio: string }`. Ordem das checagens: `somenteLeitura` → 403; consulta do paciente (`clinicId`+`patientId`) e status alterável, senão 409 `ERRO_MUDOU`; prazo (`podeAlterar`) para remarcar/desmarcar; `marcar`: portal `booking_enabled`, `tipoId ∈ tipos_liberados`, limite = nenhuma futura `scheduled`/`confirmed` com `source='portal'`; **recalcula** os candidatos no servidor e exige que `(profissionalId, inicio)` esteja entre eles (nunca confiar no horário do navegador); grava via `gravar({ …, source: 'portal' })` (marcar) / `gravar({ …, replaceId })` (remarcar, procedure e dentista da original); `confirmar`: `scheduled → confirmed` com `.eq('status','scheduled')` (0 linhas → 409); `desmarcar` com `createAgendaDeps.desmarcar` (false → 409). Cada sucesso registra o evento correspondente com `appointment_id`.
- `GravarArgs` ganha `source?: 'whatsapp' | 'portal'` (padrão `'whatsapp'`), enviado como `p_source`.

- [ ] **Step 1: Testes que falham** (`agenda.test.ts`, deps falsos):
  - `horariosRemarcar` usa a duração da consulta (consulta de 60 min → candidatos de 60 min) e só o dentista dela, mesmo com `whatsappBooking:false`; `clinicHours` null → ainda acha horários; dentista sem `working_hours` → `'sem_expediente'`.
  - `horariosMarcar` sem `clinicHours` → `'sem_horario_clinica'`; dentista sem `whatsappBooking` nunca aparece.
  - `podeAlterar` com 23 h de antecedência e mínimo 24 → false; 25 h → true; `waiting` → false.
  - `executarAcao`: sessão `somenteLeitura` → 403 `ERRO_BLOQUEADA` sem chamar `gravar`; consulta de **outro paciente** → 409 `ERRO_MUDOU`; consulta já `cancelled` → 409 `ERRO_MUDOU`; desmarcar com 2 h → 409 com o prazo; marcar tipo fora de `tipos_liberados` → 422; marcar com uma futura `source='portal'` existente → 409 `ERRO_LIMITE`; marcar com `inicio` que não está nos candidatos → 409 `ERRO_OCUPADO`; `gravar` devolvendo `HORARIO_OCUPADO` → 409 `ERRO_OCUPADO`; marcar ok → `gravar` chamado com `source:'portal'` e evento `marcou`; remarcar ok → `gravar` com `replaceId`, mesmo `professionalId` e `procedure` da original e evento `remarcou`; confirmar com 0 linhas atualizadas → 409.
- [ ] **Step 2:** `npx vitest run tests/portal/agenda.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `agenda.ts`, deps no `repo.ts`, `source` em `GravarArgs`/`gravar`. → PASS; `npx vitest run tests/agente` continua PASS.
- [ ] **Step 4:** Rotas: `GET …/api/agenda/horarios?modo=marcar&tipo=<id>&profissional=<id|qualquer>&dia=YYYY-MM-DD` ou `?modo=remarcar&consulta=<id>&dia=…` → `{ dias: string[]; horarios: { profissionalId, profissional, inicio, fim }[]; aviso?: string }` (`'sem_expediente'` → `aviso: 'Para remarcar, fale com a clínica.'`); `POST` das quatro ações com body JSON → `executarAcao`. Todas exigem sessão (`abrirSessao`) e respondem com `publicJson`.
- [ ] **Step 5:** Telas: `AcoesConsulta` (Confirmar só em `scheduled`; Remarcar/Desmarcar só com `podeAlterar`, senão "Falar com a clínica"; Desmarcar pede confirmação "Desmarcar a consulta de <dia> às <hora>?"). `/marcar` e `/remarcar/[id]` conforme tela 4 do mockup: tipo (só marcar) → dentista ("Qualquer dentista" + lista; só marcar) → faixa de dias → horários do dia → botão gengiva "Confirmar <dia abreviado> <data> às <hora>". Sucesso volta ao Início com aviso "Consulta marcada/remarcada" ou "Consulta desmarcada".
- [ ] **Step 6:** `npx tsc --noEmit`, `npm run lint` limpos.
- [ ] **Step 7: Commit** — `feat(portal): confirmar, remarcar, desmarcar e marcar consulta`.

---

### Task 6: Configuração do portal pela clínica

**Files:**
- Create: `src/app/api/portal/config/route.ts`, `src/app/(dashboard)/configuracoes/portal/page.tsx`
- Modify: `src/app/(dashboard)/configuracoes/page.tsx` (cartão novo), `src/lib/acesso/tela.ts` se `rotaPermitida` precisar conhecer a rota, tela de profissionais onde aparece o rótulo de `whatsapp_booking` (`grep -rn "whatsapp_booking" src/app src/components`)
- Test: `tests/portal/configRota.test.ts`

**Interfaces:**
- Consumes: `withClinic(rotulo, { modulo: 'configuracoes', nivel }, fn)` de `src/lib/ia/rotas.ts`; `validatePortalConfig`; `normalizeAgentConfig`.
- Produces: `GET /api/portal/config` (nível `read`) → `{ config: PortalConfig; tipos: { id; nome; duracao_min }[] /* ativos de agent_config.tipos */; horarioClinicaPreenchido: boolean; profissionais: { id; name; aceitaOnline: boolean; temExpediente: boolean }[]; moduloLiberado: boolean; segredoConfigurado: boolean }`. `PUT /api/portal/config` (nível `write`) body `PortalConfig` → valida com ids dos tipos ativos e grava `clinics.portal_config` com o cliente admin; 422 com o erro da validação.

- [ ] **Step 1: Teste que falha** (`configRota.test.ts`, chamando um handler puro `salvarPortalConfig(atualAgent: unknown, body: unknown): { status; body }` exportado de `src/lib/portal/config.ts`): tipo inexistente → 422; ok → 200 com `tipos_liberados` sem duplicados.
- [ ] **Step 2:** FAIL → implementar → PASS.
- [ ] **Step 3:** Página "Portal do paciente" (cartão no grid com ícone `Smartphone`, descrição "Link para o paciente ver e remarcar consultas, tratamento e pagamentos."): chave "Portal ligado"; chave "Paciente pode marcar consulta nova" + lista de tipos (checkbox) — desabilitada com aviso "Preencha o horário da clínica em Configurações → Agente" quando `!horarioClinicaPreenchido`; campo "Remarcar/desmarcar até __ horas antes"; lista de dentistas com "aceita marcação online" e alerta "sem expediente cadastrado — o paciente não consegue remarcar com este dentista"; aviso se `!moduloLiberado` ("Seu plano não inclui o portal") ou `!segredoConfigurado` ("Portal indisponível no servidor; fale com o suporte"). Leitura sem `write` deixa tudo desabilitado.
- [ ] **Step 4:** Rótulo de `whatsapp_booking` na tela de profissionais/agente vira "Aceita marcação online (WhatsApp e portal)".
- [ ] **Step 5:** `npx tsc --noEmit`, `npm run lint`, `npx vitest run tests/portal` limpos.
- [ ] **Step 6: Commit** — `feat(portal): configuração do portal na clínica`.

---

### Task 7: Variável {portal} nas mensagens

**Files:**
- Modify: `src/lib/messaging/types.ts` (`TemplateContext.portal?: string`), `src/lib/messaging/templates.ts`, `src/lib/messaging/schedule.ts` (`PlanInput.portalLinks`), `src/lib/messaging/cycleData.ts` / `cycle.ts` (preencher links), tela de Mensagens (`src/app/(dashboard)/configuracoes/mensagens/page.tsx` e/ou `src/components/mensagens/*`: lista de variáveis + botão "Incluir link do portal")
- Test: `tests/messaging/templates.test.ts`, `tests/messaging/schedule.test.ts` (existentes; acrescentar)

**Interfaces:**
- Consumes: Task 3 `garantirLinkPortal`, `portalUrl`; `normalizePortalConfig`.
- Produces:
  - `'portal'` em `TEMPLATE_VARIABLES`; `buildContext({ …, portal?: string })` coloca `ctx.portal`.
  - `renderTemplate`: **linha** cujo texto contém `{portal}` e o valor é vazio/ausente é removida inteira (inclusive o `\n`); demais variáveis inalteradas.
  - `DEFAULT_TEMPLATES.confirmation` e `.reminder` ganham ao fim `\n\nVeja, confirme ou remarque: {portal}`.
  - `PlanInput.portalLinks: Map<string /* patient_id */, string /* url */>`; `build()` passa `portal: input.portalLinks.get(patient.id)`.
  - Em `cycle.ts`: só se `portal_config.enabled` e `modulo_no_plano` e algum `setting.template` contém `{portal}`, chamar `garantirLinkPortal` para os pacientes **com `birthdate`** que aparecem em `upcoming`/`payments` (sequencial, no máximo 200 por ciclo); senão mapa vazio.

- [ ] **Step 1: Testes que falham:** `renderTemplate('Olá\n\nVeja: {portal}', ctx sem portal)` === `'Olá'`; com portal `'https://x/p/T'` → `'Olá\n\nVeja: https://x/p/T'`; `findUnknownVariables('{portal}')` → `[]`; `planMessages` com `portalLinks` preenchido para o paciente coloca o link no `body` do lembrete e, para paciente fora do mapa, o corpo não tem a linha.
- [ ] **Step 2:** FAIL → implementar → PASS; `npx vitest run tests/messaging` todo verde.
- [ ] **Step 3:** Tela de Mensagens: `{portal}` na lista de variáveis com a legenda "link do portal do paciente"; com o portal ligado e o modelo de lembrete (`reminder`) sem `{portal}`, faixa "Inclua o link do portal no lembrete" com botão que acrescenta a linha padrão ao texto (o usuário ainda salva). Modelos já salvos não são alterados sozinhos.
- [ ] **Step 4: Commit** — `feat(portal): variável {portal} nas mensagens`.

---

### Task 8: Portal no prontuário e marca "Portal" na agenda

**Files:**
- Create: `src/app/api/portal/pacientes/[id]/route.ts`, `src/components/paciente/PortalDoPaciente.tsx`
- Modify: `src/app/(dashboard)/pacientes/[id]/page.tsx` (renderizar o componente no cabeçalho/menu do paciente), `src/components/agenda/CalendarioAgenda.tsx:253`, `src/components/agenda/PopoverConsulta.tsx:236`
- Test: `tests/portal/pacienteRota.test.ts`

**Interfaces:**
- Consumes: `withClinic(…, { modulo: 'pacientes', nivel })`; `garantirLinkPortal`, `portalUrl`; `sendManual` + `createManualDeps` (`src/lib/messaging/manual.ts`, `manualDeps.ts`).
- Produces: handler puro `acaoPortalPaciente(acao: 'enviar'|'copiar'|'novo'|'destravar', ctx: { clinicId: string; patientId: string; portalLigado: boolean; birthdate: string | null }, deps: { garantir(): Promise<{ token: string; url: string }>; revogarECriar(): Promise<{ url: string }>; destravar(): Promise<void>; enviar(body: string): Promise<{ status: number; body: unknown }> }): Promise<{ status: number; body: Record<string, unknown> }>`.
  - `GET /api/portal/pacientes/[id]` (nível `read`) → `{ portalLigado; temDataNascimento; link: string | null; travado: boolean; ultimoAcesso: string | null }` (não cria link).
  - `POST` (nível `write`) `{ acao }`: `enviar` → sem data de nascimento 422 `'Cadastre a data de nascimento do paciente para enviar o link.'`; portal desligado 422 `'Ligue o portal em Configurações → Portal do paciente.'`; senão garante o link e manda pelo `sendManual` o texto `'Olá, {paciente}! Este é o seu acesso ao portal da {clinica}, para ver e remarcar consultas, tratamento e pagamentos: {portal}'` renderizado; erro do `sendManual` repassado com o mesmo status (Review Focus 2). `novo` → revoga o ativo (`revoked_at`) e cria outro (cookies antigos param de valer porque o link muda). `destravar` → `blocked_at`, `locked_until` nulos, contadores zerados.
- Componente: só aparece com portal ligado; botões "Enviar link do portal", "Copiar link" (`POST {acao:'copiar'}` garante o link e devolve `url` sem enviar), "Destravar acesso" (só se `travado`), "Gerar novo link" (confirmação "O link antigo para de funcionar. Continuar?"); linha "Último acesso ao portal: dd/mm/aaaa hh:mm" ou "Ainda não acessou". Sem `write` em Pacientes: só a linha de último acesso.
- Agenda: onde hoje há o selo para `apt.source === 'whatsapp'`, acrescentar o selo "Portal" para `apt.source === 'portal'` (mesmo estilo, texto "Portal").

- [ ] **Step 1: Testes que falham** (`pacienteRota.test.ts`): `enviar` sem data → 422 com o texto; portal desligado → 422; `enviar` ok → `deps.enviar` recebe corpo contendo a url; `deps.enviar` devolvendo 422 "Paciente sem WhatsApp válido" → a rota devolve 422 com esse texto; `copiar` não chama `enviar`; `destravar` chama `deps.destravar`.
- [ ] **Step 2:** FAIL → implementar → PASS.
- [ ] **Step 3:** Componente, página do paciente e selos da agenda. `npx tsc --noEmit`, `npm run lint` limpos.
- [ ] **Step 4: Commit** — `feat(portal): ações no prontuário e selo Portal na agenda`.

---

### Task 9: Verificação ponta a ponta e roteiro de homologação

**Files:**
- Create: `docs/superpowers/specs/2026-12-04-portal-paciente-roteiro-homologacao.md`

- [ ] **Step 1:** `npx vitest run` (tudo), `npm run test:rls`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — todos sem falha; anotar contagem de testes.
- [ ] **Step 2:** Roteiro no estilo de `2026-12-03-fluxo-atendimento-roteiro-homologacao.md`: (A) antes do merge: rodar `supabase/2026-12-04-portal-paciente.sql` na homologação, `PORTAL_SECRET` no Coolify (marcar "Is Literal" se tiver `$`), redeploy; (B) ligar o portal numa clínica de teste, liberar Avaliação, conferir dentista com expediente; (C) no celular: enviar link pelo prontuário, errar a data 5× (espera), acertar, ver as 5 abas, confirmar, remarcar, desmarcar, marcar, abrir "Pagar"; (D) abrir o link de outro paciente no mesmo celular e ver que pede a data de novo; (E) "Gerar novo link" e ver o antigo cair; (F) suspender a clínica de teste e ver só leitura; (G) produção: o mesmo SQL e a variável antes do merge `develop → main`.
- [ ] **Step 3: Commit** — `docs: roteiro de homologação do portal do paciente`.
