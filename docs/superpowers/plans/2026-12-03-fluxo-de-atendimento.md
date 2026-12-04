# Fluxo de atendimento Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Caminho guiado da consulta (Chegou → Iniciar atendimento → Finalizar → Saída), com horários gravados, sala de espera com contador, tela de saída (feito hoje, pagamento, retorno, dados faltando), marca pago/a receber na agenda e fechamento automático opcional do dia.

**Architecture:** Quatro colunas de horário em `appointments` + gatilho que carimba chegada/início; "Na saída" é derivada (`completed` + `finished_at` + sem `checked_out_at`). Regras puras em `src/lib/agenda/fluxo.ts` e `src/lib/atendimento/saidaRegras.ts`; a orquestração (finalizar → evolução → saída) mora na página da agenda, e o prontuário manda para lá com `?finalizar=<id>`. Pagamentos ganham `appointment_id` na criação (cobrança e lançamento manual) e no recebimento (só se vazio).

**Tech Stack:** Next.js (versão do projeto — ler `node_modules/next/dist/docs/` antes de codar), React, Supabase (Postgres + RLS + pg_cron), FullCalendar, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-fluxo-de-atendimento-design.md`

## Global Constraints

- SQL novo em `supabase/2026-12-03-fluxo-atendimento.sql`, idempotente ("Pode rodar mais de uma vez"), refletido em `supabase/schema.sql`; rodado na homologação antes do merge.
- Cargos já estão na produção: policies podem usar `clinicas_leitura`/`clinicas_escrita`; sem caminho "sem cargos"; entrega develop → main normal.
- Permissões: Chegou/Iniciar/Finalizar/Concluir saída = escrita em `agenda`; evolução = escrita em `prontuario`; bloco Pagamento e marca na agenda = `financeiro` (leitura para ver, escrita para agir); opção de fechamento = escrita em `configuracoes`.
- Datas "de hoje" sempre no fuso da clínica (`todayYmd(d, tz)` de `src/lib/messaging/time.ts`; tz vem de `clinics.messaging_config.timezone`, padrão `America/Sao_Paulo`).
- Nunca passar arrays/objetos inline como opção do FullCalendar.
- Cores pelos tokens do layout (petróleo/gengiva/tinta/porcelana); nada de hex novo solto.
- Nenhum passo é obrigatório; "Concluir saída" sempre habilitado; nunca obrigar pagamento.
- Textos da interface em português, como no resto do app.
- Vitest no Windows: rodar a partir de `C:/Workspace/odontologia` (C maiúsculo).
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Consulta iniciada sem "Chegou" (`arrived_at` nulo) ou marcada Aguardando antes da migração: a sala de espera mostra "—" em vez de minutos inválidos (teste na Task 2).
2. Duplo clique em "Iniciar"/"Finalizar": o segundo não muda horários já gravados (gatilho só carimba se nulo; `patchDaAcao('finalizar')` usado só quando `finished_at` é nulo — teste na Task 2).
3. Consulta concluída antiga (sem `finished_at`) ou concluída à mão: nunca aparece em "Na saída" (teste na Task 2).
4. Saída reaberta depois de cobrar: nada vem marcado para cobrar de novo (teste na Task 4).
5. Receber parcela já ligada a outra consulta: a ligação antiga não é sobrescrita (teste na Task 3).

---

### Task 1: Banco — horários, gatilho, opção e fechamento do dia

**Files:**
- Create: `supabase/2026-12-03-fluxo-atendimento.sql`
- Modify: `supabase/schema.sql` (mesmo conteúdo, no fim, seção "Fluxo de atendimento")
- Modify: `supabase/agendamentos.sql` (novo `cron.schedule`)
- Modify: `src/types/index.ts` (interface `Appointment`)
- Test: `tests/supabase/fluxo-atendimento.test.ts`

**Interfaces:**
- Produces: colunas `appointments.arrived_at|started_at|finished_at|checked_out_at TIMESTAMPTZ NULL`; `clinics.auto_close_since TIMESTAMPTZ NULL` (nulo = opção desligada); função `public.fechar_dia_atendimentos() RETURNS void`; campos opcionais `arrived_at?, started_at?, finished_at?, checked_out_at?: string | null` em `Appointment`.

- [ ] **Step 1: Write the failing test** — padrão de `tests/supabase/cancelado-por.test.ts` (`describe.each(['2026-12-03-fluxo-atendimento.sql', 'schema.sql'])`):
  - `cria as quatro colunas de horário`: contém `ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ`, idem `started_at`, `finished_at`, `checked_out_at`.
  - `cria a opção de fechar o dia`: contém `ADD COLUMN IF NOT EXISTS auto_close_since TIMESTAMPTZ`.
  - `carimba chegada e início só se vazios`: contém `NEW.status = 'waiting' AND NEW.arrived_at IS NULL` e `NEW.status = 'in_progress' AND NEW.started_at IS NULL`; `DROP TRIGGER IF EXISTS appointments_stamp_times ON appointments;` antes de `CREATE TRIGGER appointments_stamp_times`; o gatilho é `BEFORE INSERT OR UPDATE`.
  - `o gatilho não mexe em finished_at`: o corpo de `appointments_stamp_times()` não contém `finished_at`.
  - `fechamento só para clínicas com a opção e desde quando ligou`: contém `auto_close_since IS NOT NULL`, `start_time >= c.auto_close_since`, `status IN ('scheduled','confirmed')` com `'no_show'`, e `status IN ('waiting','in_progress')` com `finished_at = COALESCE(finished_at, end_time)`.
  - Só para `agendamentos.sql` (bloco à parte): contém `cron.schedule('fechar-dia', '20 * * * *'` e `public.fechar_dia_atendimentos()`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `cd C:/Workspace/odontologia && npx vitest run tests/supabase/fluxo-atendimento.test.ts`
  Expected: FAIL (arquivo SQL não existe).

- [ ] **Step 3: Write the SQL** — cabeçalho no estilo de `2026-11-26-cancelado-por.sql` ("Rode depois de supabase/2026-12-03-excluir-paciente.sql"). Gatilho `appointments_stamp_times` com `now()`. Função de fechamento (`SECURITY DEFINER SET search_path = public`), para cada clínica com a opção:

```sql
v_tz := COALESCE(c.messaging_config->>'timezone', 'America/Sao_Paulo');
v_hoje := (now() AT TIME ZONE v_tz)::date;
UPDATE appointments SET status = 'no_show'
 WHERE clinic_id = c.id AND status IN ('scheduled','confirmed')
   AND start_time >= c.auto_close_since
   AND (start_time AT TIME ZONE v_tz)::date < v_hoje;
UPDATE appointments SET status = 'completed', finished_at = COALESCE(finished_at, end_time)
 WHERE clinic_id = c.id AND status IN ('waiting','in_progress')
   AND start_time >= c.auto_close_since
   AND (start_time AT TIME ZONE v_tz)::date < v_hoje;
```
  `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`. Em `agendamentos.sql`: `PERFORM cron.schedule('fechar-dia', '20 * * * *', $sql$SELECT public.fechar_dia_atendimentos()$sql$);` (de hora em hora, pega a meia-noite de qualquer fuso). Copiar para `schema.sql`. Acrescentar os campos em `Appointment`.

- [ ] **Step 4: Run test to verify it passes** — mesmo comando; Expected: PASS. Rodar também `npx vitest run tests/supabase` (nada quebrado).

- [ ] **Step 5: Commit** — `git add supabase/ src/types/index.ts tests/supabase/fluxo-atendimento.test.ts && git commit -m "feat(agenda): horários do atendimento e fechamento automático do dia (SQL)"`

---

### Task 2: Regras do fluxo (puras)

**Files:**
- Create: `src/lib/agenda/fluxo.ts`
- Modify: `src/lib/agenda/aguardando.ts` (novas listas do painel)
- Test: `tests/agenda/fluxo.test.ts`, `tests/agenda/aguardando.test.ts` (criar se não existir)

**Interfaces:**
- Consumes: campos novos de `Appointment` (Task 1).
- Produces:
  - `type AcaoFluxo = 'confirmar' | 'chegou' | 'iniciar' | 'finalizar' | 'saida'`
  - `naSaida(apt: Pick<Appointment,'status'|'finished_at'|'checked_out_at'>): boolean`
  - `rotuloEtapa(apt: Pick<Appointment,'status'|'cancelled_by'|'finished_at'|'checked_out_at'>): string` — "Na saída" quando `naSaida`, senão `rotuloSituacao` de `situacao.ts`.
  - `acoesDaConsulta(apt): { principal: AcaoFluxo | null; outras: AcaoFluxo[] }`
  - `patchDaAcao(acao: AcaoFluxo, agora: Date): Partial<Pick<Appointment,'status'|'finished_at'|'checked_out_at'>>`
  - `patchDesfazer(acao: AcaoFluxo, antes: Appointment): Partial<Appointment>`
  - `minutosDesde(iso: string | null | undefined, agora: Date): number | null`
  - `corEspera(min: number | null): 'neutro' | 'atencao' | 'alerta'`
  - em `aguardando.ts`: `emAtendimentoHoje(apts, hoje, tz, professionalId?)`, `naSaidaHoje(apts, hoje, tz, professionalId?)` — mesma assinatura e ordenação de `aguardandoHoje`.

- [ ] **Step 1: Write the failing tests** (`tests/agenda/fluxo.test.ts`):
  - `acoesDaConsulta`: scheduled → `{principal:'confirmar', outras:['chegou','iniciar']}`; confirmed → `{principal:'chegou', outras:['iniciar']}`; waiting → `{principal:'iniciar', outras:[]}`; in_progress → `{principal:'finalizar', outras:[]}`; completed+finished_at+sem checked_out_at → `{principal:'saida', outras:[]}`; completed sem finished_at, completed com checked_out_at, no_show, cancelled → `{principal:null, outras:[]}`.
  - `naSaida`: `false` para completed com `finished_at: null` (concluída antiga/à mão) — Review Focus 3.
  - `rotuloEtapa`: "Na saída" vs "Concluído"; cancelled+patient → "Cancelado pelo paciente".
  - `patchDaAcao`: chegou → `{status:'waiting'}`; iniciar → `{status:'in_progress'}`; finalizar → `{status:'completed', finished_at: agora.toISOString()}`; saida → `{checked_out_at: agora.toISOString()}`; confirmar → `{status:'confirmed'}`.
  - `patchDesfazer`: chegou → `{status: antes.status, arrived_at: null}`; iniciar → `{status: antes.status, started_at: null}`; finalizar → `{status: antes.status, finished_at: null}`; saida → `{checked_out_at: null}`; desfazer iniciar de consulta que já tinha `started_at` antes (duplo clique) → não inclui `started_at: null` (Review Focus 2: só limpa se `antes.started_at` era nulo; idem para os outros carimbos).
  - `minutosDesde(null, agora)` → `null`; 20 min atrás → `20` (arredonda para baixo).
  - `corEspera`: `null`→'neutro', 15→'neutro', 16→'atencao', 30→'atencao', 31→'alerta'.
  - (`aguardando.test.ts`) `naSaidaHoje` só inclui as de hoje no fuso (consulta 23:30 em São Paulo do dia anterior em UTC conta como "hoje" corretamente) e exclui `finished_at` nulo; `emAtendimentoHoje` filtra `in_progress` de hoje.
  - Review Focus 1: consulta `waiting` com `arrived_at: null` → `minutosDesde` dá `null` (a tela mostra "—").

- [ ] **Step 2: Run** `cd C:/Workspace/odontologia && npx vitest run tests/agenda` — Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implement** as funções acima em `src/lib/agenda/fluxo.ts` e as duas listas em `aguardando.ts`.

- [ ] **Step 4: Run** o mesmo comando — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(agenda): regras do fluxo de atendimento"`

---

### Task 3: Pagamento ligado à consulta (API)

**Files:**
- Modify: `src/lib/payments/charges.ts` (`CreateChargeInput`, linhas criadas, deps), `src/lib/payments/repo.ts` (`insertCreatingRows`, novo dep), `src/app/api/payments/charges/route.ts`
- Modify: `src/lib/payments/actions.ts` (`markReceived`, `ActionDeps`), `src/lib/payments/repo.ts` (`createActionDeps`), `src/app/api/payments/[id]/receive/route.ts`
- Test: `tests/payments/charges.test.ts`, `tests/payments/actions.test.ts`

**Interfaces:**
- Produces:
  - `CreateChargeInput.appointmentId?: string | null`; linhas criadas recebem `appointment_id` (todas as parcelas do grupo).
  - `ChargeDeps.appointmentBelongsToPatient(clinicId: string, patientId: string, appointmentId: string): Promise<boolean>`
  - `markReceived(..., input: { ...; appointmentId?: string }, ...)`
  - `ActionDeps.linkAppointmentIfEmpty(clinicId: string, paymentId: string, appointmentId: string): Promise<void>` — `UPDATE payments SET appointment_id = $3 WHERE id = $2 AND clinic_id = $1 AND appointment_id IS NULL`, só se a consulta é do mesmo paciente do pagamento.
  - Corpo JSON aceito: `appointmentId` em `POST /api/payments/charges` e `POST /api/payments/[id]/receive`.

- [ ] **Step 1: Write the failing tests:**
  - charges: `grava appointment_id em todas as parcelas` (carnê 3x com `appointmentId:'apt-1'` → as 3 linhas com `appointmentId:'apt-1'`); `recusa consulta de outro paciente` (dep devolve false → status 404, `'Consulta não encontrada'`); sem `appointmentId` → linhas com `null` e o dep não é chamado.
  - actions: `markReceived com appointmentId chama linkAppointmentIfEmpty depois da baixa`; `não chama quando a baixa falha` (409); sem `appointmentId` não chama.
  - repo (Review Focus 5): no fake Supabase (`tests/fakeSupabase.ts`), `linkAppointmentIfEmpty` filtra por `appointment_id IS NULL` — pagamento já ligado a `apt-0` continua `apt-0`.

- [ ] **Step 2: Run** `cd C:/Workspace/odontologia && npx vitest run tests/payments` — Expected: FAIL.

- [ ] **Step 3: Implement.** Rotas: `appointmentId: str(j.appointmentId) || null` (charges) e `typeof j.appointmentId === 'string' ? j.appointmentId : undefined` (receive). Falha em `linkAppointmentIfEmpty` só é registrada no log (a baixa já valeu).

- [ ] **Step 4: Run** o mesmo comando — Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(pagamentos): ligar cobrança e recebimento à consulta"`

---

### Task 4: Regras da saída (puras)

**Files:**
- Create: `src/lib/atendimento/saidaRegras.ts`
- Test: `tests/atendimento/saidaRegras.test.ts`

**Interfaces:**
- Consumes: `Treatment`, `Payment`, `Patient` de `src/types`.
- Produces:
  - `type TratamentoHoje = Pick<Treatment,'id'|'procedure'|'value'|'insurance_plan_id'|'status'|'completed_at'>`
  - `procedimentosParaCobrar(hoje: TratamentoHoje[], temOrcamentoAprovado: boolean, jaCobrado: boolean): { id: string; procedure: string; valueCents: number; marcado: boolean }[]` — só `insurance_plan_id` nulo; `marcado = !temOrcamentoAprovado && !jaCobrado`.
  - `tratamentosConvenio(hoje: TratamentoHoje[]): TratamentoHoje[]`
  - `parcelasDaSaida(payments: Payment[], hojeYmd: string): Payment[]` — pending/overdue com `due_date <= hojeYmd`, por vencimento.
  - `totalJaCobradoCents(linked: Payment[]): number` — soma dos não cancelados/estornados ligados à consulta.
  - `dadosFaltando(p: Pick<Patient,'phone'|'whatsapp'|'cpf'>): ('telefone' | 'cpf')[]` — 'telefone' quando não há `phone` nem `whatsapp`.
  - `marcaPagamento(linked: Payment[], hojeYmd: string): 'pago' | 'a_receber' | null` — considera só `due_date <= hoje` ou já pagos; ignora cancelados/estornados.

- [ ] **Step 1: Write the failing tests:**
  - `procedimentosParaCobrar`: sem orçamento e sem cobrança → particulares marcados, convênio fora; com orçamento aprovado → desmarcados; `jaCobrado=true` → todos desmarcados (Review Focus 4); `value` 150.5 → `valueCents` 15050.
  - `parcelasDaSaida`: inclui atrasada e a de hoje, exclui a de amanhã e as pagas.
  - `marcaPagamento`: vazio → `null`; carnê com 1ª paga e 2ª vencendo mês que vem → `'pago'`; uma vencida pendente → `'a_receber'`; só canceladas → `null`.
  - `dadosFaltando`: sem telefone e sem CPF → `['telefone','cpf']`; com os dois → `[]`.

- [ ] **Step 2: Run** `cd C:/Workspace/odontologia && npx vitest run tests/atendimento` — Expected: FAIL.
- [ ] **Step 3: Implement** em `saidaRegras.ts` (centavos com o helper de `src/lib/payments/money.ts`).
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(atendimento): regras da tela de saída"`

---

### Task 5: Componentes de pagamento aceitam a consulta

**Files:**
- Modify: `src/components/pagamentos/ModalNovaCobranca.tsx`, `src/components/pagamentos/ListaPagamentos.tsx`

**Interfaces:**
- Consumes: Task 3 (corpo `appointmentId`).
- Produces:
  - `ModalNovaCobranca` props novas: `appointmentId?: string`, `initialAmountCents?: number`, `initialDescription?: string`. Lançamento manual insere `appointment_id`; Asaas manda `appointmentId` no corpo.
  - `ListaPagamentos` prop nova: `appointmentId?: string` — enviada no corpo de "Marcar como pago".

- [ ] **Step 1:** Implementar as props (iniciais só quando não há `budget`).
- [ ] **Step 2: Verify** `cd C:/Workspace/odontologia && npx tsc --noEmit && npx vitest run tests/payments` — Expected: sem erros, PASS.
- [ ] **Step 3: Commit** — `git commit -m "feat(pagamentos): cobrança e baixa a partir da consulta"`

---

### Task 6: Tela de saída

**Files:**
- Create: `src/lib/atendimento/saida.ts` (carregamento), `src/components/atendimento/ModalSaida.tsx` (e blocos no mesmo diretório, se o arquivo crescer)
- Test: `tests/atendimento/saida.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 4, 5.
- Produces:
  - `carregarSaida(supabase: SupabaseClient, apt: Appointment, hojeYmd: string, opts: { financeiro: boolean }): Promise<DadosSaida>` com `DadosSaida = { tratamentosHoje: TratamentoHoje[]; evolucao: string | null; parcelas: Payment[]; ligados: Payment[]; temOrcamentoAprovado: boolean; proxima: Appointment | null; paciente: Patient }` — tratamentos do paciente com `status='completed'` e `completed_at = hojeYmd`; evolução com `appointment_id = apt.id` (a mais recente); `temOrcamentoAprovado` = existe `budgets.status='approved'` do paciente; próxima = menor `start_time > now()` com status scheduled/confirmed; pagamentos só se `financeiro`.
  - `ModalSaida` props: `{ appointment: Appointment; clinicId: string; retornoSugerido?: { data: string; motivo: string; professionalId: string } | null; onClose(): void; onConcluida(): void; onAgendarRetorno(o: { patientId: string; professionalId: string; date?: Date; notes?: string }): void }`.

- [ ] **Step 1: Write the failing test** (`saida.test.ts`, com `tests/fakeSupabase.ts`): `financeiro:false` não consulta `payments`; tratamentos de outro dia ficam fora; `proxima` ignora canceladas e passadas.
- [ ] **Step 2: Run** `npx vitest run tests/atendimento/saida.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `carregarSaida`.** Run — Expected: PASS.
- [ ] **Step 4: Implement `ModalSaida`** com os quatro blocos do spec (seção 4):
  - a) Feito hoje + resumo da evolução + link "Marcar procedimento como feito" → `/pacientes/{id}?aba=tratamentos`.
  - b) Pagamento (só com `usePode('financeiro','read')`; ações com `'write'`): `ListaPagamentos` com `parcelasDaSaida` e `appointmentId`; lista de `procedimentosParaCobrar` com caixas + "Cobrar" (abre `ModalNovaCobranca` com soma e descrição "Procedimentos de dd/mm: …"; "Cobrar outro valor" abre vazio); quando `ligados` não vazio, aviso "Já cobrado nesta consulta: R$ X"; convênio com o selo de guia (reusar a regra de selo de `TabTratamentos.tsx`, extraindo-a para `src/lib/convenios/selo.ts` se for preciso) e link para a seção de guias.
  - c) Retorno: próxima consulta, ou "Agendar retorno" (chama `onAgendarRetorno` com `retornoSugerido` se houver) / "Sem retorno".
  - d) Dados faltando com link para editar o paciente.
  - Tique por bloco resolvido; "Concluir saída" grava `patchDaAcao('saida')` e chama `onConcluida`. Celular: tela cheia.
