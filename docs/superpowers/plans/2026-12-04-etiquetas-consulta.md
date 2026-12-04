# Etiquetas na consulta — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Etiquetas (nome + cor) por clínica, várias por consulta, mostradas no bloco e no card da agenda, com filtro, lista das próximas consultas por etiqueta, tela em Configurações, etiquetas padrão e conversão das etiquetas do Codental.

**Architecture:**
- **Banco:** tabela `appointment_tags` e coluna `appointments.tag_ids UUID[]`, gravada no mesmo insert/update da consulta.
- **Integridade:** um gatilho garante a integridade (mesma clínica, sem repetidos, no máximo 10).
- **Funções do banco:** funções SECURITY DEFINER cuidam de excluir etiqueta, contar uso, criar as padrão e converter as do Codental.
- **Telas:** a lógica pura fica em `src/lib/agenda/etiquetas.ts`, o acesso a dados em `src/lib/agenda/etiquetas-dados.ts`, e as telas em componentes próprios, porque `agenda/page.tsx` já tem cerca de 960 linhas.

**Tech Stack:** Next.js 16 (ler `node_modules/next/dist/docs/` antes de API nova), React 19, Tailwind v4 com tokens, Supabase/Postgres com RLS de cargos, FullCalendar 6, Vitest (rodar pelo PowerShell), harness PGlite `npm run test:rls`, Playwright (scripts no scratchpad).

**Spec:** `docs/superpowers/specs/2026-12-04-etiquetas-consulta-design.md`

## Global Constraints

- **Cardinalidade:** várias etiquetas por consulta, **no máximo 10**. Nome com 1 a 30 caracteres depois do trim, único por clínica sem diferenciar maiúsculas, minúsculas e espaços.
- **Paleta fixa de 8 chaves:** `vermelho`, `laranja`, `ouro`, `verde`, `azul`, `roxo`, `rosa`, `grafite`.
  - O banco guarda a **chave** (CHECK).
  - O hex fica só em `PALETA_ETIQUETAS` no front, e é ajustável sem migração.
- **Etiquetas padrão, nesta ordem:**
  - Cirurgia/vermelho
  - Urgência/rosa
  - Encaixe/laranja
  - Primeira consulta/azul
  - Retorno/verde
  - Ligar/roxo
  - Prótese/ouro
- **Bloco da agenda:** até 3 marquinhas no canto superior direito, depois "+N". Ordem alfabética pelo nome (`localeCompare` pt-BR).
- **Permissões:**
  - Ler: `agenda`, `pacientes`, `prontuario` ou `configuracoes`.
  - Gerenciar etiquetas (criar, renomear, cor, excluir): escrita em `agenda` **ou** `configuracoes`.
  - Marcar etiqueta numa consulta: escrita em `agenda`, pela policy atual de `appointments`.
- **Lista por etiqueta:** de hoje (fuso da clínica) em diante, sem `cancelled`, por `start_time`, páginas de 50, respeitando o filtro de profissional.
  - Lista vazia: "Nenhuma consulta com {nome} daqui para frente."
- **Filtro:** uma etiqueta por vez ("Todas" ou uma), combinado (E) com o profissional. O Painel do dia **não** segue o filtro de etiqueta. O seletor só aparece se a clínica tem etiquetas.
- **Confirmação de excluir:** "Excluir {nome}? Ela sai de {n} consultas." Com n = 0: "Excluir {nome}? Nenhuma consulta usa esta etiqueta." A contagem inclui todas as situações.
- **Conversão Codental:**
  - Lê a linha `Etiquetas: …` (formato de `rotulo()` em `mapear.mjs`) de consultas da clínica com `created_at` até o fim do dia informado.
  - Nome cortado em 30 caracteres; acima de 10, fica com as 10 primeiras e o resto vai para o relatório.
  - Nunca dá erro por etiqueta; idempotente; **não altera `notes`**.
- **Um arquivo SQL:** `supabase/2026-12-04-etiquetas-consulta.sql`, idempotente, refletido em `supabase/schema.sql` (funções idênticas nos dois).
- **Dados reais:** o repositório é público. Nenhum dado de clínica real em código, teste, doc ou commit; não ler a pasta do export (`<pasta-do-export>`) além do passo 2.1, que só imprime o separador.
- **SQL no banco:** só o dono roda, à mão (homologação antes do merge na develop, produção antes do merge na main). Conversão na produção só com autorização explícita.

## Review Focus

