# Comando de voz "Ok Dental" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dentista, de luvas, diz "Ok Dental" e opera por voz: abrir paciente, preencher anamnese, registrar evolução, agendar retorno, salvar, cancelar, parar de ouvir.

**Architecture:** Escuta contínua com o `SpeechRecognition` do Chrome (`src/lib/voz/escuta.ts`) alimenta uma máquina de estados pura (`src/lib/voz/maquina.ts`) que devolve efeitos; um componente global (`AssistenteVoz`, montado no layout do dashboard) executa os efeitos (chamar a IA, buscar paciente, navegar, falar com a tela aberta). As telas de anamnese e evolução se registram como "alvo" num store zustand (`src/store/vozStore.ts`) para receber ditado e ordens de organizar/salvar/cancelar. A IA da clínica só interpreta comandos (`POST /api/ia/comando`) e continua organizando respostas pelas rotas que já existem.

**Tech Stack:** Next.js 16 (App Router), React 19, zustand 5, zod 4, OpenAI SDK (`organize` de `src/lib/ia/openai.ts`), Supabase (Postgres + RPC), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-comando-de-voz-ok-dental-design.md`

## Global Constraints

- Ler o guia relevante em `node_modules/next/dist/docs/` antes de escrever rota ou página (AGENTS.md).
- Só Chrome com `SpeechRecognition`/`webkitSpeechRecognition`; `lang = 'pt-BR'`. Sem suporte → o recurso não aparece, sem mensagem de erro.
- O recurso só existe com: clínica ligada (`ai_connections.voice_commands = true`) **e** IA conectada **e** computador ativado (localStorage) **e** navegador compatível **e** permissão `prontuario` ≥ `read`.
- Clínica: **vem desligado**; só quem tem `configuracoes: write` liga/desliga.
- Aviso ao ligar (texto exato, pode ser ajustado só na redação, não no conteúdo): "Enquanto o Ok Dental estiver ativo, o Chrome escuta o consultório e o áudio passa pelo serviço de voz do Google. Ative apenas se a clínica concordar."
- Nada é salvo/marcado sem "salvar"/"confirma" falado (ou clique). Número só seleciona.
- Janela de resposta sem "Ok Dental" nos painéis de confirmação/lista: `CONFIRMACAO_MS = 15_000`. Espera do comando depois de "Ok Dental" sozinho: `COMANDO_MS = 8_000`.
- Texto ouvido enquanto ocioso é descartado no navegador; só o trecho após "Ok Dental" vai para a IA.
- `ai_usage` nunca guarda texto; novo `kind = 'comando'`.
- Chave do computador: `okdental:${clinicId}:${userId}` no localStorage; apagada no logout.
- Retorno: duração 30 min (igual ao padrão de `ModalNovaConsulta`), `status = 'scheduled'`, `procedure = null`, `notes = 'Retorno: <motivo>'` (ou `'Retorno'` sem motivo), `source = 'voz'`.
- Retorno: até 3 horários (`MAX_OFFERS`), no máximo `MAX_PER_DAY` por dia, janela de busca `[dataAlvo − 3 dias, dataAlvo + 14 dias]`, preferindo os mais próximos da data-alvo; exibidos em ordem cronológica.
- Fuso: `normalizeMessagingConfig(clinics.messaging_config).timezone` (padrão `America/Sao_Paulo`).
- Textos de UI em português do Brasil, tokens de cor do layout (petroleo, tinta, linha, porcelana).

## Review Focus

1. **Escuta cai e não volta** (Chrome encerra após silêncio, erro `network`, aba em segundo plano) → deve religar sozinha e o indicador mostrar "Pausado — clique para retomar" quando não conseguir; nunca mostrar "Ouvindo" sem estar ouvindo. Teste em Task 8 (`indicador reflete falha após reinícios`).
2. **"Ok Dental" transcrito de outro jeito** ("okay dental", "ok, dental", "OK Dental.") e **no meio da frase do ditado** → o trecho antes vai para o ditado, o depois vira comando. Teste em Task 4.
3. **Paciente dito com nome parcial ou sem acento** ("ana clara" → "Ana Clara Sousa"; "joao" → "João") e **nome não encontrado** → lista/confirmação ou "Não encontrei", nunca abre direto. Teste em Task 7 (`0 pacientes`, `1 paciente pede confirma`).
4. **Horário ocupado entre oferta e confirmação** → avisa "Esse horário acabou de ser ocupado" e oferece de novo. Teste em Task 6 (`HORARIO_OCUPADO`) e Task 7 (`marcar falhou por ocupado reoferece`).
5. **Resposta do paciente contendo "salvar"/"não" durante o ditado** ("não, não salvei o remédio") → vai para o ditado; só "Ok Dental, salvar" age. Teste em Task 7 (`ditado sem ativação não age`).

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/2026-12-03-comando-de-voz.sql` (+ espelho em `supabase/schema.sql`) | coluna `ai_connections.voice_commands`, `anamnesis_templates.is_default`, `ai_usage.kind` com `'comando'`, RPC `book_voice_appointment` |
| `src/lib/voz/texto.ts` | normalizar, detectar "Ok Dental", comandos locais (confirma/cancela/números/salvar/cancelar/parar/usar modelo) |
| `src/lib/voz/maquina.ts` | máquina de estados pura: `reduzir(estado, evento) → { estado, efeitos }` |
| `src/lib/voz/escuta.ts` | wrapper do `SpeechRecognition` contínuo com reinício e estado real |
| `src/lib/voz/preferencia.ts` | chave/leitura/gravação/limpeza do "ativado neste computador" |
| `src/lib/voz/retorno.ts` | cálculo dos horários de retorno (puro) |
| `src/lib/ia/comando/esquema.ts` | zod da saída da IA, prompt, conversão prazo → data-alvo |
| `src/lib/ia/anamnese/modelo.ts` | modelo padrão e busca de modelo pelo nome falado |
| `src/app/api/ia/comando/route.ts` | interpreta frase → ação |
| `src/app/api/ia/voz/route.ts` | liga/desliga da clínica |
| `src/app/api/voz/retorno/horarios/route.ts`, `src/app/api/voz/retorno/route.ts` | ofertas e marcação do retorno |
| `src/store/vozStore.ts` | estado do assistente, alvo registrado pela tela aberta, pendências |
| `src/components/voz/AssistenteVoz.tsx` | montagem condicional, executor de efeitos |
| `src/components/voz/PainelVoz.tsx` | indicador fixo + painel grande + pendências |

