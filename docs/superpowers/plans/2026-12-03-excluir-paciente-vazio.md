# Excluir paciente sem histórico — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quem escreve em Pacientes pode excluir, pela janela Editar paciente, um paciente que não tem nada registrado.

**Architecture:** Uma função no banco (`excluir_paciente`) confere permissão, procura registros em todas as tabelas que apontam para `patients` (lista lida do catálogo do Postgres) e só então apaga — tudo numa transação, com a linha do paciente travada. A tela chama a função por `rpc` e traduz a resposta numa mensagem.

**Tech Stack:** Postgres/Supabase (plpgsql), PGlite (testes de banco), Next.js 16, React 19, Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-03-excluir-paciente-vazio-design.md

## Global Constraints
- Branch `feat/nova-consulta-agil`. Vitest pelo PowerShell. Textos em português, sem jargão.
- SQL novo em `supabase/2026-12-03-excluir-paciente.sql` (cabeçalho "Como aplicar", pode rodar mais de uma vez) e a mesma função em `supabase/schema.sql`.
- A checagem não pode depender da RLS do usuário (função `SECURITY DEFINER SET search_path = public`).
- Navegador: a chamada `rpc/excluir_paciente` é simulada (`p.route`), o banco de desenvolvimento não recebe a função nem perde paciente.

## Review Focus
- Paciente com registro que o usuário não enxerga (evolução para recepcionista): não apaga.
- Usuário de outra clínica: resposta igual a "não encontrado", sem apagar nem revelar nada.
- Clínica bloqueada (só leitura): sem permissão.
- Corrida: consulta criada para o paciente enquanto ele é excluído — a trava da linha faz uma das duas esperar; nunca sobra consulta órfã (FK garante) nem paciente com histórico apagado.
- Erro de rede/banco na tela: mensagem, janela continua aberta, nada muda.

---

### Task 1: Função `excluir_paciente` no banco

**Files:** Create `supabase/2026-12-03-excluir-paciente.sql`; Modify `supabase/schema.sql` (perto das funções de acesso, depois de `clinicas_escrita`); Test `tests/supabase/excluir-paciente.test.ts`, cenário novo em `tests/integracao/rls/run.mjs`.

**Interfaces — Produces:** `public.excluir_paciente(p_id uuid) RETURNS jsonb`, `GRANT EXECUTE ... TO authenticated`, revogado de PUBLIC/anon. Respostas:
- `{"ok": true}`
- `{"ok": false, "motivo": "nao_encontrado"}` — paciente inexistente **ou** de clínica fora do vínculo do usuário.
- `{"ok": false, "motivo": "sem_permissao"}` — `public.nivel_efetivo(clinic_id, 'pacientes') <> 'write'`.
- `{"ok": false, "motivo": "tem_historico", "tabelas": ["appointments", ...]}` — nomes das tabelas com registro, em ordem alfabética.

Corpo: `SELECT clinic_id ... FROM patients WHERE id = p_id AND clinic_id IN (SELECT public.user_clinic_ids()) FOR UPDATE`; percorre `pg_constraint` (`contype = 'f'`, `confrelid = 'public.patients'::regclass`, uma coluna) com `EXISTS` dinâmico (`format('%I.%I', '%I')`); apaga se a lista ficar vazia.

- [ ] Teste estático (`tests/supabase/excluir-paciente.test.ts`, `describe.each` nos dois arquivos): contém `CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id UUID)`, `SECURITY DEFINER SET search_path = public`, `FOR UPDATE`, `confrelid = 'public.patients'::regclass`, `nivel_efetivo`, `GRANT EXECUTE ON FUNCTION public.excluir_paciente(uuid) TO authenticated`; função idêntica nos dois arquivos.
- [ ] Cenário PGlite "Excluir paciente (banco novo + arquivo 2x)": `schema.sql` + arquivo novo 2x; Dono A, Recepcionista, Só estoque na clínica A; Dono B.
  - Recepcionista exclui paciente vazio → `{ok:true}` e a linha some.
  - Paciente só com evolução (Recepcionista não lê) → `tem_historico` com `["evolutions"]`, paciente continua.
  - Paciente com consulta e pagamento → `tabelas` = `["appointments","payments"]`.
  - Paciente só com conversa (FK SET NULL) → `tem_historico` `["conversations"]`.
  - Só estoque → `sem_permissao`; Dono B em paciente da A → `nao_encontrado`; id inexistente → `nao_encontrado`.
- [ ] Rodar ambos: falham (arquivo inexistente). Implementar. Rodar: passam. `npm run test:rls` inteiro sem FALHA. Commit.

### Task 2: Excluir na janela Editar paciente

**Files:** Create `src/lib/pacientes/exclusao.ts`; Test `tests/pacientes/exclusao.test.ts`; Modify `src/components/paciente/ModalEditarPaciente.tsx`, `src/app/(dashboard)/pacientes/[id]/page.tsx`, `src/content/ajuda/pacientes.md`.

**Interfaces — Consumes:** Task 1. **Produces:**
- `type RespostaExclusao = { ok: true } | { ok: false; motivo: 'nao_encontrado' | 'sem_permissao' | 'tem_historico'; tabelas?: string[] }`
- `mensagemExclusao(r: RespostaExclusao): string | null` — null quando ok.
- Prop nova `onExcluido?: () => void` em `ModalEditarPaciente`.

- [ ] Testes de `mensagemExclusao`: `tem_historico` com `['appointments','payments']` → contém "consultas" e "pagamentos" e "Use o cadastro"; tabela desconhecida → "outros registros"; `sem_permissao` → contém "permissão"; `nao_encontrado` → contém "não foi encontrado"; `{ok:true}` → null. Rótulos: appointments consultas, evolutions evoluções, anamneses anamneses, treatments tratamentos, budgets orçamentos, payments pagamentos, documents documentos, insurance_guides guias de convênio, prosthetics próteses, messages mensagens de WhatsApp, conversations conversas de WhatsApp, payment_customers cadastro de cobrança, legacy_payments pagamentos importados, import_links dados importados.
- [ ] Rodar: falha. Implementar. Passa.
- [ ] Janela: com `!novo && usePode('pacientes','write') && onExcluido`, link "Excluir paciente" à esquerda do rodapé (cor de alerta). Clique → rodapé troca por "Excluir {nome}? Isso não pode ser desfeito." + Cancelar + Excluir. Excluir → `supabase.rpc('excluir_paciente', { p_id })`; erro da chamada → "Não foi possível excluir agora. Tente de novo."; resposta não ok → `mensagemExclusao`; ok → `onExcluido()`.
- [ ] Ficha do paciente passa `onExcluido={() => router.push('/pacientes')}`.
- [ ] Ajuda de Pacientes: quando dá para excluir e por quê.
- [ ] tsc, eslint dos arquivos, suíte; navegador com `rpc` simulada: link aparece na edição e não no cadastro; confirmação; ok → lista de Pacientes; `tem_historico` → mensagem e janela aberta; 500 → mensagem. Commit.
