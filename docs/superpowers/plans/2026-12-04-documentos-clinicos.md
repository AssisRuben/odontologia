# Atestados, declarações e receituário: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dentista (e a recepção, nas declarações) emite atestados, declarações e receituário pela ficha do paciente. O documento é impresso numa folha A4 e assinado à mão, e cada emissão fica registrada para reimpressão.

**Architecture:**
- **Banco:** tabela nova `issued_documents` com RLS por tipo de documento: atestados e receituário pelo módulo `prontuario`, declarações pelo módulo `pacientes`. Uma função `pode_emitir_em_nome` trava o dentista no próprio nome, e um gatilho confere paciente, consulta e profissional da mesma clínica.
- **Textos:** módulos puros em `src/lib/documentos/` montam os textos (com testes no vitest).
- **Tela:** um modal emite o documento e uma folha A4 imprime com `@media print`, no padrão do [ModalExtratoComissao.tsx](../../../src/components/financeiro/ModalExtratoComissao.tsx). A aba Documentos ganha a seção "Documentos emitidos".

**Tech Stack:** Next.js (client components), Supabase (Postgres + RLS), vitest, PGlite (`npm run test:rls`), date-fns, Tailwind com os tokens do projeto.

**Spec:** [docs/superpowers/specs/2026-12-04-documentos-clinicos-design.md](../specs/2026-12-04-documentos-clinicos-design.md)

## Global Constraints

- Trabalhar no worktree `c:\Workspace\odontologia-documentos`, branch `feat/documentos-clinicos`. A upstream ficou apontando para `origin/main`: publicar com `git push -u origin feat/documentos-clinicos`.
- AGENTS.md: este Next.js tem mudanças incompatíveis com versões anteriores. Antes de escrever código de rota ou componente, ler o guia correspondente em `node_modules/next/dist/docs/`.
- Tipos (valor de `kind`, exatamente): `atestado_afastamento`, `atestado_periodo`, `declaracao_comparecimento`, `declaracao_acompanhante`, `receituario`.
- Módulo por tipo: atestados e receituário usam `prontuario`; declarações usam `pacientes`. Emitir pede `write`, ver e reimprimir pedem `read`.
- Usuário com `clinic_users.professional_id` preenchido que não é Dono só emite em nome desse profissional. Dono, sessão de suporte e usuário sem profissional ligado escolhem qualquer profissional da clínica.
- Documento emitido não é editado nem apagado (sem policy de UPDATE e de DELETE). A reimpressão usa o `body` e o `header` gravados.
- O CID só entra no texto com a caixa "Paciente autorizou incluir o CID" marcada.
- Datas e horários no fuso `America/Sao_Paulo`.
- Texto de tela e mensagens em português, no tom do resto do sistema. Cores pelos tokens (`petroleo`, `tinta`, `linha`…), nunca hex novos na interface (a folha impressa pode usar preto e cinza).
- Os modelos de receita só vão para produção depois da aprovação de um cirurgião-dentista (Task 8). Sem aprovação, `MODELOS_RECEITA` é mesclado vazio.

## Review Focus

1. **Paciente sem CPF:** o texto omite o trecho do CPF sem deixar vírgula sobrando nem "undefined". Teste na Task 4.
2. **Mais de uma consulta no dia, ou consulta cancelada/faltou:** os horários vêm da primeira consulta do dia que não foi cancelada nem marcada como falta. Sem nenhuma, os campos ficam vazios e passam a ser obrigatórios. Teste na Task 2 (`horarioDaConsulta`).
3. **Valores inválidos no formulário:** fim antes do início, 0 dias, dias vazios ou receituário sem nenhum medicamento. O botão "Emitir" fica desabilitado e a mensagem diz o que falta. Teste na Task 4 (`validarDados`).
4. **Dentista sem CRO:** o modal mostra o aviso e a folha sai só com o nome, sem a linha "CRO" vazia. Teste na Task 2 (`formatarCro`) e conferência manual na Task 6.
5. **Endereço da clínica sem cidade reconhecível:** o local fica em branco e o usuário digita. A folha nunca sai com ", 4 de dezembro" sem cidade. Teste na Task 2 (`cidadeDoEndereco`, `localEData`).

---

### Task 1: Banco: tabela, permissões e exclusão de paciente