---

### Task 1: Banco — colunas, uso e RPC de marcação

**Files:**
- Create: `supabase/2026-12-03-comando-de-voz.sql`
- Modify: `supabase/schema.sql` (seções de `ai_connections`, `anamnesis_templates`, `ai_usage_kind_check` ~linha 2085, e após `book_whatsapp_appointment` ~linha 2174)
- Modify: `src/lib/ia/uso.ts` (`UsageRow.kind`, `summarizeUsage`)
- Modify: `src/types/index.ts` (`AnamnesisTemplate.is_default?: boolean`)
- Test: `tests/ia/uso.test.ts`

**Interfaces:**
- Produces: `ai_connections.voice_commands BOOLEAN NOT NULL DEFAULT FALSE`; `anamnesis_templates.is_default BOOLEAN NOT NULL DEFAULT FALSE`; `ai_usage.kind` aceita `'comando'`; `public.book_voice_appointment(p_clinic_id UUID, p_patient_id UUID, p_professional_id UUID, p_start TIMESTAMPTZ, p_end TIMESTAMPTZ, p_notes TEXT) RETURNS UUID` com erros `HORARIO_OCUPADO` / `CONSULTA_INVALIDA` (mesma lógica de lock e conflito de `book_whatsapp_appointment`, sem `p_replace_id`; insere `status 'scheduled'`, `procedure NULL`, `notes p_notes`, `source 'voz'`); `REVOKE ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role`.
- Produces: `UsageRow.kind` inclui `'comando'`; `summarizeUsage(...)` devolve também `comandos: number`.

- [ ] **Step 1: Teste falhando** em `tests/ia/uso.test.ts`:

```ts
it('conta comandos de voz e soma o custo de texto', () => {
  const r = summarizeUsage([
    { kind: 'comando', model: 'gpt-6-luna', audio_seconds: null, input_tokens: 1_000_000, output_tokens: 0, ok: true },
    { kind: 'comando', model: 'gpt-6-luna', audio_seconds: null, input_tokens: 0, output_tokens: 0, ok: false },
  ])
  expect(r.comandos).toBe(1)
  expect(r.estimatedUsd).toBeCloseTo(0.1)
})
```

- [ ] **Step 2:** `npx vitest run tests/ia/uso.test.ts` → FAIL (`comandos` undefined / erro de tipo).
- [ ] **Step 3:** Ajustar `uso.ts`; escrever a migração idempotente (cabeçalho "Como aplicar" no padrão de `2026-11-06-agente-agendamento.sql`) e espelhar em `schema.sql`. Ajustar `IaConfigPage` (`usoMes`) para exibir "Comandos de voz" junto dos outros contadores.
- [ ] **Step 4:** `npx vitest run tests/ia` → PASS; `npx tsc --noEmit` sem erros novos.
- [ ] **Step 5:** Commit `feat(voz): banco do comando de voz (flag, modelo padrão, uso, marcação)`.

---

### Task 2: Liga/desliga da clínica

**Files:**
- Modify: `src/lib/ia/conexao.ts` (`AiDeps.getStored` devolve `voice_commands`; `getAiView` devolve `vozComando: boolean`; nova `setVozComando`)
- Modify: `src/lib/ia/repo.ts` (select inclui `voice_commands`; novo `setVoice(clinicId, ativo)`)
- Create: `src/app/api/ia/voz/route.ts`
- Modify: `src/app/(dashboard)/configuracoes/ia/page.tsx` (seção "Comando de voz — Ok Dental")
- Test: `tests/ia/conexao.test.ts`, `tests/ia/rotaVoz.test.ts`

**Interfaces:**
- Produces: `getAiView(...)` → `{ conectado, last4, modelTier, usoMes, vozComando }` (`vozComando` false quando não conectado).
- Produces: `setVozComando(clinicId: string, ativo: unknown, deps: AiDeps): Promise<{ ok: true } | { ok: false; status: number; error: string }>` — 422 `'Valor inválido'` se não boolean; 409 `'Conecte a IA antes de ativar o comando de voz'` se ligar sem conexão; desligar sem conexão é ok (no-op).
- Produces: `PUT /api/ia/voz` body `{ ativo: boolean }`, exige `{ modulo: 'configuracoes', nivel: 'write' }`, responde `{ ok: true }`.

