# Fluxo de atendimento (chegada → atendimento → saída) — design

Data: 2026-12-03 · Situação: rascunho para aprovação do dono

## Por que

O sistema já tem as situações da consulta (Agendado, Confirmado, Aguardando, Em atendimento,
Concluído, Faltou, Cancelado), mas cada peça vive solta: a situação é um seletor livre, nada
grava horários, salvar a evolução não conclui a consulta e o pagamento não tem ligação com a
consulta (`payments.appointment_id` existe e nunca é preenchido). O dono sente falta de um
**caminho guiado** — iniciar o atendimento do paciente agendado, receber, finalizar — como os
sistemas de mercado oferecem.

O desenho deve ser **universal**: servir ao dentista que faz tudo sozinho (caso da Anne: ela
recebe, atende e cobra) e à clínica com recepção separada; e às três formas de pagamento usadas
(por consulta, parcela de orçamento, convênio).

### Referências de mercado (pesquisa de 2026-12-03)

- Padrão comum: recepção marca chegada (contador de espera), dentista clica "Atender" (abre o
  prontuário), ao finalizar os procedimentos viram realizados, pagamento e retorno na saída.
- Open Dental: horários de chegada / cadeira / saída gravados pela troca de situação.
- Clinicorp: sala de espera com contador verde/amarelo/vermelho (15/30 min).
- Dentrix Ascend: lista de saída com tiques (retorno, pagamento, dados faltando).
- Jane App: a agenda mostra se o atendimento foi pago.
- Dentally / Feegow: fechamento automático do dia (quem não chegou vira Faltou).

## Objetivos

1. Na consulta, mostrar **o próximo passo** em vez de um seletor solto:
   Agendado/Confirmado → **Chegou** → **Iniciar atendimento** → **Finalizar** → **Saída** → Concluído.
2. **Gravar o horário** de cada passo (chegada, início, fim, saída).
3. **Sala de espera com contador** de minutos e cor por tempo de espera.
4. **Tela de saída** que junta, para aquele paciente: o que foi feito hoje, o pagamento (as três
   formas) e o retorno.
5. Ligar ao atendimento os pagamentos lançados/recebidos na saída (`payments.appointment_id`), e
   mostrar na agenda se o atendimento ficou **pago** ou **a receber**.
6. Respeitar os cargos (Dono, Dentista, Recepcionista e personalizados), já ativos na produção.

## Não-objetivos

- Quadro de colunas do dia (estilo Clinicorp) e tela de TV — etapa futura, sobre a mesma base.
- Check-in pelo próprio paciente (QR code), triagem, chamada por voz.
- Indicadores novos de tempo de espera/atendimento (os dados ficam gravados para uso futuro).
- Pesquisa de satisfação (NPS) após a consulta.
- Caixa com abertura/fechamento.
- Ligação formal entre itens de orçamento e tratamentos (não existe hoje; não será criada aqui).

## Anti-objetivos (seria fracasso mesmo funcionando)

- **Travar quem atende sozinho.** Nenhum passo é obrigatório: dá para iniciar direto de
  Agendado/Confirmado (sem "Chegou") e concluir a saída sem cobrar.
- **Obrigar pagamento** para atender ou para concluir (modelo Feegow) — não.
- **Cobrar duas vezes** o que já está em parcela de orçamento.
- Esconder a correção manual: continua sendo possível mudar a situação à mão (cancelar, faltou,
  corrigir um clique errado).

## Restrições

- Next.js da versão do projeto (ler `node_modules/next/dist/docs/` antes de codar), Supabase com
  RLS, SQL aplicado à mão (arquivo novo em `supabase/`, também refletido em `supabase/schema.sql`),
  rodado na homologação antes do merge.
- Cargos já estão na main e no banco de produção (confirmado pelo dono em 2026-12-03): o SQL pode
  usar `clinicas_leitura`/`clinicas_escrita` nas policies, sem caminho alternativo "sem cargos".
  Entrega segue o caminho normal (develop → main), sem cherry-pick.
- Permissões de hoje: Recepcionista não tem prontuário; Dentista não tem financeiro.
- Fuso da clínica (`todayYmd(..., tz)`), padrão já usado em `src/lib/agenda/aguardando.ts`.
- FullCalendar: nunca passar arrays/objetos inline como opção (lição registrada).
- Usar os tokens de cor do novo layout (petróleo/gengiva), sem cor hex fixa.

## Abordagens consideradas

