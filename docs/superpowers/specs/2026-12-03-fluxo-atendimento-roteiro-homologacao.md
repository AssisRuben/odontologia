# Roteiro de homologação: fluxo de atendimento

Para quem vai testar: siga na ordem. Marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só dados de teste (pacientes inventados). Nunca use dados reais de clínica.

"Colar no SQL Editor e clicar em Run" quer dizer: no Supabase, abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.

> **ATENÇÃO, ordem e momento do SQL.** Os dois arquivos abaixo rodam na homologação **antes do merge do PR**, nesta ordem: primeiro `supabase/2026-12-03-fluxo-atendimento.sql`, depois `supabase/agendamentos.sql` de novo (é ele que agenda a rotina `fechar-dia`). O código novo depende das colunas novas (`arrived_at`, `started_at`, `finished_at`, `checked_out_at`, `auto_close_since`). Os dois podem rodar mais de uma vez sem problema. **Na produção a ordem é a mesma: primeiro este SQL, depois `agendamentos.sql`.**

> **Depois do SQL do fluxo de atendimento (`2026-12-03-fluxo-atendimento.sql`):** nunca rode de novo `2026-11-29-cargos-usuarios.sql`, `2026-12-01-planos-admin.sql` nem `2026-12-02-cadastro-cobranca.sql`. O de planos refaz as permissões da tabela `clinics` e tira a de `auto_close_since`. Se a etapa 2 for rodada de novo, rode `2026-12-03-fluxo-atendimento.sql` outra vez em seguida.

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npm test` e `npm run test:rls`: precisam terminar sem falhas.
- [ ] Ter na homologação: uma clínica com um usuário **Dono** (a "Anne", que atende sozinha) e outro usuário **Recepcionista**, mais um **Dentista** com agenda. Ter um paciente de teste com telefone e CPF, e outro paciente de teste com um **orçamento aprovado** com parcelas.

## 1. Rodar os SQLs (antes do merge)

- [ ] Colar `supabase/2026-12-03-fluxo-atendimento.sql` no SQL Editor e clicar em Run. Deve terminar sem erro.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro.
- [ ] Colar `supabase/agendamentos.sql` (com `v_app_url` e `v_secret` preenchidos como nos testes anteriores) e clicar em Run. Pode rodar de novo sem problema.
- [ ] Conferir: `select jobname, schedule, active from cron.job order by jobname;` mostra `fechar-dia` com `active = true`, junto com as outras rotinas.
- [ ] Fazer o merge do PR na `develop` e esperar o deploy da homologação terminar.

## 2. Anne sozinha (Dono, atende e cobra)

- [ ] Marcar uma consulta de hoje para o paciente de teste. Na agenda, clicar nela: o botão principal é **Confirmar** (há também **Chegou** e **Iniciar atendimento**).
- [ ] Clicar em **Iniciar atendimento** direto, sem passar por **Chegou**: a consulta passa a **Em atendimento** e o prontuário do paciente abre, com a faixa "Em atendimento desde HH:MM" e o botão **Finalizar**.
- [ ] Na faixa do prontuário, clicar em **Finalizar** (ou voltar à agenda e finalizar pelo popup). O sistema pergunta "Registrar evolução agora?": pular uma vez e, em outra consulta, registrar.
- [ ] Logo em seguida a tela **Saída do paciente** abre sozinha (a Anne vê o Financeiro). Conferir os quatro blocos: Feito hoje, Pagamento, Retorno e Dados faltando.
- [ ] Em **Pagamento > Cobrar procedimentos**, com paciente **sem** orçamento aprovado em aberto, os procedimentos de hoje vêm marcados. Cobrar: o modal de cobrança abre com valor e descrição preenchidos. Concluir a cobrança.
- [ ] Clicar em **Concluir saída**: a consulta fica **Concluído** e, na agenda, aparece a marca **Pago** (ou **A receber**, se a cobrança ficou pendente).
- [ ] Repetir com o paciente que tem orçamento aprovado em aberto: os procedimentos de hoje vêm **desmarcados** (já estão nas parcelas).

## 3. Recepcionista e Dentista

- [ ] Como Recepcionista, marcar **Chegou** em uma consulta de hoje: ela vai para **Sala de espera** no painel do dia, com o horário de chegada e os minutos esperando.
- [ ] Como Dentista (outro computador ou janela anônima), na sala de espera clicar em **Iniciar**: a consulta passa a **Em atendimento** e o prontuário abre. Voltar à agenda: aparece em **Em atendimento** no painel.
- [ ] O Dentista (sem Financeiro) clica em **Finalizar**: a tela de saída **não** abre sozinha; a consulta aparece no painel em **Na saída**, e na agenda com o rótulo "Na saída". O Dentista não vê a marca de pagamento nem o bloco Pagamento.
- [ ] A Recepcionista (com Financeiro) volta para a aba da agenda e, na lista **Na saída**, clica em **Fazer saída**. Concluir a saída: a consulta sai da lista e vira **Concluído**.
- [ ] Cores da sala de espera: até 15 minutos neutro, de 15 a 30 atenção, acima de 30 alerta (esperar, ou chegar com uma consulta antiga de teste).

## 4. Parcela de orçamento recebida na saída

- [ ] No paciente com orçamento aprovado: na tela de saída, em **Parcelas em aberto**, clicar em **Receber** numa parcela vencida ou que vence hoje. A parcela vira paga.
- [ ] Na agenda, a consulta mostra a marca **Pago** (a parcela recebida ficou ligada à consulta).
- [ ] Receber a mesma parcela de novo, de outra consulta, não troca a ligação: a parcela continua ligada à primeira consulta.

## 5. Reabrir a saída e Desfazer

- [ ] Depois de **Concluir saída**, clicar em **Desfazer** no aviso: a consulta volta a **Na saída**, e a lista do painel mostra de novo a consulta.
- [ ] Reabrir a saída e cobrar de novo: no bloco de procedimentos, nada vem marcado e aparece "Já cobrado nesta consulta: R$ X".
- [ ] **Desfazer** depois de **Chegou**: a consulta volta à situação anterior e o horário de chegada some.
- [ ] **Desfazer** depois de **Finalizar**: volta a **Em atendimento** e a faixa do prontuário reaparece.

## 6. Fechar o dia automaticamente

- [ ] Em **Configurações > Clínica**, como Dono: a caixa **Fechar o dia automaticamente** vem desligada, com o texto "Use só se a clínica marca a chegada dos pacientes; senão todas as consultas viram Faltou." Ligar e salvar: aparece "Salvo com sucesso". Recarregar a página: continua ligada. No SQL Editor, `select name, auto_close_since from clinics;` mostra a data de agora para essa clínica.
- [ ] Desligar e salvar: `auto_close_since` volta a `null`.
- [ ] Como usuário sem escrita em Configurações (por exemplo Dentista), a caixa aparece, mas desabilitada, e não há botão de salvar.
- [ ] Efeito da rotina (só em clínica de teste). A rotina só fecha consultas de **dias anteriores** a hoje (no fuso da clínica) e só as marcadas **depois** de a opção ser ligada. O servidor sempre grava "agora" ao ligar a opção (não dá para escolher uma data passada pela tela). Por isso, para testar, em vez de recuar a opção, **recue as consultas**:
  1. Em **Configurações > Clínica**, ligar a opção e salvar.
  2. Criar três consultas de teste para hoje, em horários diferentes, depois da hora em que a opção foi ligada: uma **Agendado**, uma **Aguardando** (Chegou) e uma **Em atendimento** (Iniciar).
  3. A rotina só enxerga consultas de ontem, que são anteriores ao momento em que a opção foi ligada. Então, no SQL Editor, empurre cada consulta para ontem: `update appointments set start_time = start_time - interval '1 day', end_time = end_time - interval '1 day' where id = '<id>';`. Depois recue a data da opção. O servidor carimba "agora" em qualquer mudança dessa coluna, até pelo SQL Editor; para o teste, desligue o carimbo só durante o comando: `alter table clinics disable trigger clinics_stamp_auto_close; update clinics set auto_close_since = now() - interval '3 days' where name = '<nome da clínica>'; alter table clinics enable trigger clinics_stamp_auto_close;`. Confirme com `select name, auto_close_since from clinics;`.
  4. Rodar `select public.fechar_dia_atendimentos();` no SQL Editor (a rotina roda sozinha no minuto 20 de cada hora).
  5. Resultado esperado: a Agendada vira **Faltou**; a Aguardando e a Em atendimento viram **Concluído**, aparecendo como "Na saída" na agenda, mas não na lista do dia seguinte. Consultas de hoje, ou de antes da data em que a opção foi ligada, não mudam.
- [ ] Caso **Confirmado**: repetir os passos 2 a 4 com uma consulta **Confirmado** de ontem. Resultado esperado: vira **Faltou**.
- [ ] Com a opção desligada, a rotina não muda nenhuma consulta.

## 7. Pontos que ninguém conseguiu conferir no navegador ainda

Estes foram escritos e testados só por testes automáticos. O testador deve olhar com atenção:

- [ ] **Contador andando.** Na sala de espera e em Em atendimento, os minutos sobem a cada minuto, **sem recarregar** a página.
- [ ] **Marca de pagamento depois de carregar.** A marca **A receber** / **Pago** aparece na agenda um instante depois de a agenda abrir (ela carrega à parte). Sem Financeiro, nunca aparece.
- [ ] **Voltar para a aba.** Deixar a aba da agenda em segundo plano por mais de 30 segundos, fazer uma mudança em outro computador (por exemplo **Chegou**) e voltar: as consultas e as marcas atualizam e a **rolagem da agenda não pula**.
- [ ] **`/agenda?finalizar=<id>`.** No prontuário, na faixa "Em atendimento desde...", clicar em **Finalizar**: leva à agenda e finaliza aquela consulta (a pergunta da evolução e depois a saída). Abrir o mesmo endereço com uma consulta que **não** está em atendimento: não finaliza nada.
- [ ] **Desfazer** depois de **Chegou**, **Finalizar** e **Concluir saída**: o aviso aparece, o botão funciona e a agenda e o painel atualizam na hora.

## 8. Ajuda

- [ ] Em **Ajuda > Agenda**, a seção **Fluxo do atendimento** descreve os passos, a sala de espera, a saída, a marca de pagamento e a opção de fechar o dia, e bate com o que se viu nos testes acima.