- [ ] **Step 1: Testes falhando.** `conexao.test.ts`: `setVozComando` com `'sim'` → 422; ligar sem `getStored` → 409; ligar com conexão chama `deps.setVoice('c1', true)`; `getAiView` reflete `vozComando`. `rotaVoz.test.ts` (padrão de `rotaConexao.test.ts`): Dentista → 403; Dono → 200.
- [ ] **Step 2:** `npx vitest run tests/ia/conexao.test.ts tests/ia/rotaVoz.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. Na página: interruptor só aparece com IA conectada; ao ligar, mostra o aviso (Global Constraints) num diálogo com "Ativar" / "Cancelar"; desligar é direto. Abaixo, uma linha: "Cada computador ativa o Ok Dental no menu do usuário. Funciona apenas no Chrome."
- [ ] **Step 4:** testes → PASS.
- [ ] **Step 5:** Commit `feat(voz): liga/desliga do Ok Dental na configuração de IA`.

---

### Task 3: Modelo padrão de anamnese

**Files:**
- Create: `src/lib/ia/anamnese/modelo.ts`
- Modify: `src/app/(dashboard)/configuracoes/anamnese/page.tsx` (selo "Padrão" e ação "Tornar padrão")
- Test: `tests/ia/modeloAnamnese.test.ts`

**Interfaces:**
- Produces: `modeloPadrao<T extends { id: string; name: string; is_default?: boolean }>(templates: T[]): T | null` — o primeiro `is_default` por nome; senão o primeiro por nome (`localeCompare 'pt-BR'`); vazio → null.
- Produces: `acharModelo<T extends { name: string }>(templates: T[], falado: string): T | null` — compara sem acento/maiúsculas; casa se o nome contém o falado ou o falado contém o nome; ignora a palavra "modelo"; mais de um casamento → o de nome mais curto.

- [ ] **Step 1: Testes falhando:**

```ts
const ts = [{ id: 'a', name: 'Infantil' }, { id: 'b', name: 'Adulto', is_default: true }, { id: 'c', name: 'Adulto completo' }]
expect(modeloPadrao(ts)?.id).toBe('b')
expect(modeloPadrao([{ id: 'x', name: 'Zeta' }, { id: 'y', name: 'Alfa' }])?.id).toBe('y')
expect(modeloPadrao([])).toBeNull()
expect(acharModelo(ts, 'modelo infantil')?.id).toBe('a')
expect(acharModelo(ts, 'ADULTO')?.id).toBe('b')
expect(acharModelo(ts, 'ortodontia')).toBeNull()
```

- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar. "Tornar padrão" na página: `update({ is_default: false }).eq('clinic_id', clinicId).eq('is_default', true)` e depois `update({ is_default: true }).eq('id', t.id)`; recarregar.
- [ ] **Step 4:** rodar → PASS.
- [ ] **Step 5:** Commit `feat(anamnese): modelo padrão da clínica`.

---

### Task 4: Texto falado — ativação e comandos locais

**Files:**
- Create: `src/lib/voz/texto.ts`
- Test: `tests/voz/texto.test.ts`

**Interfaces:**
- Produces: `normalizarFala(s: string): string` — minúsculas, sem acento, sem pontuação, espaços únicos.
- Produces: `separarAtivacao(texto: string): { antes: string; ativou: boolean; depois: string }` — variantes (após normalizar): `ok dental`, `okay dental`, `oque dental`, `o que dental`, `ok dentau`. `antes`/`depois` saem do texto original (sem a variante), aparados.
- Produces: `type ComandoLocal = { tipo: 'confirmar' } | { tipo: 'negar' } | { tipo: 'numero'; n: number } | { tipo: 'salvar' } | { tipo: 'cancelar' } | { tipo: 'parar' } | { tipo: 'trocarModelo'; nome: string }`
- Produces: `comandoLocal(texto: string): ComandoLocal | null` — frase inteira (normalizada) precisa ser só o comando: `confirma|confirmo|confirmar|sim|pode` → confirmar; `cancela|nao|não` → negar; `um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|1..9`, opcionalmente precedido de `numero|opcao|o` → numero; `salvar|salva|salve|gravar` → salvar; `cancelar|descartar` → cancelar; `parar|parar de ouvir|pare|para de ouvir|dormir` → parar; `usar (o )?modelo X` / `trocar (para o )?modelo X` → trocarModelo. Qualquer outra coisa → null.

- [ ] **Step 1: Testes falhando** (inclui Review Focus 2):

```ts
expect(separarAtivacao('OK, Dental. Agendar retorno da Ana')).toEqual({ antes: '', ativou: true, depois: 'Agendar retorno da Ana' })
expect(separarAtivacao('toma losartana ok dental salvar')).toEqual({ antes: 'toma losartana', ativou: true, depois: 'salvar' })
expect(separarAtivacao('Okay Dental')).toEqual({ antes: '', ativou: true, depois: '' })
expect(separarAtivacao('o dentista chegou').ativou).toBe(false)
expect(comandoLocal('Dois.')).toEqual({ tipo: 'numero', n: 2 })
expect(comandoLocal('opção 3')).toEqual({ tipo: 'numero', n: 3 })
expect(comandoLocal('Confirma')).toEqual({ tipo: 'confirmar' })
expect(comandoLocal('parar de ouvir')).toEqual({ tipo: 'parar' })
expect(comandoLocal('usar modelo infantil')).toEqual({ tipo: 'trocarModelo', nome: 'infantil' })
expect(comandoLocal('não, não salvei o remédio')).toBeNull()
expect(comandoLocal('dois comprimidos por dia')).toBeNull()
```

- [ ] **Step 2:** `npx vitest run tests/voz/texto.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(voz): ativação "Ok Dental" e comandos locais`.

---

### Task 5: Interpretação do comando pela IA

**Files:**
- Create: `src/lib/ia/comando/esquema.ts`
- Create: `src/app/api/ia/comando/route.ts`
- Test: `tests/ia/comando.test.ts`, `tests/ia/rotaComando.test.ts`

**Interfaces:**
- Produces: `ComandoIaSchema` (zod, modo estrito: opcionais anuláveis):
  `{ acao: 'abrir_paciente'|'preencher_anamnese'|'registrar_evolucao'|'agendar_retorno'|'salvar'|'cancelar'|'parar'|'trocar_modelo'|'desconhecido', paciente: string|null, modelo: string|null, dentista: string|null, prazo: { quantidade: number, unidade: 'dias'|'semanas'|'meses'|'anos' }|null, data: string|null /* YYYY-MM-DD */, periodo: 'manha'|'tarde'|null }`
- Produces: `COMANDO_SYSTEM: string` — inclui a lista de ações, "não invente nome de paciente", "data só quando o dentista disser uma data/semana/mês; use a data de hoje informada", "prazo para 'daqui a N ...' / 'em N ...'".
- Produces: `type Comando = { acao: ComandoIa['acao']; paciente: string|null; modelo: string|null; dentista: string|null; dataAlvo: string|null; periodo: 'manha'|'tarde'|null }`
- Produces: `resolverComando(ia: ComandoIa, hojeYmd: string): Comando` — `dataAlvo` = `data` válida e ≥ hoje, senão hoje + `prazo` (date-fns `addDays/addWeeks/addMonths/addYears` sobre a data civil), senão null; `paciente`/`modelo`/`dentista` aparados, vazio → null, máximo 120 caracteres.
- Produces: `parseComandoBody(body: unknown): { ok: true; texto: string } | { ok: false; status: 422; error: string }` — texto string, aparado, 1..500 caracteres.
- Produces: `POST /api/ia/comando` `{ texto }` → `200 Comando`; exige `{ modulo: 'prontuario', nivel: 'read' }`; sem IA → `NO_KEY_ERROR`; registra `ai_usage` `kind 'comando'` (ok e falha, como `anamnese/preencher`); o user prompt leva `Hoje: <YYYY-MM-DD> (<dia da semana>)` no fuso da clínica.

- [ ] **Step 1: Testes falhando** (`comando.test.ts`):

```ts
const base = { acao: 'agendar_retorno', paciente: ' Ana Clara ', modelo: null, dentista: null, data: null, periodo: 'manha' } as const
expect(resolverComando({ ...base, prazo: { quantidade: 6, unidade: 'meses' } }, '2026-12-03'))
  .toEqual({ acao: 'agendar_retorno', paciente: 'Ana Clara', modelo: null, dentista: null, dataAlvo: '2027-06-03', periodo: 'manha' })