1. **Situação guiada + saída** (escolhida pelo dono): próximo passo na consulta, horários
   gravados, contador na sala de espera e tela de saída com pagamento e retorno. Entrega o
   "iniciar, pagar, finalizar" inteiro de uma vez.
2. Tudo junto com o quadro de colunas do dia: mais vistoso, quase dobra o trabalho; o quadro fica
   como evolução sobre a mesma base.
3. Em duas entregas (primeiro situação guiada, depois saída): testa antes, mas o pagamento — o
   motivo do pedido — chegaria só na segunda.

## Desenho

### 1. Dados

Novas colunas em `appointments` (todas `timestamptz` nulas):
`arrived_at`, `started_at`, `finished_at`, `checked_out_at`.

Um gatilho carimba o horário quando a situação muda (qualquer origem: tela, WhatsApp, agente):
- → `waiting`: `arrived_at` (se nulo)
- → `in_progress`: `started_at` (se nulo)

`finished_at` é gravado **só pelo botão "Finalizar"**, e `checked_out_at` só por "Concluir
saída" (decisão do desenhista). Assim, quem marca "Concluído" à mão pelo "Mudar situação" — ou a
clínica que não usa o fluxo — não cai em "Na saída": a consulta fica simplesmente Concluída.

**Não há situação nova no banco** (decisão do construtor-desenhista, para não mexer no CHECK nem
nos indicadores que contam `completed` como atendido). "Na saída" é **derivada**:
`status = 'completed' AND finished_at IS NOT NULL AND checked_out_at IS NULL`.
Consultas antigas concluídas (sem `finished_at`) contam como já concluídas — nada muda para elas.

Na interface, `completed` aparece como **"Na saída"** enquanto a saída não foi concluída, e
**"Concluído"** depois.

### 2. Próximo passo na consulta (popup da agenda)

O popup (`PopoverConsulta`) ganha um botão principal conforme a situação:

| Situação | Botão principal | Também |
|---|---|---|
| Agendado | Confirmar (já existe) | Chegou · Iniciar atendimento |
| Confirmado | Chegou | Iniciar atendimento |
| Aguardando | Iniciar atendimento | — |
| Em atendimento | Finalizar | Abrir prontuário |
| Na saída | Fazer saída | — |
| Concluído / Faltou / Cancelado | — | — |

- **Iniciar atendimento**: situação → Em atendimento e abre o prontuário do paciente.
- **Finalizar**: situação → Concluído (na tela: "Na saída"). Se não houver evolução ligada à
  consulta, pergunta "Registrar evolução agora?" (abre `ModalEvolucao` ligada à consulta; pode
  pular). Em seguida, se quem clicou pode ver o Financeiro, a **tela de saída abre na sequência**
  (caso da Anne); senão, a consulta vai para a lista "Na saída" do painel do dia, para a recepção.
- **Desfazer**: logo após cada passo, aviso com "Desfazer" (volta a situação anterior e limpa o
  horário carimbado por aquele passo).
- O seletor de situação continua disponível como "Mudar situação" (menu secundário), para
  correções.
- No prontuário, enquanto houver consulta Em atendimento daquele paciente, uma faixa no topo:
  "Em atendimento desde 14:05 · Finalizar".

### 3. Painel do dia

O painel lateral da agenda passa a ter, nesta ordem:
- **Sala de espera** (Aguardando hoje): horário de chegada e **minutos esperando**, com cor:
  até 15 min neutro, 15–30 atenção, acima de 30 alerta (valores fixos nesta entrega). Botão
  "Iniciar".
- **Em atendimento**: há quantos minutos, botão "Finalizar".
- **Na saída**: só consultas de hoje (fuso da clínica); botão "Fazer saída". Consultas de dias
  anteriores que ficaram sem saída continuam com o rótulo "Na saída" na agenda, mas não entram
  na lista (decisão do desenhista).
- **Falta confirmar** (já existe).

O contador atualiza sozinho a cada minuto. Sem tempo real entre computadores nesta entrega: a
lista recarrega ao agir e ao voltar para a aba (decisão do desenhista; tempo real fica para o
quadro do dia).

### 4. Tela de saída ("Saída do paciente")

Abre pelo botão "Fazer saída" ou na sequência do "Finalizar". Quatro blocos:

**a) Feito hoje** — tratamentos do paciente concluídos hoje (`treatments.completed_at` no dia,
fuso da clínica) e o resumo da evolução da consulta. Atalho para marcar mais um procedimento como
feito (aba Tratamentos).

