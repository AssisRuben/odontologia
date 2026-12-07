## Para que serve

A Agenda mostra as consultas da semana ou do dia, de segunda a sábado, das 7h às 21h (se houver consulta fora desse horário, a agenda se estende para mostrá-la). Por ela você marca, confirma e altera consultas, acompanha quem chegou e registra a evolução do atendimento.

## Antes de começar

- Cadastre os [Profissionais](#profissionais): toda consulta é de um profissional.
- Se a clínica atende convênios, cadastre os [Convênios](#config-convenios).
- Para que os pacientes recebam lembretes e confirmem pelo WhatsApp, configure as [Mensagens automáticas](#config-mensagens).

## Ver a agenda

1. No menu, clique em **Agenda**.
2. Escolha **Semana** ou **Dia** no alto da tela. No celular, a agenda abre no dia.
3. Use as setas para ir para a semana (ou o dia) anterior ou seguinte, e **Hoje** para voltar ao dia atual.
4. Para ver só um profissional, clique no nome dele, ao lado de **Todos**. Clique em **Todos** para ver a clínica inteira.

![Agenda da semana](/ajuda/img/agenda-semana.png)

A cor de fundo da consulta mostra o status, e a legenda acima da agenda diz o que cada cor significa. Para ficar fácil de distinguir mesmo em telas com cores fracas, **Agendado** (ainda sem confirmação) tem contorno tracejado, **Confirmado** é o único bloco escuro, e **Cancelado** aparece listrado e com o nome riscado. A faixa colorida à esquerda da consulta é a cor do profissional.

Os ícones no canto da consulta mostram como ela está:

| Ícone | Significa |
|---|---|
| Confirmação enviada | O lembrete de WhatsApp foi enviado e o paciente ainda não respondeu |
| Confirmada pelo WhatsApp | O paciente confirmou respondendo a mensagem |
| Marcada pelo WhatsApp | A consulta foi marcada pelo [agente de IA](#agente) na conversa |
| Na sala de espera | O paciente chegou e aguarda atendimento |
| Em atendimento | O atendimento começou |

Passe o mouse sobre o ícone para ver o nome dele.

## Marcar uma consulta

1. Clique em **Nova consulta** no alto da tela, ou clique direto no horário vazio da agenda (assim a data e o horário já vêm preenchidos). No computador, ao passar o mouse pela agenda aparece um retângulo com o horário, de 15 em 15 minutos (08:00, 08:15, 08:30, 08:45): clique nele para começar a consulta nesse horário.
2. Em **Paciente**, digite o nome e escolha o paciente na lista (no computador, o cursor já começa nesse campo). Se o paciente ainda não tem cadastro, clique em **Cadastrar "nome" como paciente novo**, no fim da lista: informe o telefone e clique em **Cadastrar**, e o paciente já fica escolhido (o resto do cadastro pode ser completado depois, no prontuário). Para o cadastro completo sem sair da agenda, use o link **Cadastrar paciente**, ao lado do título do campo.
3. Escolha o **Profissional**.
4. Em **Convênio**, deixe **Particular** ou escolha o convênio. Se você trocar o convênio aqui, o cadastro do paciente também é atualizado.
5. Confira a **Data**, o **Início** e o **Fim**. O fim vem 30 minutos depois do início; se a consulta for mais longa (ou mais curta), escolha a **Duração** e o fim é calculado sozinho. Depois de escolher uma duração, mudar o início mantém essa duração. Os botões abaixo do horário (ex.: 08:00, 08:15, 08:30, 08:45) mudam o início de 15 em 15 minutos, e o fim acompanha (30 minutos depois, ou a duração escolhida); é o jeito mais rápido no celular. Depois, se quiser, preencha o **Procedimento** (ex.: Limpeza).
6. Em **Status**, deixe **Agendado** ou escolha **Confirmado** ou **Aguardando**. Use **Observações** para qualquer informação extra.
7. Clique em **Salvar consulta**. Aparece "Consulta agendada!".

![Formulário de nova consulta](/ajuda/img/agenda-nova.png)

## Ver os detalhes e confirmar

Clique em uma consulta da agenda para ver os detalhes. Na janela que abre, você pode:

- **Confirmar consulta**, quando o paciente confirmou por telefone ou pessoalmente (o botão só aparece em consulta agendada; depois de confirmar, aparece **Consulta confirmada**);
- **Adicionar evolução**, para registrar o que foi feito no atendimento (veja [Pacientes](#pacientes));
- **Prontuário**, para abrir a ficha do paciente;
- **Editar**, para mudar a consulta.

![Detalhes de uma consulta](/ajuda/img/agenda-detalhes.png)

## Remarcar, mudar o status ou excluir

1. Clique na consulta e depois em **Editar**.
2. Mude o que precisar: **Profissional**, **Data**, **Início**, **Fim**, **Procedimento**, **Observações** ou **Status**.
3. Clique em **Salvar alterações**. O botão **Confirmar**, no alto da janela, marca a consulta como confirmada sem precisar mudar o status à mão.

Os status possíveis são **Agendado**, **Confirmado**, **Aguardando** (o paciente chegou), **Em atendimento**, **Concluído**, **Cancelado pelo paciente**, **Cancelado pelo dentista** e **Faltou**. Marcar **Faltou** é o que alimenta o índice de faltas em [Relatórios](#relatorios), e escolher quem cancelou separa os cancelamentos do paciente e do dentista. Quando o paciente desmarca pelo WhatsApp, a consulta já fica como **Cancelado pelo paciente**. Consultas canceladas antes dessa separação aparecem só como **Cancelado**.

Para apagar a consulta, clique em **Excluir consulta** e depois em **Sim, excluir**. Se o paciente apenas desmarcou, prefira o status **Cancelado pelo paciente**, para manter o histórico.

![Editar consulta](/ajuda/img/agenda-editar.png)

## Fluxo do atendimento

O botão principal da consulta (na agenda e na janela de detalhes) muda conforme a situação e mostra o próximo passo:

| Situação | Botão principal |
|---|---|
| Agendado | **Confirmar** (também há **Chegou** e **Iniciar atendimento**) |
| Confirmado | **Chegou** (também há **Iniciar atendimento**) |
| Aguardando | **Iniciar atendimento** |
| Em atendimento | **Finalizar** (também há **Abrir prontuário**) |
| Na saída | **Fazer saída** |

1. **Chegou**: o paciente vai para a sala de espera (situação **Aguardando**). Quem atende sozinho pode pular esse passo e usar **Iniciar atendimento** direto.
2. **Iniciar atendimento**: a consulta passa a **Em atendimento** e o prontuário do paciente abre. Enquanto o atendimento durar, o prontuário mostra no alto a faixa "Em atendimento desde 14:05" com o botão **Finalizar**.
3. **Finalizar**: a consulta passa a **Na saída**. Se ainda não houver evolução ligada à consulta, o sistema pergunta "Registrar evolução agora?" (você pode pular). Depois, quem pode ver o Financeiro já cai na tela de **Saída do paciente**; para os demais, a consulta vai para a lista **Na saída** do painel do dia, para a recepção.
4. **Saída do paciente**: confira o que foi feito hoje, receba parcelas em aberto ou cobre os procedimentos particulares (o convênio só mostra a situação da guia e não gera cobrança), veja ou agende o retorno e confira se faltam telefone ou CPF no cadastro. Clique em **Concluir saída** quando terminar; nada é obrigatório. Concluída a saída, a consulta passa a **Concluído**.

Depois de cada passo aparece um aviso com **Desfazer**, que volta a consulta à situação anterior. Para corrigir a situação à mão, clique no selo da situação, no topo do card da consulta, e escolha outra.

No painel do dia, a **Sala de espera** mostra o horário de chegada e há quantos minutos o paciente espera (neutro até 15 minutos, atenção de 15 a 30, alerta acima de 30), com o botão **Iniciar**. **Em atendimento** mostra há quantos minutos e o botão **Finalizar**. **Na saída** lista as consultas de hoje sem saída concluída, com o botão **Fazer saída**. Os minutos andam sozinhos. Para ver o que outro computador fez, volte para a aba da agenda: a lista atualiza.

Quem pode ver o Financeiro também vê, na consulta, a marca de pagamento: **A receber** quando há cobrança ligada à consulta ainda em aberto, e **Pago** quando tudo o que venceu foi recebido. **Pago** quer dizer que o que venceu nessa consulta foi recebido, não que todos os procedimentos do dia foram cobrados.

### Fechar o dia automaticamente

Em **Configurações > Clínica**, a opção **Fechar o dia automaticamente** vem desligada. Ligada, depois do fim do dia: consultas ainda **Agendado** ou **Confirmado** viram **Faltou**, e as que ficaram **Aguardando** ou **Em atendimento** viram **Concluído** (entram como **Na saída**, mas não aparecem na lista do dia seguinte). Só vale para consultas a partir do momento em que a opção é ligada. Use só se a clínica marca a chegada dos pacientes; senão todas as consultas viram Faltou. Só quem edita as Configurações da clínica muda a opção.

## Painel do dia

No computador, à direita da agenda, o painel do dia mostra:

- **Sala de espera**: pacientes que chegaram e aguardam atendimento (status **Aguardando**);
- **Falta confirmar**: consultas de hoje ainda como **Agendado**;
- um calendário do mês, para pular para qualquer dia.

Clique no nome do paciente para abrir a consulta. O botão **Painel do dia**, ao lado de **Nova consulta**, esconde ou mostra o painel; com o painel escondido, ele mostra quantos pacientes estão na sala de espera (roxo) e quantas consultas faltam confirmar (amarelo). No celular, o painel abre por um botão no alto da agenda.

Quando um paciente desmarca pelo WhatsApp, aparece um aviso amarelo no alto da agenda com o nome e o horário. Clique no nome para abrir a consulta, ou no **X** para dispensar o aviso.

## Etiquetas

Etiquetas são lembretes coloridos na consulta, como **Cirurgia** (deixe um tempo extra depois) ou **Ligar** (a recepção liga para o paciente antes).

**Marcar na consulta.** Em **Nova consulta** e **Editar consulta**, use o campo **Etiquetas** para marcar uma ou mais (até 10). No fim da lista, clique em **Criar nova etiqueta**: digite o nome (até 30 caracteres), escolha uma das 8 cores e clique em **Criar**. Ela é criada e já fica marcada.

**Na agenda.** No canto de cima, à direita do bloco da consulta, aparecem até 3 marquinhas coloridas. Se houver mais, aparece "+N". Passe o mouse para ver os nomes. Ao clicar na consulta, o card mostra as etiquetas pelo nome.

**Filtrar.** O filtro **Etiqueta** fica ao lado dos botões dos profissionais (no celular, no painel que abre pelo botão no alto da agenda, junto com os profissionais). Escolha uma etiqueta para ver no calendário só as consultas com ela. O **Painel do dia** não é afetado pelo filtro.

Com uma etiqueta escolhida, **Ver lista** mostra todas as consultas com essa etiqueta de hoje em diante (as canceladas não entram), 50 por vez. Clique em **Carregar mais** para ver as seguintes. Clicar numa consulta da lista abre aquele dia e o card dela.

Para criar, renomear, mudar a cor ou excluir etiquetas, veja [Etiquetas da agenda](#config-etiquetas).

## Dúvidas comuns

**Por que não aparece o domingo?** A agenda mostra de segunda a sábado.

**Dá para arrastar uma consulta para outro horário?** Não. Para remarcar, use **Editar** e mude a data ou o horário.