**Files:**
- Create: `supabase/2026-12-04-documentos-clinicos.sql`
- Modify: `supabase/schema.sql` (acrescentar o mesmo bloco, antes da seção de exclusão de paciente)
- Modify: `src/lib/pacientes/exclusao.ts` (rótulo `issued_documents: 'documentos emitidos'` em `ROTULOS`)
- Modify: `tests/integracao/rls/run.mjs` (constante `DOCS` e cenário novo)
- Test: `tests/supabase/documentos-clinicos.test.ts`, `tests/pacientes/exclusao.test.ts`

**Interfaces:**
- Produces: tabela `issued_documents (id, clinic_id, patient_id, professional_id, appointment_id, kind, title, body, header jsonb, copies, created_by, created_at)`; função `public.pode_emitir_em_nome(p_clinic uuid, p_prof uuid) returns boolean`; erros do gatilho `paciente_de_outra_clinica`, `consulta_invalida`, `profissional_de_outra_clinica`.

- [ ] **Step 1: Preparar o worktree.** `npm ci` em `c:\Workspace\odontologia-documentos` e copiar `.env.local` do repositório principal. Esperado: `npx vitest run tests/supabase` passa.

- [ ] **Step 2: Escrever o teste estático** `tests/supabase/documentos-clinicos.test.ts`, no padrão do teste das etiquetas (`read`, `funcao`, `describe.each([ARQUIVO, 'schema.sql'])`):
  - contém `CREATE TABLE IF NOT EXISTS issued_documents` e o CHECK de `kind` com os 5 valores na ordem das Global Constraints;
  - contém `CHECK (copies IN (1,2))` e `CHECK (copies = 1 OR kind = 'receituario')`;
  - as funções `pode_emitir_em_nome` e `issued_documents_valida` são idênticas no arquivo e no schema, e as duas têm `SECURITY DEFINER SET search_path = public`;
  - `not.toContain('ON issued_documents FOR UPDATE')` e `not.toContain('ON issued_documents FOR DELETE')`;
  - a policy de leitura cita `clinicas_leitura(ARRAY['prontuario'])` e `clinicas_leitura(ARRAY['pacientes'])`, e a de inserção cita `clinicas_escrita(ARRAY['prontuario'])`, `clinicas_escrita(ARRAY['pacientes'])` e `public.pode_emitir_em_nome(clinic_id, professional_id)`.

- [ ] **Step 3: Rodar e ver falhar.** `npx vitest run tests/supabase/documentos-clinicos.test.ts`. Esperado: FAIL (arquivo não existe).

- [ ] **Step 4: Escrever a migração** (cabeçalho, `BEGIN/COMMIT` e idempotência no padrão de `2026-12-04-etiquetas-consulta.sql`):
  - **Colunas:**
    - `title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100)`;
    - `body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 20000)`;
    - `header JSONB NOT NULL`;
    - `copies SMALLINT NOT NULL DEFAULT 1`;
    - `created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL`;
    - as FKs da tabela do spec (`patient_id ON DELETE CASCADE`, `professional_id`/`appointment_id ON DELETE SET NULL`);
    - índice `(clinic_id, patient_id, created_at DESC)`.
  - **`pode_emitir_em_nome`** (STABLE, SECURITY DEFINER): falso se `p_prof` não é profissional de `p_clinic`. Verdadeiro se `public.sessao_suporte() = p_clinic`. Senão, pelo vínculo ativo do `auth.uid()` em `p_clinic`: `r.is_owner OR cu.professional_id IS NULL OR cu.professional_id = p_prof`. Sem vínculo, falso. `REVOKE` de todos e `GRANT EXECUTE` a `authenticated`.
  - **Gatilho `issued_documents_valida`** (BEFORE INSERT, SECURITY DEFINER):
    - paciente de outra clínica → `RAISE EXCEPTION 'paciente_de_outra_clinica'`;
    - `appointment_id` não nulo de outra clínica ou de outro paciente → `'consulta_invalida'`;
    - profissional de outra clínica → `'profissional_de_outra_clinica'`;
    - `NEW.created_by := COALESCE(auth.uid(), NEW.created_by)`.
  - **Policies:**
    - `issued_documents_ler` (SELECT): `(kind IN ('declaracao_comparecimento','declaracao_acompanhante') AND clinic_id IN (SELECT public.clinicas_leitura(ARRAY['pacientes']))) OR (kind IN ('atestado_afastamento','atestado_periodo','receituario') AND clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario'])))`;
    - `issued_documents_inserir` (INSERT): a mesma regra com `clinicas_escrita`, mais `AND professional_id IS NOT NULL AND public.pode_emitir_em_nome(clinic_id, professional_id)`.
  - Copiar o mesmo bloco para `schema.sql`.