1. **Excluir etiqueta e tela aberta:** uma etiqueta excluída enquanto outra tela tem a consulta aberta. Salvar com o id antigo em `tag_ids` deve **não falhar**: o gatilho descarta silenciosamente ids que não existem mais na clínica, em vez de rejeitar. Rejeita só id de **outra** clínica. Teste no Task 1.
2. **Bloco curto (30 min) com nome longo e 3 marquinhas mais "+N":** o nome não passa por baixo das marquinhas. Conferido no Playwright do Task 6.
3. **Filtro de etiqueta ativo e etiqueta excluída:** o filtro volta para "Todas", sem agenda vazia "presa". Teste em `filtroValido` no Task 3.
4. **Criar etiqueta com nome que já existe** (diferença só de maiúsculas ou espaços) pela Nova consulta: mostra "Já existe uma etiqueta com esse nome" e marca a existente, sem erro genérico. Teste em `etiquetas-dados` no Task 4.
5. **Conversão com linha "Etiquetas:" vazia, com espaços e separadores repetidos ("A,, B ,")** gera só A e B. Teste no Task 2.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/2026-12-04-etiquetas-consulta.sql` (novo) + `supabase/schema.sql` | tabela, coluna, índices, gatilho, RLS, funções |
| `tests/supabase/etiquetas-consulta.test.ts` (novo) | checagens estáticas do SQL |
| `tests/integracao/rls/run.mjs` | cenários no PGlite |
| `src/lib/agenda/etiquetas.ts` (novo) | tipos, paleta, padrões, regras puras |
| `src/lib/agenda/etiquetas-dados.ts` (novo) | leitura e escrita no Supabase |
| `src/components/agenda/CampoEtiquetas.tsx` (novo) | escolher e criar etiquetas na Nova/Editar consulta |
| `src/components/agenda/MarcasEtiquetas.tsx` (novo) | marquinhas do bloco e chips do card |
| `src/components/agenda/FiltroEtiqueta.tsx` (novo) | seletor de etiqueta + botão Ver lista |
| `src/components/agenda/ListaEtiqueta.tsx` (novo) | lista das próximas consultas com a etiqueta |
| `src/app/(dashboard)/configuracoes/etiquetas/page.tsx` (novo) | tela de gestão |
| `scripts/importar-codental/gravar.mjs`, `README.md` | conversão nas próximas importações |
| `src/content/ajuda/agenda.md`, `src/content/ajuda/config-etiquetas.md` (novo), `src/content/ajuda/indice.ts` | ajuda |

---

### Task 1: Banco — tabela, coluna, gatilho, RLS, excluir/contar, padrões

**Files:**
- Create: `supabase/2026-12-04-etiquetas-consulta.sql`
- Modify: `supabase/schema.sql`:
  - tabela e coluna depois do bloco de `laboratories`;
  - `'appointment_tags'` na lista de tabelas com RLS (por volta da linha 5175);
  - policies junto das de `laboratories` (por volta da 5423);
  - `PERFORM public.seed_appointment_tags(v_clinica);` em `criar_clinica_cadastro`, ao lado de `seed_message_settings`.
- Test: `tests/supabase/etiquetas-consulta.test.ts`, `tests/integracao/rls/run.mjs`

**Interfaces:**
- Produces (banco):
  - `appointment_tags(id UUID PK, clinic_id UUID NOT NULL → clinics ON DELETE CASCADE, name TEXT NOT NULL, color TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`
  - índice único `appointment_tags_clinic_name_uidx (clinic_id, lower(btrim(name)))`
  - CHECK `char_length(btrim(name)) BETWEEN 1 AND 30`
  - CHECK `color IN ('vermelho','laranja','ouro','verde','azul','roxo','rosa','grafite')`
  - `appointments.tag_ids UUID[] NOT NULL DEFAULT '{}'`
  - `CREATE INDEX appointments_tag_ids_gin ON appointments USING GIN (tag_ids)`
  - gatilho `appointments_tag_ids_check` BEFORE INSERT OR UPDATE OF tag_ids, função `public.normalizar_tag_ids()`:
    - remove repetidos, mantendo a ordem;
    - descarta ids inexistentes;
    - `RAISE EXCEPTION 'etiqueta_de_outra_clinica'` para id de outra clínica;
    - `RAISE EXCEPTION 'etiquetas_demais'` acima de 10.
  - `public.excluir_etiqueta(p_id UUID) RETURNS JSONB`:
    - `{ok:true, consultas:n}`, ou `{ok:false, motivo:'nao_encontrado'|'sem_permissao'}`;
    - SECURITY DEFINER;
    - a etiqueta precisa estar em `user_clinic_ids()`, senão `nao_encontrado`;
    - exige `nivel_efetivo(clinic,'agenda')='write'` OU `nivel_efetivo(clinic,'configuracoes')='write'`, senão `sem_permissao`;
    - faz `array_remove` em `appointments.tag_ids` da clínica, depois o DELETE.
  - `public.contar_uso_etiqueta(p_id UUID) RETURNS INT`: mesma checagem de acesso de leitura (etiqueta em `user_clinic_ids()`), senão `NULL`; conta todas as situações.
  - `public.seed_appointment_tags(p_clinic UUID) RETURNS VOID`: insere as 7 padrões com `ON CONFLICT DO NOTHING`. GRANT só para `service_role`, como `seed_message_settings`.
  - Fim do arquivo: `PERFORM public.seed_appointment_tags(id) FROM clinics` (num `DO`) e a versão nova de `criar_clinica_cadastro`.
  - RLS:
    - `appointment_tags_ler`: SELECT com `clinicas_leitura(ARRAY['agenda','pacientes','prontuario','configuracoes'])`.
    - `_inserir` e `_alterar`: `clinicas_escrita(ARRAY['agenda','configuracoes'])`.
    - **Sem policy de DELETE.**
  - REVOKE e GRANT: `excluir_etiqueta` e `contar_uso_etiqueta` com EXECUTE para `authenticated`; `normalizar_tag_ids` sem EXECUTE para ninguém.

- [ ] **Step 1: Escrever `tests/supabase/etiquetas-consulta.test.ts`** no estilo de `tests/supabase/excluir-paciente.test.ts` (`describe.each([ARQUIVO, 'schema.sql'])`), com estes testes:
  - `tabela e coluna`: contém `CREATE TABLE IF NOT EXISTS appointment_tags`, `ADD COLUMN IF NOT EXISTS tag_ids UUID[] NOT NULL DEFAULT '{}'`, `USING GIN (tag_ids)` e a lista exata das 8 cores no CHECK.
  - `funções idênticas no arquivo e no schema`: para `normalizar_tag_ids`, `excluir_etiqueta`, `contar_uso_etiqueta`, `seed_appointment_tags`, o texto de `funcao(sql, nome)` é igual nos dois arquivos.
  - `excluir e contar rodam como definer`: `SECURITY DEFINER SET search_path = public` em `excluir_etiqueta`, `contar_uso_etiqueta` e `seed_appointment_tags`.
  - `sem DELETE direto`: não contém `ON appointment_tags FOR DELETE`.
  - `padrões`: `seed_appointment_tags` contém, nesta ordem, `'Cirurgia', 'vermelho'`, `'Urgência', 'rosa'`, `'Encaixe', 'laranja'`, `'Primeira consulta', 'azul'`, `'Retorno', 'verde'`, `'Ligar', 'roxo'`, `'Prótese', 'ouro'`, e `ON CONFLICT DO NOTHING`.
  - `cadastro cria as padrões`: `funcao(sql,'criar_clinica_cadastro')` contém `PERFORM public.seed_appointment_tags(v_clinica)`.

- [ ] **Step 2: Rodar e ver falhar.** Run: `npx vitest run tests/supabase/etiquetas-consulta.test.ts`. Expected: FAIL (arquivo inexistente).

- [ ] **Step 3: Escrever o SQL** (arquivo + `schema.sql`) conforme Interfaces. Cabeçalho do arquivo: o que faz, que é idempotente, que deve ser rodado na homologação e depois na produção.

- [ ] **Step 4: Rodar e ver passar.** Run: o mesmo comando. Expected: PASS.

- [ ] **Step 5: Cenários no `tests/integracao/rls/run.mjs`.** Constante `ETIQUETAS = ler(path.join(REPO, 'supabase/2026-12-04-etiquetas-consulta.sql'))`, e um cenário `Etiquetas (banco novo + arquivo 2x)` no molde do "Excluir paciente sem histórico". Use `novoBanco(SCHEMA_NOVO)`, `rodar(db, ETIQUETAS)` duas vezes, dois donos (A e B), uma Recepcionista e um cargo `{ configuracoes: 'write' }` e outro `{ estoque: 'read' }`. Cada `confere`:
  - clínica criada pelo cadastro tem as 7 padrões; rodar o arquivo de novo não duplica (`count = 7`);
  - Recepcionista cria, renomeia e marca etiqueta numa consulta;
  - cargo só `configuracoes` cria etiqueta, mas **não** consegue alterar `tag_ids` da consulta (UPDATE afeta 0 linhas);
  - cargo `estoque` não vê etiquetas (SELECT 0) e `excluir_etiqueta` → `sem_permissao`;
  - dono B: SELECT 0, `excluir_etiqueta` → `nao_encontrado`, `contar_uso_etiqueta` → NULL;
  - `tag_ids` com etiqueta da clínica B → erro contendo `etiqueta_de_outra_clinica` (`esperaErro`);
  - `tag_ids` com id inexistente e repetido → salva só a etiqueta válida, uma vez **(Review Focus 1)**;
  - 11 etiquetas → erro `etiquetas_demais`;
  - nome `'  cirurgia '` duplicado → erro de unicidade; nome com 31 caracteres → erro de CHECK;
  - `contar_uso_etiqueta` conta consulta cancelada também; `excluir_etiqueta` devolve `{ok:true, consultas:2}` e as consultas ficam sem o id;
  - DELETE direto em `appointment_tags` apaga 0 linhas; anon não lê.

- [ ] **Step 6: Rodar.** Run: `npm run test:rls`. Expected: todos os `ok`, nenhuma `FALHA`.

- [ ] **Step 7: Commit.** `git add supabase/ tests/supabase/etiquetas-consulta.test.ts tests/integracao/rls/run.mjs` e `git commit -m "feat(etiquetas): tabela, coluna tag_ids, gatilho, RLS e funções de etiquetas"`

---

### Task 2: Conversão das etiquetas do Codental

**Files:**
- Modify: `supabase/2026-12-04-etiquetas-consulta.sql`, `supabase/schema.sql` (mesma função nos dois)
- Modify: `scripts/importar-codental/gravar.mjs` (dentro da transação de `gravarPlano`, depois de gravar as consultas, antes do COMMIT), `scripts/importar-codental/README.md`
- Test: `tests/supabase/etiquetas-consulta.test.ts`, `tests/integracao/rls/run.mjs`

**Interfaces:**
- Consumes: `appointment_tags`, `tag_ids` e o gatilho do Task 1.
- Produces: `public.converter_etiquetas_codental(p_clinic UUID, p_ate DATE, p_sep TEXT DEFAULT ',') RETURNS JSONB`:
  - Retorno: `{consultas:n, etiquetas_criadas:n, cortadas:[nomes], sobras:[{consulta:id, etiquetas:[...]}]}`.
  - SECURITY DEFINER; EXECUTE **só** para `service_role` (roda no SQL Editor ou no importador).
  - **Passos:**
    1. Seleciona as consultas da clínica com `created_at < (p_ate + 1)` cuja `notes` tem uma linha `^Etiquetas: (.+)$`, com flag de várias linhas.
    2. Separa por `p_sep`, faz trim e descarta vazios.
    3. Corta cada nome em 30 caracteres.
    4. Busca a etiqueta por `lower(btrim(name))`, ou cria uma, com cor rodando pela paleta na ordem das 8 chaves, a partir das cores ainda não usadas na clínica.
    5. Junta aos `tag_ids` existentes sem repetir; acima de 10, fica com as 10 primeiras e registra a sobra.
  - Não toca em `notes`.

- [ ] **Step 2.1: Conferir o separador real** (só local, sem copiar nada). Rodar um comando que leia a coluna `Etiquetas` do export em `<pasta-do-export>` e imprima **apenas** quais caracteres não alfanuméricos aparecem entre etiquetas e o maior comprimento, por exemplo `separadores: {",": 12}  maior: 18`. Nenhum nome no terminal, no ledger ou em commit. Se o separador não for `,`, usar o real como padrão em `gravar.mjs` e no README. Registrar no ledger só o separador e o maior comprimento.

- [ ] **Step 2.2: Teste estático.** Em `etiquetas-consulta.test.ts`, `converter_etiquetas_codental` igual nos dois arquivos; `GRANT EXECUTE ... TO service_role` e sem `TO authenticated`; o corpo não contém `SET notes` nem `notes =`.

- [ ] **Step 2.3: Cenário PGlite** `Conversão Codental (2x)`, com consultas fictícias de notas `'Obs\nEtiquetas: Cirurgia, Ligar'`, `'Etiquetas: cirurgia'`, `'Etiquetas: A,, B ,'`, `'Etiquetas: '`, uma com 12 nomes, uma com nome de 40 caracteres e uma com `created_at` depois de `p_ate`. Cada `confere`:
  - "Cirurgia" padrão reaproveitada (sem nova "cirurgia");
  - A e B criadas, linha vazia ignorada **(Review Focus 5)**;
  - nome de 40 caracteres cortado e listado em `cortadas`;
  - 12 nomes → 10 em `tag_ids`, 2 em `sobras`;
  - consulta posterior a `p_ate` intocada;
  - `notes` idênticas antes e depois;
  - segunda execução: mesmos `tag_ids`, `etiquetas_criadas = 0`.

- [ ] **Step 2.4: Rodar e ver falhar, implementar, rodar e ver passar.** `npx vitest run tests/supabase/etiquetas-consulta.test.ts` e `npm run test:rls`.

- [ ] **Step 2.5: Importador.** Em `gravarPlano`, depois das consultas: `SELECT public.converter_etiquetas_codental($1, (now() AT TIME ZONE 'America/Sao_Paulo')::date, $2)`, com o separador do 2.1, e o JSON vai para o relatório (`relatorio.mjs`, seção "Etiquetas").
  - No README: seção "Etiquetas", com a chamada manual para clínicas já importadas, `p_ate` = dia da importação.
  - A clínica da produção foi importada em 2026-11-23; isso fica só no ledger e no PR, não no repositório.
  - Ajustar `tests/importar-codental/*` que simulam a transação, se quebrarem.

- [ ] **Step 2.6: Commit.** `git commit -m "feat(etiquetas): conversão das etiquetas importadas do Codental"`

---

### Task 3: Regras puras das etiquetas

**Files:**
- Create: `src/lib/agenda/etiquetas.ts`
- Modify: `src/types/index.ts` (`Appointment.tag_ids?: string[]`)
- Test: `tests/agenda/etiquetas.test.ts`

**Interfaces:**
- Produces:
  - `type CorEtiqueta = 'vermelho'|'laranja'|'ouro'|'verde'|'azul'|'roxo'|'rosa'|'grafite'`
  - `interface Etiqueta { id: string; clinic_id: string; name: string; color: CorEtiqueta }`
  - `PALETA_ETIQUETAS: Record<CorEtiqueta, { hex: string; nome: string }>`. Os nomes são: Vermelho, Laranja, Amarelo-ouro, Verde, Azul, Roxo, Rosa, Grafite. Os hex ficam com o construtor; conferir no Task 6.
  - `CORES_ETIQUETA: CorEtiqueta[]`: as 8, na ordem acima.
  - `ETIQUETAS_PADRAO: { name: string; color: CorEtiqueta }[]`: as 7 da Global Constraints.
  - `MAX_ETIQUETAS = 10`, `MAX_NOME_ETIQUETA = 30`
  - `etiquetasDaConsulta(apt: Pick<Appointment,'tag_ids'>, porId: Map<string, Etiqueta>): Etiqueta[]`: ignora ids desconhecidos e ordena por `name.localeCompare(_, 'pt-BR')`.
  - `marcasDoBloco(lista: Etiqueta[]): { visiveis: Etiqueta[]; resto: number }`: até 3.
  - `filtrarPorEtiqueta<T extends Pick<Appointment,'tag_ids'>>(apts: T[], tagId: string | null): T[]`
  - `filtroValido(tagId: string | null, etiquetas: Etiqueta[]): string | null`: `null` se o id não está mais na lista.
  - `validarNomeEtiqueta(nome: string, existentes: Etiqueta[], ignorarId?: string): { ok: true; nome: string } | { ok: false; erro: string }`
    - Erros: vazio → "Informe o nome da etiqueta."; mais de 30 → "Use até 30 caracteres."; duplicado → "Já existe uma etiqueta com esse nome."
  - `alternarEtiqueta(ids: string[], id: string): { ids: string[]; erro?: string }`: acima de 10 → erro "Use até 10 etiquetas por consulta." e ids inalterados.

- [ ] **Step 1: Testes** em `tests/agenda/etiquetas.test.ts`, um `it` por função:
  - ordem alfabética: `['Retorno','Cirurgia','Urgência','Ligar']` → `['Cirurgia','Ligar','Retorno','Urgência']`;
  - id desconhecido ignorado;
  - `marcasDoBloco` com 5 → 3 visíveis, `resto: 2`, e com 2 → `resto: 0`;
  - filtro null devolve tudo e consulta sem `tag_ids` some com filtro ativo;
  - `filtroValido` com id excluído → null **(Review Focus 3)**;
  - `validarNomeEtiqueta(' cirurgia ', [Cirurgia])` → erro de duplicado, e ignorando o próprio id → ok;
  - 31 caracteres → erro;
  - `alternarEtiqueta` adiciona, remove e para em 10;
  - `ETIQUETAS_PADRAO` igual à lista da Global Constraints;
  - `CORES_ETIQUETA` igual às 8 chaves do CHECK, lendo o SQL de `supabase/2026-12-04-etiquetas-consulta.sql`.
- [ ] **Step 2:** `npx vitest run tests/agenda/etiquetas.test.ts`. Expected: FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `src/lib/agenda/etiquetas.ts` e o campo no tipo.
- [ ] **Step 4:** Mesmo comando. Expected: PASS.
- [ ] **Step 5:** `git commit -m "feat(etiquetas): regras puras (paleta, padrões, filtro, validação)"`

---

### Task 4: Acesso a dados

**Files:**
- Create: `src/lib/agenda/etiquetas-dados.ts`
- Test: `tests/agenda/etiquetas-dados.test.ts` (usar `tests/fakeSupabase.ts`, como nos testes existentes)

**Interfaces:**
- Consumes: `Etiqueta`, `validarNomeEtiqueta` (Task 3), as funções do banco (Task 1).
- Produces (todas recebem `supabase` como primeiro argumento, para teste):
  - `carregarEtiquetas(sb, clinicId): Promise<Etiqueta[]>`
  - `criarEtiqueta(sb, clinicId, nome, cor, existentes): Promise<{ ok: true; etiqueta: Etiqueta } | { ok: false; erro: string; existente?: Etiqueta }>`
    - Valida antes.
    - Erro `23505` do banco → `{ok:false, erro:'Já existe uma etiqueta com esse nome.', existente}` (a existente achada por nome normalizado) **(Review Focus 4)**.
  - `atualizarEtiqueta(sb, id, campos: { name?: string; color?: CorEtiqueta }, existentes): Promise<{ ok: true } | { ok: false; erro: string }>`
  - `contarUsoEtiqueta(sb, id): Promise<number | null>`: rpc `contar_uso_etiqueta`.
  - `excluirEtiqueta(sb, id): Promise<{ ok: true; consultas: number } | { ok: false; erro: string }>`: rpc `excluir_etiqueta`. Mensagens: `sem_permissao` → "Você não tem permissão para excluir etiquetas."; `nao_encontrado` → "Etiqueta não encontrada."
  - `buscarConsultasComEtiqueta(sb, { clinicId, tagId, desdeIso, professionalId, pagina }): Promise<{ itens: Appointment[]; temMais: boolean }>`
    - Filtros: `.contains('tag_ids', [tagId])`, `.gte('start_time', desdeIso)`, `.neq('status','cancelled')`, e `.eq('professional_id', …)` quando houver.
    - `.order('start_time')` e `.range(p*50, p*50+50)`.
    - `temMais` = veio a 51ª linha; o select traz paciente (nome, telefone, whatsapp) e profissional.
  - `textoConfirmacaoExcluir(nome: string, n: number): string`: os dois textos da Global Constraints.

- [ ] **Step 1: Testes.** Um por função, incluindo:
  - duplicado devolve `existente`;
  - `buscarConsultasComEtiqueta` chama `contains`, `neq('status','cancelled')` e `range(50, 100)` na página 1;
  - `temMais` com 51 linhas;
  - os dois textos de confirmação.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar. **Step 4:** Rodar → PASS.
- [ ] **Step 5:** `git commit -m "feat(etiquetas): leitura e gravação no Supabase"`

---

### Task 5: Etiquetas na Nova consulta e no Editar consulta

**Files:**
- Create: `src/components/agenda/CampoEtiquetas.tsx`
- Modify:
  - `src/components/agenda/ModalNovaConsulta.tsx`: `tag_ids` no `payload` do insert, por volta da linha 212.
  - `src/components/agenda/ModalEditarConsulta.tsx`: `tag_ids` no update, por volta da linha 83.
  - `src/app/(dashboard)/agenda/page.tsx`: carrega as etiquetas no efeito de "cadastros de apoio" (linha ~323) e passa a lista para os modais.

**Interfaces:**
- Consumes: `Etiqueta`, `alternarEtiqueta`, `etiquetasDaConsulta` (Task 3); `criarEtiqueta` (Task 4).
- Produces: `CampoEtiquetas({ clinicId, etiquetas, valor, onChange, onCriada }: { clinicId: string; etiquetas: Etiqueta[]; valor: string[]; onChange: (ids: string[]) => void; onCriada: (e: Etiqueta) => void })`.
  - Fechado: chips das escolhidas (bolinha + nome), ou "Nenhuma".
  - Aberto: lista com caixa de marcar, bolinha e nome; no fim, **Criar nova etiqueta**, com nome e 8 bolinhas de cor (padrão: a primeira cor ainda não usada).
  - Criar já marca a nova etiqueta. Se o nome for duplicado, mostra o erro e marca a existente.
  - Teclado: abre com Enter/Espaço, Esc fecha, foco visível. Rótulo "Etiquetas".
  - No Editar, o valor inicial é `apt.tag_ids ?? []`.

- [ ] **Step 1:** Implementar o componente e a integração. A lógica já testada fica nos Tasks 3 e 4; o componente só junta.
- [ ] **Step 2: Verificar no navegador** com um script Playwright no scratchpad, no padrão de `scroll2.mjs`, contra a homologação **depois que o dono rodar o SQL do Task 1 lá**. Antes disso, só `npx tsc --noEmit -p .`.
  - Roteiro: Nova consulta → marcar Cirurgia e Ligar → salvar → reabrir no Editar mostra as duas → desmarcar Ligar → salvar → criar "ZZ Teste" pela Nova consulta → no fim, apagar o que criou (consulta e etiqueta).
  - Expected: todos os passos OK, sem erro no console além dos `flushSync` que já existiam.
- [ ] **Step 3:** `npx vitest run` e `npx tsc --noEmit -p .`. Expected: tudo verde.
- [ ] **Step 4:** `git commit -m "feat(etiquetas): escolher e criar etiquetas na nova consulta e no editar"`

---

### Task 6: Marquinhas no bloco e chips no card

**Files:**
- Create: `src/components/agenda/MarcasEtiquetas.tsx`
- Modify:
  - `src/components/agenda/CalendarioAgenda.tsx`: prop nova `etiquetasPorId: Map<string, Etiqueta>`; marquinhas no `eventContent`; linha "Etiquetas: …" no `title`.
  - `src/components/agenda/PopoverConsulta.tsx`: prop nova `etiquetas: Etiqueta[]`, uma linha de chips depois das informações e antes dos botões; some se vazia.
  - `src/app/globals.css`
  - `src/app/(dashboard)/agenda/page.tsx`: monta o `Map` com `useMemo` e passa às duas.

**Interfaces:**
- Consumes: `etiquetasDaConsulta`, `marcasDoBloco`, `PALETA_ETIQUETAS` (Task 3).
- Produces: `MarcasBloco({ etiquetas }: { etiquetas: Etiqueta[] })` e `ChipsEtiquetas({ etiquetas }: { etiquetas: Etiqueta[] })`.

- [ ] **Step 1: Implementar.**
  - **Marquinha:** cerca de 4×12 px, cantos de 1 px, `box-shadow: 0 0 0 1.5px #fff`. Absoluta no canto superior direito do bloco, empilhadas na horizontal com 2 px de espaço. "+N" em 10 px ao lado.
  - **Bloco com etiqueta:** recebe uma classe que reserva espaço à direita do nome (`padding-right` calculado pelo número de marcas), para o nome não passar por baixo **(Review Focus 2)**.
  - **Chips:** bolinha de 8 px, mais o nome, em 12 px.
  - **`aria-label` das marquinhas:** "Etiquetas: Cirurgia, Ligar".
  - **Hex da paleta:** escolher os 8 valores de `PALETA_ETIQUETAS` para se distinguirem entre si e sobre os 7 fundos de `APPOINTMENT_STATUS_SOFT`. Conferir com o validador da skill `dataviz` ou o contraste WCAG: cada cor ≥ 3:1 contra o branco do contorno **ou** contra o fundo, e pares com ΔE ≥ 20. Registrar a escolha no ledger.
- [ ] **Step 2: Playwright**, desktop 1366×700 e celular 400×720, na semana com consultas. Com SQL já na homologação, marcar 4 etiquetas numa consulta de 30 min.
  - Expected:
    - 3 marquinhas e "+1" visíveis;
    - o retângulo do nome não cruza o das marquinhas (`boundingBox`);
    - o card mostra as 4 por extenso;
    - screenshot revisado.
  - Limpar as etiquetas no fim.
- [ ] **Step 3:** `npx vitest run` e `npx tsc --noEmit -p .` → verde. **Step 4:** `git commit -m "feat(etiquetas): marquinhas no bloco da agenda e chips no card"`

---

### Task 7: Filtro por etiqueta e lista das próximas consultas

**Files:**
- Create: `src/components/agenda/FiltroEtiqueta.tsx`, `src/components/agenda/ListaEtiqueta.tsx`
- Modify:
  - `src/app/(dashboard)/agenda/page.tsx`:
    - estado `etiquetaFiltro: string | null`, passado por `filtroValido` a cada render;
    - `filteredAppointments` aplica também `filtrarPorEtiqueta`;
    - **o painel do dia continua usando `appointments` + profissional**;
    - abrir a consulta vinda da lista: `setCurrentDate(dia)` e, depois de carregar, `openPopover`.

**Interfaces:**
- Consumes: `filtrarPorEtiqueta`, `filtroValido` (Task 3); `buscarConsultasComEtiqueta` (Task 4); `todayYmd` (`src/lib/messaging/time`) com `clinicTz` para o início de hoje.
- Produces:
  - `FiltroEtiqueta({ etiquetas, valor, onChange, onVerLista })`: não renderiza nada se `etiquetas.length === 0`.
    - Rótulo "Etiqueta", opção "Todas".
    - Botão **Ver lista** só com etiqueta escolhida.
    - No celular, fica no mesmo bloco dos filtros de profissional.
  - `ListaEtiqueta({ clinicId, etiqueta, professionalId, desdeIso, onAbrir, onFechar })`: painel lateral à direita no computador, tela cheia no celular.
    - Título com a bolinha e o nome.
    - Linhas: data por extenso curta ("qui, 3 dez"), hora, paciente, telefone, profissional, situação.
    - **Carregar mais**, mensagem de vazio da Global Constraints, Esc fecha.
    - Erro: "Não foi possível carregar a lista. Tente de novo." com botão.

- [ ] **Step 1: Implementar.**
- [ ] **Step 2: Playwright.**
  - Roteiro:
    - escolher "Ligar" → a semana mostra só consultas com Ligar, e o painel do dia não muda;
    - Ver lista mostra a consulta marcada no passo anterior;
    - clicar nela leva ao dia e abre o card;
    - excluir a etiqueta em Configurações com o filtro ativo → filtro volta para "Todas" ao recarregar.
  - Expected: tudo OK, dados de teste apagados.
- [ ] **Step 3:** `npx vitest run`, `npx tsc --noEmit -p .` → verde. **Step 4:** `git commit -m "feat(etiquetas): filtro na agenda e lista das próximas consultas por etiqueta"`

---

### Task 8: Configurações → Etiquetas

**Files:**
- Create: `src/app/(dashboard)/configuracoes/etiquetas/page.tsx`, no molde de `configuracoes/laboratorios/page.tsx`.
- Modify:
  - `src/app/(dashboard)/configuracoes/page.tsx`: card `{ id: 'etiquetas', title: 'Etiquetas da agenda', description: 'Lembretes coloridos nas consultas, como Cirurgia ou Ligar.', icon: Tag }`.
  - `src/lib/acesso/permissoes.ts`: regra `['/configuracoes/etiquetas', { modulos: ['agenda', 'configuracoes'] }]` e `'agenda'` em `INDICE_CONFIG`.
- Test: o teste existente de `permissoes` (procurar com `grep -rl acessoDaRota tests`).

**Interfaces:**
- Consumes: Task 3 (paleta, validação) e Task 4 (carregar, criar, atualizar, contar, excluir, `textoConfirmacaoExcluir`).
- Tela:
  - Lista com bolinha, nome e ações **Editar** e **Excluir**; **Nova etiqueta** no topo.
  - Editar em linha: nome + 8 cores, **Salvar** e **Cancelar**.
  - Excluir: confirmação em linha com o texto de `textoConfirmacaoExcluir` (conta na hora de abrir).
  - Sem permissão de escrita (`usePode('agenda','write') || usePode('configuracoes','write')` falso): só leitura, sem botões.

- [ ] **Step 1: Teste.** `acessoDaRota('/configuracoes/etiquetas')` → `{ modulos: ['agenda','configuracoes'] }`, e o índice inclui `'agenda'`. Rodar → FAIL.
- [ ] **Step 2:** Implementar a regra (teste → PASS) e a tela.
- [ ] **Step 3: Playwright.** Criar, renomear, trocar a cor, tentar duplicar (erro), excluir com contagem, apagar o que criou.
- [ ] **Step 4:** `npx vitest run`, `npx tsc --noEmit -p .` → verde. **Step 5:** `git commit -m "feat(etiquetas): tela de etiquetas em Configurações"`

---

### Task 9: Ajuda, revisão e entrega

**Files:**
- Modify: `src/content/ajuda/agenda.md` (seção "Etiquetas": marcar na consulta, ver no bloco e no card, filtrar, Ver lista)
- Create: `src/content/ajuda/config-etiquetas.md` (criar, editar, excluir, padrões que já vêm cadastradas)
- Modify: `src/content/ajuda/indice.ts`, mais o teste de ajuda em `tests/ajuda/`, se exigir registro.

- [ ] **Step 1:** Escrever a ajuda no tom dos outros arquivos (frases curtas, nomes de botão em negrito). Rodar `npx vitest run tests/ajuda` → PASS.
- [ ] **Step 2:** Suíte completa: `npx vitest run`, `npm run test:rls`, `npx tsc --noEmit -p .`, `npx eslint` nos arquivos alterados. Expected: tudo verde.
- [ ] **Step 3:** `git commit -m "docs(ajuda): etiquetas da agenda"`
- [ ] **Step 4: Entrega** (o dono faz todos os merges):
  1. PR `feat/etiquetas-consulta` → develop (`gh ... --repo fiusajr/odontologia`). Na descrição: rodar `supabase/2026-12-04-etiquetas-consulta.sql` na **homologação** antes do merge.
  2. Depois do merge e do SQL: testar na homologação e rodar a conversão na clínica de teste, se ela tiver consultas importadas.
  3. PR develop → main (develop e main estão iguais e com cargos; sem cherry-pick). SQL na **produção** antes do merge.
  4. Conversão da clínica importada na produção: `SELECT public.converter_etiquetas_codental('<clinic_id>', '2026-11-23', '<sep>')`, **só com autorização explícita do dono**, que roda e devolve o relatório.
  5. PR `fiusajr:main` → AssisRuben main, pedindo para rodar o SQL antes.