expect(resolverComando({ ...base, prazo: { quantidade: 15, unidade: 'dias' } }, '2026-12-20').dataAlvo).toBe('2027-01-04')
expect(resolverComando({ ...base, prazo: null, data: '2027-06-01' }, '2026-12-03').dataAlvo).toBe('2027-06-01')
expect(resolverComando({ ...base, prazo: null, data: '2020-01-01' }, '2026-12-03').dataAlvo).toBeNull()
expect(parseComandoBody({ texto: '  ' }).ok).toBe(false)
```

`rotaComando.test.ts` (mock de `getAiForClinic` com `organize` falso): Recepcionista sem prontuário → 403; sem chave → status de `NO_KEY_ERROR`; feliz → 200 com `dataAlvo` calculado e `recordUsage` chamado com `kind: 'comando', ok: true`.

- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar (fuso: ler `clinics.messaging_config` e `normalizeMessagingConfig`; `todayYmd(new Date(), tz)`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(voz): rota que interpreta o comando falado`.

---

### Task 6: Retorno — horários e marcação

**Files:**
- Create: `src/lib/voz/retorno.ts`
- Create: `src/app/api/voz/retorno/horarios/route.ts`, `src/app/api/voz/retorno/route.ts`
- Test: `tests/voz/retorno.test.ts`, `tests/voz/rotaRetorno.test.ts`

**Interfaces:**
- Consumes: `calcularHorarios`, `Candidato`, `ProfissionalAgenda`, `Ocupado` (`src/lib/agente/agendamento/horarios.ts`); `escolherOfertas` (`preferencia.ts`); `createAgendaDeps(admin).carregar`; `normalizeAgentConfig`, `normalizeMessagingConfig`; `linhaOferta` (`ofertas.ts`) para o texto.
- Produces: `HORARIO_PADRAO: WorkingHours` = seg–sex `[['08:00','18:00']]`.
- Produces: `agendaDoProfissional(p: ProfissionalAgenda, clinicHours: AgentConfig['hours']): ProfissionalAgenda` — `workingHours` vazio → horário da clínica (cada dia vira um período); clínica vazia → `HORARIO_PADRAO`.
- Produces: `horariosRetorno(args: { profissional: ProfissionalAgenda; ocupados: Ocupado[]; clinicHours: AgentConfig['hours']; intervaloMin: number; dataAlvo: string; periodo: 'manha'|'tarde'|null; now: Date; timezone: string }): Candidato[]` — chama `calcularHorarios` com `now = max(now, início de dataAlvo−3d no fuso)`, `regras = { antecedencia_h: 0, dias_a_frente: 17, intervalo_min }`, `duracaoMin: 30`; ordena por distância de `start` ao meio-dia da `dataAlvo`; aplica `escolherOfertas(..., { periodo, dias_semana: null, a_partir_de: null, profissional: null }, tz)`; devolve em ordem cronológica.
- Produces: `POST /api/voz/retorno/horarios` `{ professionalId, dataAlvo, periodo }` → `{ ofertas: { n, start, end, professional_id, professional_name, texto }[], relaxou: boolean }`; exige `{ modulo: 'agenda', nivel: 'write' }`; 422 em uuid/data inválidos; 404 profissional de outra clínica.
- Produces: `POST /api/voz/retorno` `{ patientId, professionalId, start, end, motivo: string|null }` → `200 { id }` | `409 { error: 'Esse horário acabou de ser ocupado.', codigo: 'HORARIO_OCUPADO' }` | `422`; chama `book_voice_appointment` com `notes` conforme Global Constraints.

