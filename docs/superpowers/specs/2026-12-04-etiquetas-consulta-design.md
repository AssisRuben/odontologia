# Etiquetas na consulta (design)

Data: 2026-12-04. Branch: `feat/etiquetas-consulta`.

## Intenção

No Codental, a clínica cria as próprias etiquetas (nome + cor: Cirurgia, Encaixe, Ligar, Ortodontia, Retorno limpeza…) e marca as consultas com elas. A agenda mostra uma marquinha colorida no canto do bloco.

**Por que (palavras do dono):**
- As etiquetas servem como **lembrete**. Ex.: se a consulta é cirurgia, o dentista sabe que deve deixar uma folga de horário ali, porque o atendimento pode se estender.
- A **recepção** também precisa conseguir achar as consultas que têm etiquetas.

A primeira clínica em produção veio do Codental e já usa etiquetas lá.

## Objetivos

1. Cada clínica tem seu próprio conjunto de etiquetas, com nome e cor.
2. Uma consulta pode ter **várias** etiquetas (decisão do dono).
3. As etiquetas aparecem no bloco da agenda, sem atrapalhar as marcas que já existem.
4. A recepção filtra a agenda por etiqueta e vê a lista das próximas consultas com uma etiqueta.
5. Toda clínica já começa com um conjunto de etiquetas padrão.
6. As etiquetas que vieram do Codental como texto nas observações viram etiquetas de verdade.

## Fora do escopo

- Etiquetas no paciente, no tratamento ou no histórico de consultas da ficha.
- A IA do WhatsApp e o comando de voz "Ok Dental" pondo etiquetas.
- Regras automáticas (ex.: "Cirurgia" reservar folga sozinha). A etiqueta é só lembrete visual.
- Relatórios por etiqueta.

## O que não pode acontecer

- Etiqueta deixar a agenda mais difícil de ler, principalmente no monitor fraco que motivou o ajuste de cores dos status (PR #30).
- Salvar a consulta pela metade (consulta salva, etiquetas perdidas).
- Uma clínica ver ou usar etiqueta de outra.
- Perder o texto original das observações das consultas importadas.

## Abordagens consideradas

- **A) Lista de etiquetas dentro da consulta — ESCOLHIDA pelo dono.**
  - Tabela `appointment_tags` com as etiquetas da clínica, e coluna `tag_ids UUID[]` em `appointments`.
  - Salvar a consulta já salva as etiquetas, num passo só. Nova consulta, Editar e desfazer seguem como hoje.
  - O filtro é feito na memória, sobre as consultas já carregadas.
  - Custo: excluir uma etiqueta exige tirá-la das consultas (função no banco), e é preciso uma checagem de clínica no banco, porque o array não tem chave estrangeira.
- **B) Tabela de ligação consulta↔etiqueta.** Gravação em dois passos, ou tudo por uma função no banco; mexe em mais pontos do código. Não escolhida.
- **Descartada:** nomes como texto solto na consulta. Sem cor, e renomear não se propaga.

## Desenho

### Banco (um arquivo `supabase/2026-12-04-etiquetas-consulta.sql`, também refletido em `schema.sql`)

**Tabela `appointment_tags`:**
- Colunas: `id UUID PK`, `clinic_id UUID NOT NULL → clinics ON DELETE CASCADE`, `name TEXT NOT NULL`, `color TEXT NOT NULL`, `created_at`.
- Nome: índice único `(clinic_id, lower(btrim(name)))`, como em `laboratories`; CHECK de 1 a 30 caracteres depois do trim.
- `color`: CHECK limitando à paleta fixa (abaixo).

**Coluna `appointments.tag_ids UUID[] NOT NULL DEFAULT '{}'`.**

**Integridade:** gatilho BEFORE INSERT/UPDATE OF tag_ids em `appointments`:
- remove repetidos;
- rejeita id que não seja etiqueta da mesma `clinic_id`;
- limite de 10 etiquetas por consulta (minha decisão: folga, e evita abuso).

**Excluir etiqueta:** função SECURITY DEFINER `excluir_etiqueta(p_id UUID)`:
- confere se o usuário pode escrever em `agenda` na clínica da etiqueta;
- tira o id de `tag_ids` das consultas da clínica (`array_remove`) e apaga a etiqueta.

Sem policy de DELETE direta na tabela, como foi feito em `excluir_paciente`.

**RLS (com cargos, padrão `clinicas_leitura` / `clinicas_escrita`):**
- Ler: módulos `agenda`, `pacientes`, `prontuario`, `configuracoes` (os mesmos que leem consultas, mais configurações).
- Inserir e alterar: escrita em `agenda` ou `configuracoes` (ver Configurações → Etiquetas).
- Mudar `tag_ids` de uma consulta já é coberto pela policy de alteração de `appointments` (escrita em `agenda`).
- A tabela entra na lista de tabelas com RLS do `schema.sql`.
- Cenário novo no `npm run test:rls`: outra clínica, anônimo, recepção sem escrita em agenda, excluir com limpeza nas consultas, gatilho rejeitando etiqueta de outra clínica.

