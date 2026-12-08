# Finalidade e linha de "Ciente" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Atestados e declarações passam a ter uma finalidade obrigatória no lugar de "para os devidos fins" e uma linha de "Ciente" opcional na folha impressa.

**Architecture:**
- A finalidade é um complemento de texto que entra em `DadosDocumento` e é montado por `montarTexto`. Ela fica gravada no `body`.
- O rótulo da linha de "Ciente" vai em `Cabecalho.ciente`, gravado no `header` jsonb, e a `FolhaDocumento` desenha a linha a partir dele.
- Não há SQL novo.

**Tech Stack:** Next.js (App Router, client components), TypeScript, Tailwind, vitest (`tests/**/*.test.ts`, só `.ts`, sem testes de componente).

**Spec:** `docs/superpowers/specs/2026-12-04-documentos-finalidade-ciente-design.md`

## Global Constraints

- **Escopo:** só os 4 tipos `atestado_afastamento`, `atestado_periodo`, `declaracao_comparecimento` e `declaracao_acompanhante`. O receituário não muda.
- **Opções de finalidade:** Trabalhistas → `fins trabalhistas`, Escolares → `fins escolares`, Outra → o texto digitado, aparado, que completa "para …". Não existe opção "para os devidos fins".
- **Estado inicial:** o modal abre sem opção marcada.
- **Mensagens:** "Escolha a finalidade." quando não há opção. "Descreva a finalidade." quando a opção é Outra e o texto está vazio.
- **Linha de "Ciente":** a caixa "Incluir linha de Ciente" vem marcada. O rótulo é "Acompanhante" em `declaracao_acompanhante` e "Paciente ou responsável" nos outros 3 tipos.
- **Gravação:** `header.ciente` recebe o rótulo ou `null`. Documentos sem esse campo (os antigos) não mostram a linha.
- **Copy:** português do Brasil e cores pelos tokens da interface. A folha impressa pode usar preto e cinza.

## Review Focus

- **Texto editado antes da finalidade:** se a pessoa edita o texto antes de escolher a finalidade, o marcador `[escolha a finalidade]` fica no texto editado. A emissão precisa continuar bloqueada com "Escolha a finalidade." (Task 1 cria o teste de `textoIncompleto`; Task 3 usa).
- **"Outra" só com espaços:** precisa ser tratado como vazio (teste na Task 1).
- **Troca de tipo:** ao trocar de atestado para receituário, nem a finalidade nem o "Ciente" podem vazar para o receituário. Nesse caso `rotuloCiente('receituario')` devolve `null` (teste na Task 1).
- **Reimpressão de documento antigo:** um `header` sem `ciente` não pode quebrar a folha (Task 2: `cabecalho?.ciente ?? null`).
- **Espaço na página:** a linha de "Ciente" não pode empurrar a folha para uma 2ª página no atestado com CID. O espaçamento fica compacto (Task 2, conferência visual).

---

### Task 1: Finalidade e rótulo do "Ciente" no módulo de textos

**Files:**
- Modify: `src/lib/documentos/textos.ts`
- Test: `tests/documentos/textos.test.ts`

**Interfaces:**
- Produces:
  - `export type OpcaoFinalidade = 'trabalhistas' | 'escolares' | 'outra'`
  - `export function finalidadeTexto(opcao: OpcaoFinalidade | null, outra: string): string`: devolve `'fins trabalhistas'`, `'fins escolares'`, `outra.trim()` ou `''` quando a opção é null.
  - `export const MARCADOR_FINALIDADE = '[escolha a finalidade]'`
  - `export function textoIncompleto(texto: string): boolean`: indica se o texto contém o marcador.
  - `export function rotuloCiente(tipo: TipoDocumento): string | null`
  - `DadosDocumento`: os 4 tipos ganham `finalidade: string`, o complemento já pronto.
  - `validarDados`: se a finalidade aparada estiver vazia nos 4 tipos, devolve `'Escolha a finalidade.'`. Essa checagem vem antes das demais do tipo.

- [ ] **Step 1: Atualizar os testes.** As fábricas `afast`, `periodo`, `comp` e `acomp` ganham `finalidade: 'fins escolares'`. As 4 frases esperadas trocam "para os devidos fins" por "para fins escolares". Novos testes:
  - `finalidadeTexto('trabalhistas', '')` → `'fins trabalhistas'`; `finalidadeTexto('escolares', 'x')` → `'fins escolares'`; `finalidadeTexto('outra', '  fins de concurso público ')` → `'fins de concurso público'`; `finalidadeTexto(null, 'x')` → `''`; `finalidadeTexto('outra', '   ')` → `''`.
  - `montarTexto(comp({ finalidade: '' }))` começa com `'Declaro, para [escolha a finalidade], que'`, e `textoIncompleto` desse texto é `true`. `textoIncompleto` do texto com `'fins escolares'` é `false`.
  - `validarDados(afast({ finalidade: '' }))` → `'Escolha a finalidade.'`, e o mesmo para `periodo`, `comp` e `acomp`. `validarDados(receita())` não fala de finalidade.
  - `rotuloCiente('declaracao_acompanhante')` → `'Acompanhante'`. Para os outros 3 tipos → `'Paciente ou responsável'`. `rotuloCiente('receituario')` → `null`.