- [ ] **Step 1: Testes falhando** (`retorno.test.ts`): profissional sem horário + clínica sem horário usa seg–sex 8–18; com alvo `2027-06-03` (quinta), sem ocupados, devolve 3 horários todos entre 31/05 e 04/06; `periodo: 'tarde'` → todos com hora ≥ 12 no fuso; ocupado às 09:00 de 03/06 não aparece; nunca devolve antes de `now`. `rotaRetorno.test.ts`: RPC devolve erro `P0001 HORARIO_OCUPADO` → 409 com `codigo`; feliz → 200 e RPC chamado com `p_notes: 'Retorno: limpeza'`; motivo null → `'Retorno'`; Dentista sem agenda write → 403.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(voz): horários e marcação do retorno por voz`.

---

### Task 7: Máquina de estados do assistente

**Files:**
- Create: `src/lib/voz/maquina.ts`
- Test: `tests/voz/maquina.test.ts`

**Interfaces:**
- Consumes: `separarAtivacao`, `comandoLocal`, `ComandoLocal` (Task 4); `Comando` (Task 5).
- Produces (tipos exatos):

```ts
export type PacienteVoz = { id: string; nome: string; idade: number | null }
export type DentistaVoz = { id: string; nome: string }
export type OfertaVoz = { n: number; start: string; end: string; professional_id: string; texto: string }
export type Intencao =
  | { tipo: 'abrir' } | { tipo: 'anamnese'; modelo: string | null } | { tipo: 'evolucao' }
  | { tipo: 'retorno'; dataAlvo: string | null; periodo: 'manha' | 'tarde' | null; dentista: string | null; motivo: string | null }
export type Tela = { tipo: 'anamnese' | 'evolucao'; pacienteId: string; sujo: boolean; precisaOrganizar: boolean } | null

export type EstadoVoz =
  | { fase: 'ocioso' }
  | { fase: 'pausado' }
  | { fase: 'ouvindoComando'; ate: number }
  | { fase: 'interpretando' }
  | { fase: 'buscandoPaciente'; intencao: Intencao }
  | { fase: 'escolhendoPaciente'; intencao: Intencao; lista: PacienteVoz[]; ate: number }
  | { fase: 'confirmandoPaciente'; intencao: Intencao; paciente: PacienteVoz; ate: number }
  | { fase: 'confirmandoDescarte'; seguir: { intencao: Intencao; paciente: PacienteVoz }; ate: number }
  | { fase: 'escolhendoDentista'; intencao: Intencao; paciente: PacienteVoz; lista: DentistaVoz[]; ate: number }
  | { fase: 'buscandoHorarios'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Extract<Intencao, { tipo: 'retorno' }> }
  | { fase: 'escolhendoHorario'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Extract<Intencao, { tipo: 'retorno' }>; ofertas: OfertaVoz[]; ate: number }
  | { fase: 'confirmandoHorario'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Extract<Intencao, { tipo: 'retorno' }>; oferta: OfertaVoz; ate: number }
  | { fase: 'executando' }   // aguardando salvar/organizar/marcar terminar

export type ContextoVoz = {
  agora: number
  tela: Tela                       // alvo registrado pela tela aberta
  pacienteNaTela: PacienteVoz | null
  dentistaDoUsuario: DentistaVoz | null
  dentistas: DentistaVoz[]
  pendenciaRetorno: { paciente: PacienteVoz; dataAlvo: string; dentistaId: string; motivo: string | null } | null
}

export type EventoVoz =
  | { tipo: 'fala'; texto: string }               // resultado final do reconhecedor
  | { tipo: 'tique' }                              // relógio (expirar janelas)
  | { tipo: 'pausar' } | { tipo: 'retomar' }
  | { tipo: 'interpretado'; comando: Comando } | { tipo: 'falhaIa'; mensagem: string }
  | { tipo: 'pacientes'; lista: PacienteVoz[] }
  | { tipo: 'horarios'; ofertas: OfertaVoz[] } | { tipo: 'concluido'; mensagem: string } | { tipo: 'falhou'; mensagem: string; reofertar?: boolean }

export type EfeitoVoz =
  | { tipo: 'bip' } | { tipo: 'aviso'; texto: string }
  | { tipo: 'interpretar'; texto: string }
  | { tipo: 'buscarPacientes'; nome: string }
  | { tipo: 'ditar'; texto: string }
  | { tipo: 'abrir'; paciente: PacienteVoz; destino: 'ficha' | 'anamnese' | 'evolucao'; modelo: string | null; dentistaId: string | null }
  | { tipo: 'organizarTela' } | { tipo: 'salvarTela' } | { tipo: 'cancelarTela' } | { tipo: 'trocarModelo'; nome: string }
  | { tipo: 'buscarHorarios'; dentistaId: string; dataAlvo: string; periodo: 'manha' | 'tarde' | null }
  | { tipo: 'marcarRetorno'; pacienteId: string; oferta: OfertaVoz; motivo: string | null }
  | { tipo: 'pararEscuta' }