### Paleta (minha decisão)

8 cores fixas, escolhidas para se distinguir entre si e contra o fundo de todas as situações, inclusive no monitor fraco: vermelho, laranja, amarelo-ouro, verde, azul, roxo, rosa, cinza-grafite.
- Os valores exatos ficam com o construtor, conferidos com o validador de contraste e na tela.
- Nada de seletor de cor livre: cor livre gera tons parecidos e ilegíveis.
- Ficam numa constante compartilhada; o CHECK do banco usa os mesmos códigos.

### No bloco da agenda (`CalendarioAgenda`)

- Canto superior direito: até 3 marquinhas (barrinhas verticais de cerca de 4×12 px) na cor de cada etiqueta, com contorno branco fino para destacar em qualquer fundo de situação. Com mais de 3 etiquetas, mostra "+N".
- Ordem: a ordem alfabética do nome (minha decisão; a ordem fica estável).
- O texto de dica (title) do bloco ganha a linha "Etiquetas: Cirurgia, Ligar".
- Blocos curtos (30 min) também mostram as marquinhas.
- Os ícones atuais (WhatsApp, espera, pagamento) continuam junto ao nome; o nome não pode passar por baixo das marquinhas (reservar espaço à direita só quando houver etiqueta).

### No card da consulta (`PopoverConsulta`)

Uma linha com as etiquetas por extenso, em chips com bolinha da cor e nome. Não aparece se não houver etiqueta.

### Nova consulta e Editar consulta

- Campo **Etiquetas** (múltipla escolha): lista das etiquetas da clínica com bolinha de cor e caixa de marcar, e no fim **Criar nova etiqueta** (nome + escolha entre as 8 cores), que cria e já marca.
- As etiquetas escolhidas aparecem como chips no campo fechado.
- Gravação no mesmo insert/update da consulta (`tag_ids`).
- Quem não pode escrever em `agenda` não vê o campo editável (já não abre esses modais).

### Configurações → Etiquetas

- Página nova no padrão de Laboratórios: listar, criar, renomear, trocar a cor e excluir.
- Excluir pede confirmação mostrando quantas consultas usam a etiqueta ("Excluir Cirurgia? Ela sai de 12 consultas.").
  - A contagem inclui todas as consultas da clínica, passadas e canceladas também, porque todas perdem a etiqueta.
  - Vem de uma função no banco (SECURITY DEFINER, mesma checagem de permissão do excluir), para não depender do que cada cargo enxerga das consultas.
- **Acesso (minha decisão):**
  - Ler com `configuracoes` ou `agenda`.
  - Criar, renomear, trocar a cor e excluir com escrita em `agenda` **ou** em `configuracoes`, para quem cuida das configurações não ver a página só para leitura.
  - Marcar etiquetas numa consulta continua exigindo escrita em `agenda`.
  - Isso vale também para as policies de inserir e alterar e para a checagem de `excluir_etiqueta`. As linhas de RLS acima seguem esta regra.

### Filtro da recepção (agenda)

- Seletor **Etiqueta** na barra de filtros, ao lado dos botões de profissional: "Todas" ou uma etiqueta (minha decisão: uma por vez, por ser mais simples e cobrir o "achar as consultas com Ligar").
- Combina com o filtro de profissional (E).
- Filtra o calendário. O Painel do dia segue o filtro de profissional como hoje e não o de etiqueta (minha decisão: o painel é de fluxo do dia, não de busca).
- O seletor só aparece se a clínica tem etiquetas. No celular, entra no mesmo lugar dos filtros de profissional.

### Lista por etiqueta (decisão do dono: filtro **e** lista)

- **Uso:** "quem eu preciso ligar esta semana e nas próximas" sem folhear a agenda.
- **Como abre:** com uma etiqueta escolhida no filtro, aparece ao lado o botão **Ver lista**.
- **Onde aparece:** num painel/janela (o formato fica com o construtor, no padrão visual da agenda).
- **O que lista:** as consultas com aquela etiqueta **de hoje em diante**, sem as canceladas (minha decisão).
  - Ordenadas por data e hora.
  - Cada linha mostra data, hora, paciente, telefone, profissional e situação.
  - Respeita o filtro de profissional.
- **Clique numa linha:** a agenda vai para o dia da consulta e abre o card dela.
- **Busca no banco:**
  - `tag_ids @> ARRAY[id]`, `start_time >= início de hoje` (fuso da clínica), `status <> 'cancelled'`.
  - Índice GIN em `appointments (tag_ids)`.
  - Páginas de 50 com **Carregar mais**.
  - A RLS de leitura de `appointments` já vale.