- [ ] **Step 2:** `npx vitest run tests/documentos/textos.test.ts` → FAIL.
- [ ] **Step 3: Implementar em `textos.ts`.** Nos 4 textos, `para os devidos fins` vira `para ${d.finalidade.trim() || MARCADOR_FINALIDADE}`. A mensagem "Descreva a finalidade." para Outra vazia fica no modal (Task 3), porque `validarDados` só recebe o complemento.
- [ ] **Step 4:** `npx vitest run tests/documentos` → PASS. `npx tsc --noEmit` só pode acusar o modal, que a Task 3 corrige.
- [ ] **Step 5:** Commit `feat(documentos): finalidade obrigatória nos atestados e declarações`.

### Task 2: Linha de "Ciente" na folha

**Files:**
- Modify: `src/lib/documentos/tipos.ts`: `Cabecalho` ganha `ciente?: string | null`, com o comentário "rótulo da linha de Ciente; ausente nos documentos antigos".
- Modify: `src/components/documentos/FolhaDocumento.tsx`

**Interfaces:**
- Consumes: `Cabecalho.ciente`.

- [ ] **Step 1: Desenhar a linha.** Em `FolhaDocumento`, ler `const ciente = cabecalho?.ciente ?? null`. Quando houver rótulo, desenhar a linha logo depois do bloco da assinatura do dentista, alinhada à esquerda, com `mt-12`:
  - linha 1: `Ciente:` seguido de um traço de assinatura (`border-b border-black`, `w-72`);
  - linha 2: o rótulo em `text-sm`, alinhado sob o traço.
  - O espaçamento de cima da assinatura do dentista não muda.
- [ ] **Step 2:** `npx tsc --noEmit` sem erros novos nesses arquivos. `npx vitest run tests/documentos` → PASS.
- [ ] **Step 3:** Commit `feat(documentos): linha de Ciente na folha impressa`.

### Task 3: Modal, gravação e ajuda

**Files:**
- Modify: `src/components/documentos/ModalEmitirDocumento.tsx`
- Modify: `src/content/ajuda/pacientes.md`, na seção de emissão (linhas 105–125)

**Interfaces:**
- Consumes: `OpcaoFinalidade`, `finalidadeTexto`, `textoIncompleto` e `rotuloCiente` (Task 1); `Cabecalho.ciente` (Task 2).

- [ ] **Step 1: Estado e dados.**
  - Novos estados: `opcaoFinalidade: OpcaoFinalidade | null` (null no início), `finalidadeOutra: string` e `incluirCiente: boolean` (true no início).
  - Os 4 tipos recebem `finalidade: finalidadeTexto(opcaoFinalidade, finalidadeOutra)` em `dados`.
  - Em `faltando`, logo depois de `validarDados(dados)`:
    - se `tipo !== 'receituario'`, `opcaoFinalidade === 'outra'` e `finalidadeOutra.trim()` estiver vazio → `'Descreva a finalidade.'`. Essa checagem vem antes de `validarDados`, para que a mensagem específica apareça;
    - se `tipo !== 'receituario'` e `textoIncompleto(texto)` → `'Escolha a finalidade.'`.
- [ ] **Step 2: Formulário.**
  - Para os 4 tipos, mostrar o campo "Finalidade" com um `<select>`: placeholder "Escolha…" com valor vazio, depois Trabalhistas, Escolares e Outra.
  - Com Outra, aparece um `<input>` com prefixo visual "para" e placeholder "fins de concurso público".
  - Para os 4 tipos, mostrar a caixa "Incluir linha de Ciente", seguindo o padrão do checkbox do CID.
  - Os estilos (`label`, `input`) são os já usados no arquivo.
- [ ] **Step 3: Gravação.** Em `emitir()`, o `header` ganha `ciente: incluirCiente ? rotuloCiente(tipo) : null`. Para o receituário, `rotuloCiente` já devolve null.
- [ ] **Step 4: Ajuda.** Na seção de emissão de `pacientes.md`, explicar:
  - a finalidade é obrigatória nos atestados e declarações (Trabalhistas, Escolares ou Outra);
  - a linha de "Ciente" sai para o paciente ou responsável assinar (o acompanhante, na declaração de acompanhante) e pode ser desmarcada.
- [ ] **Step 5:** `npx vitest run` → tudo passa (inclui `tests/ajuda`). `npx tsc --noEmit` sem erros. `npm run build` ok.
- [ ] **Step 6:** Conferir no navegador (`npm run dev`):
  - os 4 tipos exigem a finalidade;
  - Outra vazia mostra "Descreva a finalidade.";
  - a folha sai com a linha de "Ciente" e sem ela quando a caixa é desmarcada;
  - um documento antigo reimprime sem a linha;
  - o atestado com CID cabe em 1 página.
- [ ] **Step 7:** Commit `feat(documentos): finalidade e Ciente no modal de emissão`.