- [ ] **Step 5: Verify** `npx tsc --noEmit && npx vitest run tests/atendimento` — Expected: sem erros, PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(atendimento): tela de saída do paciente"`

---

### Task 7: Próximo passo no popup e orquestração na agenda

**Files:**
- Modify: `src/components/agenda/PopoverConsulta.tsx`, `src/app/(dashboard)/agenda/page.tsx`
- Create: `src/components/atendimento/AvisoDesfazer.tsx`

**Interfaces:**
- Consumes: Tasks 2, 6.
- Produces:
  - Novas props do popup: `onIniciar(apt: Appointment): void`, `onFinalizar(apt: Appointment): void`, `onSaida(apt: Appointment): void`. O popup grava chegou/confirmar ele mesmo (como hoje), usando `patchDaAcao`.
  - `AvisoDesfazer` props: `{ texto: string; onDesfazer(): void; onFim(): void }` — some em 6 s.
  - Página da agenda aceita `?finalizar=<appointmentId>` (vindo do prontuário) e abre o fluxo de finalizar dessa consulta.

- [ ] **Step 1: Popup.** Botões conforme `acoesDaConsulta` (só com escrita em agenda); pílula mostra `rotuloEtapa`; o seletor atual vira "Mudar situação" (menu secundário, mesmas opções); manter "Confirmar consulta".
- [ ] **Step 2: Página.**
  - Iniciar: grava `patchDaAcao('iniciar')`, mostra `AvisoDesfazer`, `router.push('/pacientes/{patient_id}')`.
  - Finalizar: grava `patchDaAcao('finalizar')` (se `finished_at` já existe, não grava de novo); se pode escrever no prontuário e não há evolução com `appointment_id` da consulta, pergunta "Registrar evolução agora?" → `ModalEvolucao` (o `onSaved(retorno)` guarda o retorno sugerido); depois, com `usePode('financeiro','read')`, abre `ModalSaida` (com `retornoSugerido`); senão só recarrega.
  - Saída: abre `ModalSaida`. `onAgendarRetorno` → `abrirNovaConsulta(...)`.
  - Desfazer usa `patchDesfazer(acao, consultaAntes)`.