- [ ] **Step 5: Rodar o teste estático.** Esperado: PASS.

- [ ] **Step 6: Escrever o cenário de banco** em `run.mjs`: `await cenario('Documentos emitidos (banco novo + arquivo 2x)', …)`, no molde do cenário "Excluir paciente sem histórico". Usar `SCHEMA_NOVO`, `rodar(db, EXCLUIR)` e `rodar(db, DOCS)` duas vezes, e `novoLoginEtapa3` para os Donos A e B. Montar um Dentista com `clinic_users.professional_id = P1` e um segundo profissional `P2` na clínica A. Conferências, com `confere`/`esperaErro` (`'row-level security'` para RLS):
  - Dentista emite `atestado_afastamento` com P1: ok. Com P2: erro de RLS.
  - Recepcionista emite `declaracao_comparecimento` com P2: ok. Emite `receituario`: erro de RLS.
  - Recepcionista lê só as declarações (contagem = 1). Dentista lê todas (contagem = 2).
  - Dono A emite `receituario` com P2 e `copies = 2`: ok. `atestado_periodo` com `copies = 2`: erro com `'check'`.
  - Paciente da clínica B: erro `'paciente_de_outra_clinica'`. Consulta de outro paciente: `'consulta_invalida'`.
  - `UPDATE issued_documents SET body = 'x'` e `DELETE FROM issued_documents` como Dono A: 0 linhas.
  - Dono B lê 0 documentos da clínica A.
  - `created_by` gravado = uid de quem emitiu, mesmo enviando outro valor.
  - `excluir_paciente` do paciente com documento → `tem_historico` com `issued_documents` em `tabelas`.

- [ ] **Step 7: Rodar o banco.** `npm run test:rls`. Esperado: todas as linhas `ok`, nenhuma `FALHA`.

- [ ] **Step 8: Rótulo da exclusão.** Teste em `tests/pacientes/exclusao.test.ts`: `mensagemExclusao({ ok: false, motivo: 'tem_historico', tabelas: ['issued_documents'] })` contém `'documentos emitidos'`. Ver falhar, acrescentar o rótulo e ver passar.

- [ ] **Step 9: Commit.** `git add supabase/ src/lib/pacientes/exclusao.ts tests/ && git commit -m "feat(documentos): tabela issued_documents com RLS por tipo"`

---

### Task 2: Regras e formatação (tipos, permissões, CRO, datas, horários)

**Files:**
- Create: `src/lib/documentos/tipos.ts`, `src/lib/documentos/formatar.ts`
- Test: `tests/documentos/tipos.test.ts`, `tests/documentos/formatar.test.ts`

**Interfaces:**
- Produces (`tipos.ts`):
  ```ts
  export const TIPOS_DOCUMENTO = ['atestado_afastamento','atestado_periodo','declaracao_comparecimento','declaracao_acompanhante','receituario'] as const
  export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number]
  export const ROTULO_TIPO: Record<TipoDocumento, string>   // menu: 'Atestado de afastamento', 'Atestado de período', 'Declaração de comparecimento', 'Declaração de acompanhante', 'Receituário'
  export const TITULO_TIPO: Record<TipoDocumento, string>   // impresso: 'Atestado', 'Atestado', 'Declaração de comparecimento', 'Declaração de acompanhante', 'Receituário'
  export const MODULO_TIPO: Record<TipoDocumento, 'prontuario' | 'pacientes'>
  export function tiposPermitidos(p: Permissoes, nivel: 'read' | 'write'): TipoDocumento[]
  export function dentistaTravado(o: { isOwner: boolean; professionalId: string | null; suporte: boolean }): string | null
  export interface Cabecalho {
    clinica: { nome: string; endereco: string | null; telefone: string | null }
    dentista: { nome: string; cro: string | null }   // cro já formatado
    local: string                                    // "São Paulo, 4 de dezembro de 2026" ou só a data
  }
  ```
- Produces (`formatar.ts`):
  ```ts
  export function formatarCro(cro: string | null | undefined): string | null
  export function porExtenso(n: number): string            // 1..999, feminino não; "um", "dois", "vinte e um", "cento e vinte"
  export function dataPorExtenso(iso: string): string      // 'YYYY-MM-DD'
  export function dataCurta(iso: string): string           // '04/12/2026'
  export function cidadeDoEndereco(endereco: string | null): string | null
  export function localEData(cidade: string | null, iso: string): string
  export function horarioDaConsulta(consultas: { start_time: string; end_time: string; status: string }[], dataIso: string): { inicio: string; fim: string; } | null   // 'HH:MM' em America/Sao_Paulo
  ```