**b) Pagamento** (só para quem pode ver o Financeiro; sem permissão, o bloco não aparece):
- *Parcelas em aberto*: pagamentos do paciente pendentes/atrasados vencidos ou vencendo hoje
  (com "ver todas"). Ação "Receber" usa o fluxo já existente (`/api/payments/[id]/receive`) e grava
  `appointment_id` na parcela recebida **só se ainda estiver vazio** (nunca sobrescreve).
- *Cobrar procedimentos (particular)*: tratamentos de hoje sem convênio, com caixa de seleção e
  valor de cada um. Marcação inicial: marcados quando o paciente **não** tem orçamento aprovado em
  aberto; desmarcados quando tem (porque provavelmente já estão nas parcelas — evita cobrar duas
  vezes). Se a consulta **já tem pagamento ligado** (saída reaberta ou cobrança em duas etapas),
  nada vem marcado e o bloco mostra "Já cobrado nesta consulta: R$ X" (decisão do desenhista; sem
  ligação formal pagamento↔tratamento). Botão "Cobrar" abre o `ModalNovaCobranca` já existente com valor e descrição
  preenchidos e a consulta ligada (nova propriedade `appointmentId` → `payments.appointment_id`,
  também aceita por `/api/payments/charges`). Também dá para cobrar um valor livre (consulta
  avulsa sem procedimento).
- *Convênio*: tratamentos de hoje com convênio, com o selo da guia que já existe
  ("Sem guia", "Aguardando autorização"…) e atalho para a seção de guias. Não gera cobrança.

**c) Retorno** — mostra a próxima consulta, se já houver. Senão: "Agendar retorno" abre a Nova
consulta preenchida (paciente, profissional) ou "Sem retorno". A sugestão de retorno da IA só é
aproveitada na sequência Finalizar → evolução ditada → saída, na mesma tela (ela não é gravada
no banco hoje; gravar fica fora desta entrega — decisão do desenhista).

**d) Dados faltando** — avisa se faltar telefone/WhatsApp ou CPF (o CPF é exigido pela cobrança
Asaas/NFS-e), com atalho para editar o paciente.

Cada bloco mostra um tique quando resolvido. **"Concluir saída"** grava `checked_out_at` e fica
sempre habilitado (nada é obrigatório).

### 5. Marca de pagamento na agenda

No bloco da consulta e no popup, olhando só os pagamentos ligados à consulta com vencimento até
hoje (parcelas futuras de carnê/cartão parcelado não contam): **a receber** se algum está
pendente/atrasado; **pago** se há ao menos um e todos estão pagos; nada quando não há pagamento
ligado. Na criação de carnê/parcelado pela saída, todas as parcelas recebem o `appointment_id`.
"Pago" quer dizer "o que venceu nesta consulta foi recebido" — não que os procedimentos do dia
foram cobrados (decisão do desenhista). Para quem não vê o Financeiro, a marca não aparece.

### 6. Permissões (com cargos)

- Chegou, Iniciar, Finalizar, Concluir saída: escrita em Agenda.
- Registrar evolução: escrita em Prontuário (como hoje).
- Bloco Pagamento e marca na agenda: Financeiro.
- Opção de fechamento automático: Configurações.

### 7. Ajuda e testes

- Atualizar `src/content/ajuda/agenda.md` (e o capítulo do manual, se as capturas mudarem).
- Testes unitários (Vitest) para: próximo passo por situação, "Na saída" derivada, cor/minutos da
  sala de espera, seleção inicial de procedimentos a cobrar, marca pago/a receber.
- Teste de banco para o gatilho de horários.

### 8. Fechamento automático do dia (opcional, decidido pelo dono)

Opção por clínica em Configurações, **desligada por padrão**: "Fechar o dia automaticamente".
Ligada, uma rotina noturna (pg_cron, como as de `supabase/agendamentos.sql`), depois do fim do
dia no fuso da clínica:
- consultas do dia ainda Agendado/Confirmado → Faltou;
- consultas do dia ainda Aguardando ou Em atendimento → Concluído, com `finished_at` preenchido
  (decisão do desenhista: entram em "Na saída" de forma que a saída pendente fique visível no
  rótulo, mas não na lista do dia seguinte).

O texto da opção avisa: "Use só se a clínica marca a chegada dos pacientes; senão todas as
consultas viram Faltou."

## Deixado para o construtor

- Desenho visual exato do popup, do painel e da tela de saída (seguindo os tokens do layout).
- Como a tela de saída é aberta no celular (modal em tela cheia é o esperado).
- Ordem das tarefas, nomes de arquivos e componentes.
- Se "Desfazer" limpa horários via gatilho ou pela própria ação.