- [ ] **Step 3: Verify** `npx tsc --noEmit && npx vitest run` — Expected: sem erros, PASS. Abrir `npm run dev` e percorrer Chegou → Iniciar → Finalizar → Saída numa consulta de hoje.
- [ ] **Step 4: Commit** — `git commit -m "feat(agenda): próximo passo da consulta e finalizar com saída"`

---

### Task 8: Painel do dia e marca de pagamento na agenda

**Files:**
- Modify: `src/app/(dashboard)/agenda/page.tsx` (`renderPainel`), `src/components/agenda/CalendarioAgenda.tsx`
- Create: `src/components/agenda/usePagamentosDasConsultas.ts`, `src/components/agenda/useAgora.ts`

**Interfaces:**
- Consumes: Tasks 2, 4.
- Produces:
  - `useAgora(intervaloMs = 60_000): Date` — relógio que atualiza a cada minuto.
  - `usePagamentosDasConsultas(ids: string[], ativo: boolean, hojeYmd: string): Map<string, 'pago' | 'a_receber'>` — busca `payments` com `appointment_id` nos ids (lotes de 200, como `LOTE_IDS`) e aplica `marcaPagamento`; vazio quando `ativo` é false. A dependência `ids` deve ser estável (string juntada), não um array novo por render.
  - `CalendarioAgenda` prop nova: `pagamentos?: Map<string, 'pago' | 'a_receber'>` → ícone no bloco.