export const CONFIRMACAO_MS = 15_000
export const COMANDO_MS = 8_000
export function reduzir(estado: EstadoVoz, evento: EventoVoz, ctx: ContextoVoz): { estado: EstadoVoz; efeitos: EfeitoVoz[] }
```

Regras que a implementação segue (e os testes fixam):
- `fala` em `ocioso`: sem ativação → nada (nem efeito). Com ativação: `antes` não vazio e `ctx.tela` aberta → efeito `ditar(antes)`; `depois` vazio → `ouvindoComando` + `bip`; `depois` com comando local (`salvar`/`cancelar`/`parar`/`trocarModelo`) → age direto; outro texto → `interpretando` + `interpretar(depois)`.
- `fala` em `ocioso` sem ativação com `ctx.tela` aberta → `ditar(texto)` (o ditado vai para a tela; Review Focus 5).
- `salvar` com tela: `precisaOrganizar` → `organizarTela` + aviso "Confira o que a IA preencheu e diga 'Ok Dental, salvar'"; senão `salvarTela`. Sem tela → aviso "Nada aberto para salvar".
- `cancelar` com tela → `cancelarTela`. `parar` → `pausado` + `pararEscuta`. `trocarModelo` só com tela de anamnese.
- `interpretado`: ação de paciente (`abrir_paciente`/`preencher_anamnese`/`registrar_evolucao`/`agendar_retorno`) com `paciente` → `buscandoPaciente` + `buscarPacientes(nome)`; sem `paciente` → usa `ctx.pacienteNaTela` (ou, para retorno, `ctx.pendenciaRetorno.paciente` com data/dentista dela); sem nenhum → aviso "Qual paciente? Diga 'Ok Dental' e o nome" e `ocioso`. `agendar_retorno` sem `dataAlvo` e sem pendência → aviso "Para quando é o retorno?" e `ocioso`. `desconhecido` → aviso "Não entendi o comando" e `ocioso`.
- `pacientes`: 0 → aviso `Não encontrei "<nome>"` e `ocioso`; 1 → `confirmandoPaciente`; >1 → `escolhendoPaciente` (máx. 5).
- Em `escolhendoPaciente`/`escolhendoDentista`/`escolhendoHorario`: `fala` com `numero` válido → confirmação do item; `negar`/`cancelar` → `ocioso`; com ou sem "Ok Dental". Número fora da lista → aviso, mantém.
- Em `confirmando*`: `confirmar` → segue; `negar` → `ocioso`. `tique` com `agora > ate` → `ocioso` sem efeito.
- Seguir após paciente confirmado: se `ctx.tela?.sujo` e `ctx.tela.pacienteId !== paciente.id` → `confirmandoDescarte` (aviso "Há <anamnese/evolução> não salva. Diga 'confirma' para descartar"); confirmar → `cancelarTela` e segue.
  - `abrir` → efeito `abrir(destino 'ficha')`. `anamnese` → `abrir('anamnese', modelo)`.
  - `evolucao` → dentista: `ctx.dentistaDoUsuario` → `abrir('evolucao', dentistaId)`; senão `escolhendoDentista` com `ctx.dentistas`.
  - `retorno` → dentista: nome falado (casa sem acento, "contém") → `ctx.pendenciaRetorno.dentistaId` → `ctx.dentistaDoUsuario` → `escolhendoDentista`; depois `buscandoHorarios` + `buscarHorarios`.
- `horarios`: vazio → aviso "Não há horários livres perto dessa data" e `ocioso`; senão `escolhendoHorario`. Número → `confirmandoHorario` (aviso "Marcar <texto>? Diga 'confirma'"); confirmar → `executando` + `marcarRetorno`.
- `concluido` → aviso da mensagem + `bip` → `ocioso`. `falhou` com `reofertar` em fluxo de retorno → aviso + `buscandoHorarios` + `buscarHorarios` de novo; senão aviso e `ocioso`.
- `pausado`: só `retomar` sai (→ `ocioso`); `fala` ignorada.

- [ ] **Step 1: Testes falhando** — um `it` por regra acima; nomes obrigatórios (Review Focus): `ditado sem ativação não age` (`fala 'não, não salvei o remédio'` com tela → apenas `ditar`), `0 pacientes avisa e volta`, `1 paciente pede confirma`, `número só seleciona`, `confirmação expira em 15 s`, `paciente novo com tela suja pede descarte`, `salvar com ditado novo organiza antes`, `evolução sem dentista do usuário pergunta`, `retorno sem nome usa pendência`, `marcar falhou por ocupado reoferece`. Exemplo:

```ts
it('número só seleciona', () => {
  const lista = [{ id: 'p1', nome: 'Maria Silva', idade: 34 }, { id: 'p2', nome: 'Maria Souza', idade: 51 }]
  const e0: EstadoVoz = { fase: 'escolhendoPaciente', intencao: { tipo: 'abrir' }, lista, ate: 20_000 }
  const r = reduzir(e0, { tipo: 'fala', texto: 'dois' }, { ...ctx, agora: 1_000 })
  expect(r.estado).toMatchObject({ fase: 'confirmandoPaciente', paciente: { id: 'p2' }, ate: 16_000 })
  expect(r.efeitos.some((f) => f.tipo === 'abrir')).toBe(false)
})
```

- [ ] **Step 2:** `npx vitest run tests/voz/maquina.test.ts` → FAIL.
- [ ] **Step 3:** Implementar `reduzir` (puro; sem `Date.now()` — usa `ctx.agora`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(voz): máquina de estados do Ok Dental`.

---

### Task 8: Escuta contínua

**Files:**
- Create: `src/lib/voz/escuta.ts`
- Test: `tests/voz/escuta.test.ts`

**Interfaces:**
- Consumes: `SpeechRecognitionLike`, `mensagemErroDitado` (`src/components/ia/fala.ts`).
- Produces: `type EstadoEscuta = 'ouvindo' | 'parada' | 'falhou'`
- Produces: `criarEscuta(Ctor: new () => SpeechRecognitionLike, h: { onFinal(texto: string): void; onEstado(e: EstadoEscuta, erro?: string): void }, opts?: { maxReinicios?: number /* 5 */ }): { iniciar(): void; parar(): void }` — `continuous = true`, `interimResults = false`, `lang 'pt-BR'`; `onend` enquanto quer ouvir → `start()` de novo; contador de reinícios sem nenhum resultado zera a cada resultado final; ao passar de `maxReinicios` ou erro `not-allowed`/`audio-capture`/`service-not-allowed` → `onEstado('falhou', mensagemErroDitado(erro) ?? 'A escuta parou.')` e não reinicia; `parar()` remove handlers e chama `abort()`.