- [ ] **Step 1: Escrever os testes.**
  - `tiposPermitidos(RECEP, 'write')` → `['declaracao_comparecimento','declaracao_acompanhante']`, com `RECEP` = `{ pacientes: 'write', prontuario: 'none', ... }`.
  - `tiposPermitidos(DENTISTA, 'write')` → os 5 na ordem de `TIPOS_DOCUMENTO`.
  - `tiposPermitidos(somente leitura em tudo, 'write')` → `[]`.
  - `dentistaTravado({ isOwner: false, professionalId: 'p1', suporte: false })` → `'p1'`. Com `isOwner: true`, com `suporte: true` ou com `professionalId: null` → `null`.
  - `formatarCro('12345')` → `'CRO 12345'`; `formatarCro('CRO-SP 12345')` → `'CRO-SP 12345'`; `formatarCro('cro/sp 1')` → `'cro/sp 1'`; `formatarCro('  ')` e `formatarCro(null)` → `null`.
  - `porExtenso(1)` → `'um'`; `porExtenso(2)` → `'dois'`; `porExtenso(15)` → `'quinze'`; `porExtenso(21)` → `'vinte e um'`; `porExtenso(100)` → `'cem'`; `porExtenso(120)` → `'cento e vinte'`.
  - `dataPorExtenso('2026-12-04')` → `'4 de dezembro de 2026'`; `dataCurta('2026-12-04')` → `'04/12/2026'`.
  - `cidadeDoEndereco('Rua X, 123 - Centro, São Paulo - SP')` → `'São Paulo'`; `cidadeDoEndereco('Av. Brasil, 10, Campinas/SP, 13000-000')` → `'Campinas'`; `cidadeDoEndereco('Rua sem cidade, 5')` → `null`; `cidadeDoEndereco(null)` → `null`.
  - `localEData('São Paulo', '2026-12-04')` → `'São Paulo, 4 de dezembro de 2026'`; `localEData(null, '2026-12-04')` → `'4 de dezembro de 2026'`; `localEData('  ', …)` → igual ao `null`.
  - `horarioDaConsulta` com duas consultas no dia (09:00 cancelada e 14:00–15:30 agendada, horários em UTC de São Paulo) → `{ inicio: '14:00', fim: '15:30' }`. Só com consultas `cancelled`/`no_show` → `null`. Consulta em outro dia → `null`. Uma consulta às 23:30 de SP (02:30 UTC do dia seguinte) conta no dia de SP.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/documentos`. Esperado: FAIL (módulos não existem).

- [ ] **Step 3: Implementar `tipos.ts` e `formatar.ts`.**
  - `tiposPermitidos` usa `pode` de `@/lib/acesso/permissoes`.
  - `horarioDaConsulta` usa `@date-fns/tz` (`TZDate`/`tz('America/Sao_Paulo')`), como no resto do projeto.
  - `cidadeDoEndereco` pega o último trecho no formato `Cidade - UF` ou `Cidade/UF` (UF = 2 letras maiúsculas).

- [ ] **Step 4: Rodar.** `npx vitest run tests/documentos`. Esperado: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(documentos): tipos, permissões por tipo e formatação"`

---

### Task 3: Receituário: itens, modelos e 2 vias

**Files:**
- Create: `src/lib/documentos/receitas.ts`
- Test: `tests/documentos/receitas.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ItemReceita { uso: 'interno' | 'externo'; medicamento: string; quantidade: string; posologia: string }
  export interface ModeloReceita { id: string; rotulo: string; item: ItemReceita }
  export const MODELOS_RECEITA: ModeloReceita[]
  export function textoReceita(itens: ItemReceita[]): string
  export function ehAntimicrobiano(medicamento: string): boolean
  ```

Formato de `textoReceita`:
- Itens com medicamento vazio são ignorados.
- Bloco `Uso interno` primeiro e `Uso externo` depois. Um bloco sem itens não aparece.
- A numeração continua entre os blocos.
- Cada item ocupa duas linhas: `{n}. {medicamento} — {quantidade}` (sem ` — ` quando a quantidade está vazia) e `   {posologia}` (omitida quando vazia).
- Linha em branco entre itens e entre blocos.

`ehAntimicrobiano`: compara sem acento e sem diferenciar maiúsculas, buscando um destes radicais: amoxicilina, clavulan, ampicilina, penicilina, cefalexina, cefadroxila, clindamicina, azitromicina, claritromicina, eritromicina, metronidazol, doxiciclina, tetraciclina, ciprofloxacino, levofloxacino, sulfametoxazol.