- [ ] **Step 1: Painel**, nesta ordem: Sala de espera (chegada `formatHora(arrived_at)`, "há N min" com `corEspera`, "—" sem `arrived_at`, botão Iniciar), Em atendimento (há N min desde `started_at`, botão Finalizar), Na saída (`naSaidaHoje`, botão Fazer saída), Falta confirmar. Recarregar consultas ao voltar para a aba (`visibilitychange`).
- [ ] **Step 2: Marca** no bloco e no popup (só com `financeiro` leitura).
- [ ] **Step 3: Verify** `npx tsc --noEmit && npx vitest run` — PASS; conferir no `npm run dev` que o contador muda sem recarregar.
- [ ] **Step 4: Commit** — `git commit -m "feat(agenda): painel do dia com contador e marca de pagamento"`

---

### Task 9: Faixa "Em atendimento" no prontuário

**Files:**
- Modify: `src/app/(dashboard)/pacientes/[id]/page.tsx`
- Create: `src/components/paciente/FaixaEmAtendimento.tsx`

**Interfaces:**
- Produces: `FaixaEmAtendimento` props `{ patientId: string; clinicId: string }` — busca consulta `in_progress` do paciente hoje; mostra "Em atendimento desde HH:MM · Finalizar"; Finalizar → `router.push('/agenda?finalizar={id}')` (só com escrita em agenda).
- [ ] **Step 1: Implement** e colocar no topo da ficha.
- [ ] **Step 2: Verify** `npx tsc --noEmit`; no `npm run dev`, Iniciar na agenda → faixa aparece → Finalizar volta à agenda com o fluxo aberto.
- [ ] **Step 3: Commit** — `git commit -m "feat(prontuário): faixa da consulta em atendimento"`