- [ ] **Step 1: Testes falhando** com construtor falso: `onend` reinicia; resultado final chama `onFinal` com o transcript aparado; 6 `onend` seguidos sem resultado → `falhou` (`indicador reflete falha após reinícios` — Review Focus 1); `not-allowed` → `falhou` com "Permita o uso do microfone no navegador."; `parar()` não reinicia.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(voz): escuta contínua com reinício automático`.

---

### Task 9: Store do assistente e preferência do computador

**Files:**
- Create: `src/store/vozStore.ts`, `src/lib/voz/preferencia.ts`
- Modify: `src/store/clinicStore.ts` (`userId: string | null` em estado e `setClinic`), `src/components/layout/ClinicProvider.tsx` (passa `user.id`; chama `limparPreferenciaVoz` no signOut), `src/components/layout/MenuUsuario.tsx` (item "Ok Dental neste computador" com interruptor, visível só se clínica ligada + IA conectada + Chrome; chama `limparPreferenciaVoz` no signOut)
- Test: `tests/voz/preferencia.test.ts`

**Interfaces:**
- Produces: `chaveVoz(clinicId: string, userId: string): string` → `` `okdental:${clinicId}:${userId}` ``; `lerVozAtiva(storage: Pick<Storage,'getItem'>, clinicId: string|null, userId: string|null): boolean`; `gravarVozAtiva(storage, clinicId, userId, ativo: boolean): void`; `limparPreferenciaVoz(storage: Pick<Storage,'length'|'key'|'removeItem'>): void` (remove toda chave que começa com `okdental:`).
- Produces (`vozStore`):

```ts
export type AlvoVoz = {
  tipo: 'anamnese' | 'evolucao'
  pacienteId: string
  sujo(): boolean
  precisaOrganizar(): boolean
  ditar(texto: string): void
  organizar(): Promise<{ ok: boolean; mensagem?: string }>
  salvar(): Promise<{ ok: boolean; mensagem?: string }>
  cancelar(): void
  trocarModelo?(nome: string): boolean
}
type VozState = {
  ativo: boolean                                   // assistente escutando (não pausado)
  alvo: AlvoVoz | null
  pendencias: { pacienteId: string; pacienteNome: string; baixas: string[]; retorno: { data: string; motivo: string; professionalId: string } | null } | null
  setAtivo(v: boolean): void
  registrarAlvo(a: AlvoVoz): () => void            // devolve a função que desregistra (só se ainda for o mesmo)
  setPendencias(p: VozState['pendencias']): void
}
export const useVozStore: UseBoundStore<StoreApi<VozState>>
export function useAlvoVoz(alvo: AlvoVoz | null): void   // registra no mount/mudança, desregistra no unmount
```

- [ ] **Step 1: Testes falhando** (`preferencia.test.ts`, storage em memória): chave por clínica+usuário; usuário B não herda o "ativo" do usuário A; `limparPreferenciaVoz` remove só chaves `okdental:`; `lerVozAtiva` com ids nulos → false.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** → PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat(voz): store do assistente e ativação por computador`.

---

### Task 10: Assistente global e painel

**Files:**
- Create: `src/components/voz/AssistenteVoz.tsx`, `src/components/voz/PainelVoz.tsx`
- Modify: `src/app/(dashboard)/layout.tsx` (montar `<AssistenteVoz />` dentro de `ClinicProvider`, fora do `print`)
- Modify: `src/components/ia/BarraVoz.tsx` (com `useVozStore(s => s.ativo)`: botões Ditar/Gravar desabilitados com dica "Ok Dental ativo")

**Interfaces:**
- Consumes: Tasks 4–9; `GET /api/ia/conexao` (`conectado`, `vozComando`); `filtroBuscaPaciente` (`src/lib/busca/pacientes.ts`) com `createClient().from('patients').select('id, name, birthdate').eq('clinic_id', clinicId).or(filtro).limit(5)`; profissionais da clínica (`professionals` `id, name, user_id`).
- Produces: navegação dos efeitos `abrir`: ficha → `/pacientes/<id>`; anamnese → `/pacientes/<id>?aba=anamneses&voz=anamnese[&modelo=<nome>]`; evolução → `/pacientes/<id>?aba=evolucoes&voz=evolucao&prof=<dentistaId>`. (Tasks 11–12 consomem esses parâmetros.)

Comportamento:
- Monta a escuta só quando todas as condições de Global Constraints valem; desmonta (e `parar()`) quando alguma deixa de valer.
- `tique` a cada 1 s enquanto a fase tem `ate`.
- Executor: `interpretar` → `POST /api/ia/comando` → `interpretado` | `falhaIa`; `buscarPacientes` → `pacientes` (idade a partir de `birthdate`); `ditar/organizarTela/salvarTela/cancelarTela/trocarModelo` → métodos do `alvo` (resultado vira `concluido`/`falhou`); `buscarHorarios` → `/api/voz/retorno/horarios`; `marcarRetorno` → `/api/voz/retorno` (409 → `falhou` com `reofertar: true`); `pararEscuta` → `setAtivo(false)`; `bip` → `AudioContext` oscilador 880 Hz, 120 ms.
- `ContextoVoz` é montado a cada evento: `tela` a partir do `alvo` (`{ tipo, pacienteId, sujo: alvo.sujo(), precisaOrganizar: alvo.precisaOrganizar() }`); `pacienteNaTela` = id da rota `/pacientes/[id]` (via `usePathname`), com `name, birthdate` buscados quando o id muda; `dentistaDoUsuario` a partir de `clinicStore.professionalId/professionalName`; `dentistas` da tabela `professionals`.
- `PainelVoz`: indicador fixo canto inferior esquerdo ("Ok Dental · ouvindo" com ponto pulsante; "pausado — clique para retomar"; "falhou: <erro>"), botão pausar/retomar; painel central grande (texto ≥ 2xl) para `confirmando*`/`escolhendo*` com lista numerada e o tempo restante; toasts dos `aviso`; faixa de pendências (Task 12).

- [ ] **Step 1:** `npx tsc --noEmit` e `npm run lint` limpos.
- [ ] **Step 2: Verificação manual** (`npm run dev`, Chrome): ligar na clínica e no menu → indicador aparece; dizer "Ok Dental, abrir paciente <nome existente>" → painel com nome grande → "confirma" → abre a ficha; sem falar nada por 15 s no painel → some; "Ok Dental, parar de ouvir" → pausado; Firefox → nada aparece.
- [ ] **Step 3:** Commit `feat(voz): assistente Ok Dental global com painel`.

