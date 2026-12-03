# Nova consulta mais rápida — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Campo Duração (Nova e Editar consulta), foco no Paciente ao abrir e cadastro de paciente novo (rápido e completo) sem sair da agenda.

**Architecture:** Funções puras de horário/duração em `src/lib/agenda/duracao.ts`; um `CampoDuracao` reutilizado nas duas janelas; o formulário de cadastro da tela de Pacientes vira componente compartilhado que devolve o paciente criado; a Nova consulta ganha atalho rápido e link, e avisa a agenda do paciente novo.

**Tech Stack:** Next.js 16, React 19, Supabase JS, Tailwind v4 (tokens do projeto), Vitest, Playwright (navegador).

**Spec:** docs/superpowers/specs/2026-12-03-nova-consulta-agilidade-design.md

## Global Constraints
- Branch `feat/nova-consulta-agil` a partir de `origin/develop`.
- Vitest pelo PowerShell. Textos em português, sem jargão.
- No navegador, criação de paciente simulada só no navegador de teste (`p.route` no POST de `/rest/v1/patients`), para não sujar o banco.

## Review Focus
- Fim antes do início (relógio): Duração não mostra valor negativo.
- Duração escolhida + botão de 15 min: fim acompanha; Fim mudado no relógio depois: volta à regra de hoje.
- Janela aberta pelo prontuário (paciente já escolhido): sem foco automático, sem atalho/link.
- Falha ao cadastrar (erro do banco): mensagem na janela, consulta não perde o que já foi preenchido.
- Usuário sem permissão de pacientes: nem atalho nem link.

---

### Task 1: Funções de duração

**Files:** Create `src/lib/agenda/duracao.ts`; Test `tests/agenda/duracao.test.ts`

**Interfaces — Produces:**
- `somarMinutos(hhmm: string, min: number): string` — mesmo resultado do `calcEndTime` atual para +30 (inclusive '23:45' → '24:15', comportamento existente).
- `minutosEntre(inicio: string, fim: string): number` — `fim − inicio` em minutos; 0 se fim ≤ início.
- `rotuloDuracao(min: number): string` — 15 → '15 min', 60 → '1h', 75 → '1h15', 70 → '1h10', 0 → '—'.
- `opcoesDuracao(atual: number): number[]` — `[15,30,45,60,75,90,120,150,180]` mais `atual` (se > 0 e fora da lista), em ordem.

- [ ] Testes com os valores acima; `somarMinutos('08:15', 60)` → '09:15'; `minutosEntre('09:00','08:30')` → 0; `opcoesDuracao(70)` contém 70 entre 60 e 75; `opcoesDuracao(30)` sem repetição.
- [ ] Rodar (PowerShell): falha por import inexistente.
- [ ] Implementar; rodar: passa. Commit.

### Task 2: Campo Duração nas duas janelas

**Files:** Create `src/components/agenda/CampoDuracao.tsx`; Modify `src/components/agenda/ModalNovaConsulta.tsx`, `src/components/agenda/ModalEditarConsulta.tsx`

**Interfaces — Consumes:** Task 1. **Produces:** `CampoDuracao({ minutos, onChange }: { minutos: number; onChange: (min: number) => void })` — `<select>` com rótulo "Duração", opções de `opcoesDuracao(minutos)`.

- [ ] Nas duas janelas: estado `duracaoEscolhida: number | null` (zera ao abrir). Escolher duração → `duracaoEscolhida = d`, `fim = somarMinutos(inicio, d)`. Mudar início (relógio ou botões de 15 min) → com `duracaoEscolhida`, `fim = somarMinutos(novo, d)`; sem, regra de hoje (Nova: +30; Editar: fim igual). Fim pelo relógio → `duracaoEscolhida = null`.
- [ ] `calcEndTime` da Nova consulta passa a usar `somarMinutos(start, 30)`.
- [ ] Grade de horários: `grid grid-cols-2 sm:grid-cols-4` com Data | Início | Duração | Fim.
- [ ] tsc; navegador: Nova consulta 12:00 → Duração "30 min"; escolher 1h → Fim 13:00; botão 12:15 → Fim 13:15; Fim no relógio não testado por automação (ClockPicker) — conferir Editar consulta: escolher 45 min → Fim = início + 45; celular 390px: duas linhas. Commit.

### Task 3: Foco no Paciente e paciente novo

**Files:** Create `src/components/paciente/FormCadastroPaciente.tsx`; Modify `src/app/(dashboard)/pacientes/page.tsx`, `src/components/agenda/ModalNovaConsulta.tsx`, `src/app/(dashboard)/agenda/page.tsx`, `src/app/(dashboard)/pacientes/[id]/page.tsx`, `src/content/ajuda/agenda.md`

**Interfaces — Produces:**
- `FormCadastroPaciente({ clinicId, inicial, onClose, onSaved }: { clinicId: string; inicial?: { name?: string; phone?: string }; onClose: () => void; onSaved: (p: Patient) => void })` — movido da tela de Pacientes, insert com `.select().single()`.
- Props novas em `ModalNovaConsulta`: `podeCadastrarPaciente?: boolean` (padrão false), `onPacienteCriado?: (p: Patient) => void`.

- [ ] Mover o formulário; tela de Pacientes usa o componente (comportamento igual).
- [ ] Foco: ao abrir, sem `initialPatientId` e com `(hover: hover) and (pointer: fine)`, focar o campo Paciente sem abrir a lista.
- [ ] Atalho: com `podeCadastrarPaciente` e busca com 2+ letras, último item da lista "+ Cadastrar "<texto>" como paciente novo" (aparece mesmo sem resultados). Clique → caixa logo abaixo do campo com Nome, Telefone, Cadastrar, Cancelar; insert `{ clinic_id, name, phone }` com `.select().single()`; sucesso → `onPacienteCriado(p)`, paciente escolhido, caixa fecha; erro → "Não foi possível cadastrar o paciente." na caixa.
- [ ] Link "Cadastrar paciente" à direita do rótulo (com permissão e sem paciente fixo) → `FormCadastroPaciente` com `inicial` = texto da busca e telefone da caixa rápida; `onSaved` → mesmo fluxo do sucesso.
- [ ] Agenda passa `podeCadastrarPaciente={usePode('pacientes','write')}` e `onPacienteCriado` que inclui o paciente em `patients` (ordem por nome); prontuário não passa (fica false).
- [ ] Ajuda da agenda: Duração, cursor no Paciente, atalho e link de paciente novo.
- [ ] tsc, eslint dos arquivos, suíte inteira; navegador (POST de pacientes simulado): foco no Paciente sem lista aberta; digitar "Zé Teste" → atalho → Cadastrar → paciente escolhido; link abre cadastro completo com nome preenchido; erro simulado (500) → mensagem; celular sem foco automático. Commit.