---

### Task 10: Opção de fechar o dia, ajuda e verificação final

**Files:**
- Modify: `src/app/(dashboard)/configuracoes/clinica/page.tsx` (caixa de seleção)
- Modify: `src/content/ajuda/agenda.md`

**Interfaces:**
- Consumes: `clinics.auto_close_since` (Task 1).
- [ ] **Step 1: Opção** "Fechar o dia automaticamente" — ligar grava `auto_close_since = new Date().toISOString()`, desligar grava `null`. Texto de apoio exato: "Use só se a clínica marca a chegada dos pacientes; senão todas as consultas viram Faltou." Só para escrita em `configuracoes`.
- [ ] **Step 2: Ajuda**: seção "Fluxo do atendimento" em `agenda.md` (passos, sala de espera, saída, marca de pagamento, opção de fechar o dia).
- [ ] **Step 3: Verify** `cd C:/Workspace/odontologia && npx tsc --noEmit && npm run lint && npx vitest run && npm run test:rls` — Expected: tudo verde.
- [ ] **Step 4: Commit** — `git commit -m "feat(configurações): fechar o dia automaticamente + ajuda do fluxo"`
- [ ] **Step 5:** Escrever o roteiro de homologação em `docs/superpowers/specs/2026-12-03-fluxo-atendimento-roteiro-homologacao.md`: rodar `2026-12-03-fluxo-atendimento.sql` e de novo `agendamentos.sql` na homologação; passos manuais (Anne sozinha: Iniciar direto → Finalizar → saída com cobrança; Recepcionista + Dentista: Chegou → Iniciar → Finalizar → lista Na saída → saída; parcela de orçamento recebida; reabrir saída; opção de fechar o dia). Commit.