---

### Task 11: Anamnese por voz

**Files:**
- Modify: `src/components/paciente/TabAnamneses.tsx`
- Test: `tests/voz/alvoAnamnese.test.ts`

**Interfaces:**
- Consumes: `modeloPadrao`, `acharModelo` (Task 3); `useAlvoVoz`, `AlvoVoz` (Task 9); parâmetros `voz=anamnese`, `modelo` (Task 10).
- Produces: `estadoOrganizacao(ditado: string, ditadoOrganizado: string | null, templateId: string, templateOrganizado: string | null): { precisaOrganizar: boolean }` exportada de `src/lib/ia/anamnese/modelo.ts` — true se há ditado e (nunca organizado ou ditado/modelo mudou desde a última organização).

Comportamento:
- `?voz=anamnese` (lido com `useSearchParams`, reagindo a mudanças) abre `ModalNovaAnamnese` com `acharModelo(templates, modelo) ?? modeloPadrao(templates)`; o modal inicial passa a usar `modeloPadrao` também no clique.
- O modal registra o alvo sempre que está aberto (por voz ou por clique): `ditar` → `setDitado(appendText)`; `organizar` → `handlePreencher` (passa a devolver `{ ok, mensagem }`) e grava `ditadoOrganizado/templateOrganizado`; `salvar` → `handleSave`; `cancelar` → `onClose`; `trocarModelo` → `acharModelo` e mesma troca do `<select>` (limpa respostas, mantém ditado); `sujo` = ditado ou respostas ou notas não vazios.

- [ ] **Step 1: Teste falhando** de `estadoOrganizacao`: nunca organizado com ditado → true; organizado e sem mudança → false; ditado mudou → true; modelo mudou → true; ditado vazio → false.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** → PASS; tsc/lint.
- [ ] **Step 5: Verificação manual:** "Ok Dental, preencher anamnese da <paciente>" → confirma → modal com modelo padrão; ditar respostas; "Ok Dental, salvar" → IA preenche e pede outro salvar; "Ok Dental, salvar" → salva; "Ok Dental, usar modelo infantil" troca.
- [ ] **Step 6:** Commit `feat(voz): anamnese por voz`.

---

### Task 12: Evolução por voz e pendências

**Files:**
- Modify: `src/components/agenda/ModalEvolucao.tsx`, `src/app/(dashboard)/pacientes/[id]/page.tsx`, `src/components/voz/PainelVoz.tsx`
- Create: `src/lib/voz/consultaDeHoje.ts`
- Test: `tests/voz/consultaDeHoje.test.ts`

**Interfaces:**
- Consumes: `useAlvoVoz`, `useVozStore().pendencias/setPendencias/ativo` (Task 9); parâmetros `voz=evolucao`, `prof` (Task 10); `ModalBaixaMaterial` (`src/components/kits/ModalBaixaMaterial`).
- Produces: `consultaDeHoje<T extends { patient_id: string; start_time: string; status: string }>(consultas: T[], pacienteId: string, hojeYmd: string): T | null` — mesma data civil (local), status fora de `cancelled`/`no_show`, a mais próxima de agora se houver várias.
- Produces: `ModalEvolucao` lê `modoVoz = useVozStore(s => s.ativo)` internamente (vale também na agenda). Em `modoVoz`, depois do POST bem-sucedido: busca os pendentes de material como hoje, **não** abre `ModalBaixaMaterial`, chama `setPendencias({ pacienteId, pacienteNome, baixas: ids, retorno })` e `onSaved(null)` (o pai não abre `ModalNovaConsulta`).

Comportamento:
- Página do paciente com `?voz=evolucao&prof=<id>`: abre `ModalEvolucao` com `appointment = consultaDeHoje(...)` se existir (como na agenda), senão `paciente` + `profissionalInicial = prof`.
- `ModalEvolucao` registra o alvo sempre que está aberto (por voz ou por clique, na ficha ou na agenda): `ditar` → `appendText` na descrição; `organizar` → `handleOrganizar`; `precisaOrganizar` = descrição não vazia e diferente do texto da última organização; `salvar` → `handleSave`; `cancelar` → `onClose`; `sujo` = descrição não vazia.
- `PainelVoz` faixa de pendências: "Pendências de <paciente>: baixa de material (n) · agendar retorno (dd/mm)". "Dar baixa" abre `ModalBaixaMaterial` em fila (um por id). "Agendar retorno" navega para `/pacientes/<id>?aba=consultas&retorno=<data>&prof=<id>&motivo=<motivo>`; a página, com `retorno` na URL, preenche o estado `retorno` existente (abre `ModalNovaConsulta` como hoje). Cada pendência some ao ser resolvida; "x" dispensa a faixa.
- `ContextoVoz.pendenciaRetorno` vem de `pendencias.retorno` (Task 7: "Ok Dental, agendar retorno" sem nome usa ela). Ao marcar o retorno por voz, a pendência de retorno some.

- [ ] **Step 1: Teste falhando** `consultaDeHoje`: ignora cancelada e de outro dia; escolhe a de hoje do paciente; nenhuma → null.
- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** → PASS; `npx vitest run` inteiro; tsc/lint.
- [ ] **Step 5: Verificação manual:** usuário dentista: "Ok Dental, registrar evolução da <paciente>" → confirma → modal com o dentista logado e a consulta de hoje; ditar; salvar duas vezes → salva sem abrir baixa/retorno; faixa de pendências aparece; "Ok Dental, agendar retorno" → horários perto da data sugerida → "dois" → "confirma" → consulta aparece na agenda com "Retorno: …". Usuário não-dentista: pergunta "Qual dentista?". "Ok Dental, agendar retorno da <paciente> para daqui a 6 meses de manhã" → horários de manhã perto da data.
- [ ] **Step 6:** Commit `feat(voz): evolução por voz, pendências e retorno`.