`MODELOS_RECEITA`, o rascunho para a revisão da Task 8 (id, rótulo, uso, medicamento, quantidade, posologia):

| id | rótulo | uso | medicamento | quantidade | posologia |
|---|---|---|---|---|---|
| dipirona | Dipirona 500 mg | interno | Dipirona sódica 500 mg | 12 comprimidos | Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias. |
| paracetamol | Paracetamol 750 mg | interno | Paracetamol 750 mg | 12 comprimidos | Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias. |
| ibuprofeno | Ibuprofeno 600 mg | interno | Ibuprofeno 600 mg | 9 comprimidos | Tomar 1 comprimido de 8 em 8 horas, após as refeições, por 3 dias. |
| nimesulida | Nimesulida 100 mg | interno | Nimesulida 100 mg | 6 comprimidos | Tomar 1 comprimido de 12 em 12 horas, após as refeições, por 3 dias. |
| amoxicilina | Amoxicilina 500 mg | interno | Amoxicilina 500 mg | 21 cápsulas | Tomar 1 cápsula de 8 em 8 horas, por 7 dias. |
| amox-clav | Amoxicilina + clavulanato 875/125 mg | interno | Amoxicilina 875 mg + clavulanato de potássio 125 mg | 14 comprimidos | Tomar 1 comprimido de 12 em 12 horas, por 7 dias. |
| clindamicina | Clindamicina 300 mg (alérgicos à penicilina) | interno | Cloridrato de clindamicina 300 mg | 28 cápsulas | Tomar 1 cápsula de 6 em 6 horas, por 7 dias. |
| azitromicina | Azitromicina 500 mg (alérgicos à penicilina) | interno | Azitromicina 500 mg | 3 comprimidos | Tomar 1 comprimido ao dia, por 3 dias. |
| clorexidina | Clorexidina 0,12% (bochecho) | externo | Digluconato de clorexidina 0,12% | 1 frasco de 250 ml | Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 7 dias. Não engolir. |
| triancinolona | Triancinolona orabase (afta) | externo | Triancinolona acetonida 1 mg/g em orabase | 1 bisnaga | Aplicar uma fina camada sobre a lesão 3 vezes ao dia, após as refeições. |

- [ ] **Step 1: Escrever os testes.**
  - `textoReceita` com um item externo e dois internos (fora de ordem) → texto exato com `Uso interno`, `1.`, `2.`, `Uso externo`, `3.`;
  - item com medicamento `'  '` ignorado;
  - quantidade vazia sem ` — `;
  - `ehAntimicrobiano('AMOXICILINA 500mg')` e `ehAntimicrobiano('Clindamicina')` → true; `ehAntimicrobiano('Dipirona')` → false; `ehAntimicrobiano('Cefalexína')` (com acento) → true;
  - todo modelo tem `medicamento` e `posologia` não vazios e `id` único;
  - os modelos de antibiótico são reconhecidos por `ehAntimicrobiano` e os demais não.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/documentos/receitas.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Implementar `receitas.ts`.**

- [ ] **Step 4: Rodar.** `npx vitest run tests/documentos`. Esperado: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(documentos): receituário com modelos e detecção de antimicrobiano"`

---

### Task 4: Textos dos atestados e declarações

**Files:**
- Create: `src/lib/documentos/textos.ts`
- Test: `tests/documentos/textos.test.ts`

**Interfaces:**
- Consumes: `TipoDocumento`, `porExtenso`, `dataCurta` (Task 2); `ItemReceita`, `textoReceita` (Task 3); `formatCpf` de `@/lib/payments/cpf`.
- Produces:
  ```ts
  type Base = { paciente: { nome: string; cpf: string | null }; data: string /* ISO do atendimento */ }
  export type DadosDocumento =
    | (Base & { tipo: 'atestado_afastamento'; dias: number; inicio: string; cid: string | null; cidAutorizado: boolean })
    | (Base & { tipo: 'atestado_periodo'; horaInicio: string; horaFim: string; repouso: 'turno' | 'dia' })
    | (Base & { tipo: 'declaracao_comparecimento'; horaInicio: string; horaFim: string })
    | (Base & { tipo: 'declaracao_acompanhante'; horaInicio: string; horaFim: string; acompanhante: { nome: string; cpf: string | null } })
    | (Base & { tipo: 'receituario'; itens: ItemReceita[] })   // ItemReceita vem da Task 3
  export function montarTexto(d: DadosDocumento): string
  export function validarDados(d: DadosDocumento): string | null   // null = ok; senão a mensagem a mostrar
  ```