- **Lista vazia:** "Nenhuma consulta com Ligar daqui para frente."

### Etiquetas padrão (pedido do dono: já vir cadastradas)

- **Função:** `seed_appointment_tags(p_clinic)`, no padrão de `seed_message_settings` / `seed_clinic_roles`.
  - Chamada em `criar_clinica_cadastro` para toda clínica nova.
  - No arquivo de SQL, rodada uma vez para as clínicas que já existem.
- **Sem duplicar:** `ON CONFLICT DO NOTHING` sobre o índice único de nome. Rodar de novo não duplica, e etiqueta excluída pela clínica volta só se o SQL for rodado de novo.
- **A lista (minha escolha):** lembretes que fazem sentido em qualquer consultório. Cada clínica edita ou exclui à vontade.

| Etiqueta | Cor | Para quê |
|---|---|---|
| Cirurgia | vermelho | deixar folga de horário, o atendimento pode se estender |
| Urgência | rosa | paciente com dor ou emergência, atender com prioridade |
| Encaixe | laranja | consulta encaixada fora do horário normal |
| Primeira consulta | azul | paciente novo: cadastro, anamnese e avaliação |
| Retorno | verde | volta para revisão ou continuação |
| Ligar | roxo | a recepção precisa ligar para o paciente antes |
| Prótese | amarelo-ouro | depende de trabalho do laboratório: conferir se chegou |

- **Cinza** fica livre na paleta para as etiquetas da clínica.
- **Na clínica importada do Codental:** os nomes iguais (ex.: Cirurgia, Encaixe) são reaproveitados pela conversão, que compara o nome sem diferenciar maiúsculas, minúsculas e espaços. Os padrões que ela não usava aparecem a mais, e ela pode excluir.
  - **Ordem dos passos:** primeiro o SQL (cria a tabela e as padrões), depois a conversão.

### Consultas importadas do Codental

- A clínica da produção **já foi importada** (2026-11-23), então a conversão única é o caminho crítico e precisa de roteiro próprio (homologação → produção).
- **Quais consultas converter:** `imported_from` **não** marca as consultas futuras em aberto (o importador grava `null` nelas de propósito, `mapear.mjs`), e são justamente elas que importam para o lembrete.
  - Por isso a conversão procura, em todas as consultas da clínica, a linha no formato exato que o importador escreve (`Etiquetas: …`, gerada por `rotulo()`), limitada às consultas criadas até o dia da importação (`created_at`).
  - Minha decisão: o formato exato mais a janela de data evitam pegar texto digitado por usuário depois.
  - É idempotente: só acrescenta ids que ainda não estão em `tag_ids`.
- **Limites (minha decisão):**
  - Nome com mais de 30 caracteres é cortado em 30.
  - Mais de 10 etiquetas numa consulta: fica com as 10 primeiras e a sobra entra no relatório do script.
  - Nunca aborta a importação por causa de etiqueta: importar a próxima clínica não pode travar por isso.
- O separador real e o tamanho real das etiquetas são conferidos no export **antes** de fechar o SQL, sem copiar dado nenhum para o repositório.
- Script em `scripts/importar-codental/` (ou passo SQL documentado) que lê essa linha nas observações.
- Cria as etiquetas que faltam na clínica (cores distribuídas pela paleta, editáveis depois) e preenche `tag_ids`.
- **O texto das observações fica como está** (minha decisão: não apaga dado original).
- O separador real entre etiquetas precisa ser conferido no export, sem copiar nada da clínica para o repositório (repositório público).
- Rodar primeiro na homologação, com cópia anonimizada; na **produção, só com autorização explícita do dono**.
- O importador também passa a preencher `tag_ids` em importações futuras.

### Ajuda

- `agenda.md`: seção "Etiquetas" (marcar, ver no bloco, filtrar).
- Novo `config-etiquetas.md` (ou seção em `agenda.md`, a critério do construtor), registrado em `indice.ts`.

## Restrições

- Next.js 16 (ler `node_modules/next/dist/docs/` antes de usar API nova), React 19, Tailwind v4 com tokens, Supabase/RLS com cargos.
- **Develop e main estão iguais e com cargos:** entrega direta develop → main, sem caminho "sem cargos".
- O SQL é rodado à mão: homologação antes do merge na develop, produção antes do merge na main.
- O repositório é público: nada de dados da clínica em commits, testes ou docs.
- `agenda/page.tsx` já tem cerca de 960 linhas: o filtro e a lógica de etiquetas ficam em arquivos próprios (ex.: `src/lib/agenda/etiquetas.ts`, `src/components/agenda/CampoEtiquetas.tsx`).

## Deixado para o construtor

Valores exatos das 8 cores, desenho fino dos chips, nomes de arquivos e componentes, script vs SQL na conversão dos importados, e onde a ajuda de configurações mora.