Textos exatos. `{cpf}` vira `, CPF 123.456.789-00`, ou some quando o CPF está vazio. As datas saem em `dataCurta`.
- **afastamento:** `Atesto, para os devidos fins, que {NOME}{cpf}, esteve sob meus cuidados profissionais em {data} e necessita de {n} ({extenso}) {dia|dias} de afastamento de suas atividades, a partir de {inicio}.` Com `cid` preenchido e `cidAutorizado`, acrescentar `\n\nCID: {cid}`.
- **período:** `Atesto, para os devidos fins, que {NOME}{cpf}, esteve sob meus cuidados profissionais no dia {data}, das {hi} às {hf}, necessitando de repouso no restante do {turno|dia}.`
- **comparecimento:** `Declaro, para os devidos fins, que {NOME}{cpf}, compareceu a esta clínica no dia {data}, das {hi} às {hf}, para atendimento odontológico.`
- **acompanhante:** `Declaro, para os devidos fins, que {ACOMPANHANTE}{cpf do acompanhante}, esteve nesta clínica no dia {data}, das {hi} às {hf}, acompanhando {NOME} em atendimento odontológico.`
- **receituário:** delega a `textoReceita` (Task 3), com `Paciente: {nome}` e uma linha em branco antes.

Os nomes vão como estão no cadastro (sem caixa alta forçada; `{NOME}` acima é só marcação). Antes de fechar a task, abrir o [Anexo 6 do Manual do Prontuário do CFO](https://website.cfo.org.br/wp-content/uploads/2026/03/CFO_Manual_do_Prontuario_Ebook.pdf) e, se houver um modelo oficial diferente, ajustar os textos e os testes e anotar a mudança no commit.

- [ ] **Step 1: Escrever os testes.** Um por tipo, com o texto exato acima (paciente `Maria da Silva`, CPF `12345678900`, data `2026-12-04`):
  - afastamento com `dias: 1` usa `1 (um) dia`, e com 2 usa `2 (dois) dias`;
  - CID com `cidAutorizado: false` não aparece, e com `true` aparece;
  - paciente com `cpf: null` → `que Maria da Silva, esteve` sem `CPF`;
  - `validarDados`: `dias: 0` → `'Informe quantos dias de afastamento.'`; `horaFim <= horaInicio` → `'O horário de saída precisa ser depois do de chegada.'`; horário vazio → `'Informe os horários.'`; acompanhante sem nome → `'Informe o nome do acompanhante.'`; receituário sem item com medicamento → `'Inclua pelo menos um medicamento.'`; dados completos → `null`.

- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/documentos/textos.test.ts`. Esperado: FAIL.

- [ ] **Step 3: Implementar `montarTexto` e `validarDados`** em `textos.ts`.

- [ ] **Step 4: Rodar.** Esperado: PASS (inclui `tests/documentos/receitas.test.ts`).

- [ ] **Step 5: Commit.** `git commit -m "feat(documentos): textos de atestados e declarações"`

---

### Task 5: Acesso ao banco (listar e emitir)

**Files:**
- Create: `src/lib/documentos/repo.ts`
- Test: `tests/documentos/repo.test.ts` (com `tests/fakeSupabase.ts`, como nos testes de repositório existentes)

**Interfaces:**
- Consumes: `TipoDocumento`, `Cabecalho` (Task 2).
- Produces:
  ```ts
  export interface DocumentoEmitido { id: string; kind: TipoDocumento; title: string; body: string; header: Cabecalho; copies: 1 | 2; professional_id: string | null; created_at: string }
  export interface NovoDocumento { clinicId: string; patientId: string; professionalId: string; appointmentId: string | null; kind: TipoDocumento; title: string; body: string; header: Cabecalho; copies: 1 | 2 }
  export async function listarEmitidos(supabase: SupabaseClient, patientId: string): Promise<DocumentoEmitido[]>   // created_at desc
  export async function emitirDocumento(supabase: SupabaseClient, novo: NovoDocumento): Promise<{ ok: true; doc: DocumentoEmitido } | { ok: false; erro: string }>
  export function mensagemErroEmissao(message: string): string
  ```

- [ ] **Step 1: Escrever os testes.**
  - `mensagemErroEmissao('new row violates row-level security policy …')` → `'Você não tem permissão para emitir este documento em nome deste dentista.'`;
  - `'paciente_de_outra_clinica'` e `'profissional_de_outra_clinica'` → `'Dados de outra clínica. Recarregue a página e tente de novo.'`;
  - `'consulta_invalida'` → `'A consulta escolhida não é deste paciente.'`;
  - qualquer outra mensagem → `'Não foi possível emitir o documento. Tente novamente.'`;
  - `emitirDocumento` com o fake envia `clinic_id, patient_id, professional_id, appointment_id, kind, title, body, header, copies` e não envia `created_by`.

- [ ] **Step 2: Ver falhar, implementar, ver passar.** `npx vitest run tests/documentos/repo.test.ts`.

- [ ] **Step 3: Commit.** `git commit -m "feat(documentos): listar e emitir documentos"`

---

### Task 6: Folha impressa e modal de emissão

**Files:**
- Create: `src/components/documentos/FolhaDocumento.tsx`: a folha A4 (uma página por via)
- Create: `src/components/documentos/JanelaImpressao.tsx`: janela com a folha e os botões Imprimir e Fechar, usada depois de emitir e no Reimprimir
- Create: `src/components/documentos/ModalEmitirDocumento.tsx`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces:
  ```ts
  FolhaDocumento(props: { titulo: string; corpo: string; cabecalho: Cabecalho; vias: 1 | 2 })
  JanelaImpressao(props: { doc: Pick<DocumentoEmitido, 'title' | 'body' | 'header' | 'copies'>; onClose: () => void })
  ModalEmitirDocumento(props: {
    tipo: TipoDocumento
    paciente: { id: string; name: string; cpf: string | null }
    consultas: { id: string; start_time: string; end_time: string; status: string; professional_id: string }[]
    professionals: { id: string; name: string; cro: string | null; user_id?: string | null }[]
    clinicId: string
    onClose: () => void
    onEmitido: (doc: DocumentoEmitido) => void
  })
  ```

Comportamento (do spec, "Emitir (modal)"):
- **Dentista:** padrão = `dentistaTravado(...)`; senão `profissionalPadrao` de [novaEvolucao.ts](../../../src/lib/pacientes/novaEvolucao.ts). Quando travado, o select fica desabilitado.
- **Data:** padrão = hoje em São Paulo. Os horários vêm de `horarioDaConsulta(consultas, data)` e são recalculados quando a data muda, enquanto o usuário ainda não mexeu neles. O `appointmentId` gravado é o dessa consulta.
- **Cabeçalho:** buscar `clinics` (`name, address, phone`) uma vez. O campo **Cidade** vem preenchido com `cidadeDoEndereco` e é lembrado em `localStorage` com a chave `documentos:cidade:{clinicId}`. `header.local = localEData(cidade, data)`. `header.dentista.cro = formatarCro(prof.cro)`.
- **Prévia:** um textarea. Enquanto o usuário não editar, mostra `montarTexto(dados)`. Depois de editado, fica como ele deixou e aparece o botão "Refazer a partir do modelo".
- **Receituário:** lista de itens com adicionar e remover, e o botão "Inserir modelo" (oculto quando `MODELOS_RECEITA` está vazio). "Imprimir em 2 vias" fica marcado automaticamente quando algum item passa a ser antimicrobiano, até o usuário mexer na caixa.
- **Sem CRO:** com o dentista sem CRO, mostrar o aviso "Sem CRO: o documento sai só com o nome." e um link para `/configuracoes/profissionais`. O aviso não bloqueia.
- **"Emitir e imprimir":** desabilitado enquanto `validarDados` devolver mensagem (a mensagem aparece embaixo). Ao clicar, chama `emitirDocumento`. Em caso de erro, mostra a mensagem. Em caso de sucesso, chama `onEmitido(doc)`, abre a `JanelaImpressao` e dispara `window.print()`.
- **Folha:** CSS `@media print` no padrão do ModalExtratoComissao (esconder o resto da página). `@page { size: A4; margin: 2cm }`. Corpo com `white-space: pre-wrap`. A 2ª via começa em página nova (`break-before: page`), com "1ª via"/"2ª via" no rodapé. A linha do CRO só aparece quando há CRO. Telefone e endereço só aparecem quando preenchidos.

- [ ] **Step 1: Implementar os três componentes.**

- [ ] **Step 2: Lint e tipos.** `npm run lint` e `npx tsc --noEmit`. Esperado: sem erros novos.

- [ ] **Step 3: Commit.** `git commit -m "feat(documentos): modal de emissão e folha de impressão"`

---

### Task 7: Aba Documentos: emitir, listar e reimprimir

**Files:**
- Create: `src/components/paciente/SecaoDocumentosEmitidos.tsx`
- Modify: `src/components/paciente/TabDocumentos.tsx` (renderiza a seção acima dos arquivos)
- Modify: `src/app/(dashboard)/pacientes/[id]/page.tsx:594` (passar `paciente`, `appointments`, `professionals`)

**Interfaces:**
- Consumes: `tiposPermitidos`, `listarEmitidos`, `ModalEmitirDocumento`, `JanelaImpressao`, `usePode`/`useClinicStore`.
- Produces: `SecaoDocumentosEmitidos(props: { paciente: { id: string; name: string; cpf: string | null }; clinicId: string; consultas: ...; professionals: ... })`, com os mesmos tipos de `ModalEmitirDocumento`.

Comportamento:
- `tiposLer = tiposPermitidos(permissoes, 'read')` e `tiposEmitir = tiposPermitidos(permissoes, 'write')`. Com `tiposLer` vazio, a seção não é renderizada.
- O botão "Emitir documento" abre um menu só com `tiposEmitir` e fica oculto quando a lista está vazia (inclui clínica bloqueada, em que `write` vira `read`).
- A lista vem de `listarEmitidos` (a RLS já filtra por tipo). Cada linha mostra `ROTULO_TIPO`, a data `dd/MM/yyyy HH:mm` de São Paulo, o nome do dentista (pelo `professional_id` na lista de profissionais, ou "—") e o botão **Reimprimir**, que abre a `JanelaImpressao` com o registro.
- Depois de emitir, o documento novo entra no topo da lista sem recarregar.
- Estado vazio: "Nenhum documento emitido ainda."

- [ ] **Step 1: Implementar.**

- [ ] **Step 2: Conferir no navegador** (skill `run`, ou `npm run dev` com o `.env.local` copiado):
  - Dono emite os 5 tipos.
  - Atestado de afastamento: com CID e caixa desmarcada, o CID não sai; com a caixa marcada, sai.
  - Paciente com consulta hoje: horários preenchidos.
  - Receituário com amoxicilina: 2 vias marcadas, e a impressão sai em 2 páginas.
  - Dentista sem CRO: aviso no modal e folha sem a linha do CRO.
  - Reimprimir sai igual à primeira impressão.
  - Login de Recepcionista: só as declarações no menu e na lista.
  - Login de Dentista com profissional ligado: select travado.
  - Paciente com documento emitido: excluir paciente mostra "documentos emitidos".

- [ ] **Step 3: Lint e tipos.** `npm run lint && npx tsc --noEmit`. Esperado: sem erros novos.

- [ ] **Step 4: Commit.** `git commit -m "feat(documentos): emitir e reimprimir na aba Documentos"`

---

### Task 8: Manual de ajuda, revisão dos modelos de receita e verificação final

**Files:**
- Modify: `src/content/ajuda/pacientes.md` (seção "## Emitir atestados, declarações e receitas")
- Possível: `src/lib/documentos/receitas.ts` (ajustes da revisão, ou `MODELOS_RECEITA = []`)

- [ ] **Step 1: Escrever a seção do manual**, no tom das outras:
  - onde fica (aba Documentos > Emitir documento) e os 5 tipos;
  - quem pode emitir cada um;
  - o dentista travado no próprio nome;
  - o CID só com autorização do paciente;
  - as 2 vias para antibiótico;
  - que o documento não se edita nem se apaga (para corrigir, emite-se outro);
  - que a assinatura é à mão.

  Rodar `npx vitest run tests/ajuda`. Esperado: PASS.

- [ ] **Step 2: Revisão clínica.** Mandar ao dono a tabela `MODELOS_RECEITA` da Task 3 para um cirurgião-dentista conferir. Aplicar as correções. Se a aprovação não chegar antes do merge, trocar a lista por `[]` (o botão "Inserir modelo" some sozinho) e ajustar o teste que confere os antimicrobianos para aceitar a lista vazia.

- [ ] **Step 3: Verificação final.** `npm test`, `npm run test:rls`, `npm run lint` e `npm run build`. Esperado: tudo passa.

- [ ] **Step 4: Commit.** `git commit -m "docs(ajuda): emitir atestados, declarações e receitas"`

- [ ] **Step 5: Avisar o dono sobre o SQL.** `supabase/2026-12-04-documentos-clinicos.sql` precisa rodar na homologação e depois na produção, pelo SQL Editor, antes do deploy da tela. A branch `feat/etiquetas-consulta` também altera `schema.sql` e `run.mjs`: quem mesclar por último resolve o conflito mantendo os dois blocos.
