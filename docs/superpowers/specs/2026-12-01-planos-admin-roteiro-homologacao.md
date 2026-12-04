# Roteiro de homologação: planos, Admin e situações da clínica

Para quem vai testar: siga na ordem. Marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só dados de teste (nomes e e-mails inventados, por exemplo `teste+admin@exemplo.com`).

O arquivo de SQL é `supabase/2026-12-01-planos-admin.sql`. "Colar no SQL Editor e clicar em Run" quer dizer: no Supabase, abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.

> **ATENÇÃO, ordem dos SQLs.** Este arquivo (etapa 2) só pode rodar **depois** do SQL da etapa 1 (`2026-11-29-cargos-usuarios.sql`). E o SQL da etapa 1 **nunca** pode rodar de novo depois deste: ele devolveria as funções de acesso antigas, os cadastros novos ficariam sem data de teste e, se este arquivo fosse rodado outra vez depois disso, essas clínicas cairiam no plano gratuito Fundadora. Ordem certa, cada um uma vez: **etapa 1 → etapa 2**. Este arquivo da etapa 2, sozinho, pode rodar mais de uma vez sem problema.

**Homologação:** (1) backup e conferências (item 0); (2) rodar o SQL na homologação (item 1); (3) criar o primeiro admin (item 2); (4) fazer o merge do PR na `develop` e aguardar o deploy da homologação; (5) testes (itens 3 a 7).

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npm run test:rls` e `npm test`: precisam terminar sem falhas.
- [ ] Confirmar que existe um backup recente do banco da homologação (Supabase > Database > Backups) e anotar a data.
- [ ] Confirmar que o SQL da etapa 1 já foi rodado na homologação (existe a tabela `clinic_users`: `select count(*) from clinic_users;` roda sem erro).
- [ ] Anotar quantas clínicas existem hoje: `select count(*) from clinics;`.
- [ ] Ter uma **clínica de teste** com Dono, um Dentista e uma Recepção de teste. Anotar o `id` dela: `select id, name from clinics;`.

## 1. Rodar o SQL

- [ ] Colar `supabase/2026-12-01-planos-admin.sql` no SQL Editor e clicar em Run. Deve terminar sem erro.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro.
- [ ] Conferir as clínicas e planos (colar e clicar em Run):
  `select c.name, c.status, p.name from clinics c left join plans p on p.id = c.plan_id;`
  Todas as clínicas que já existiam devem aparecer com status `ativa` e plano `Fundadora`.
- [ ] Conferir a contagem: `select status, count(*) from clinics group by 1;` deve mostrar o mesmo total do item 0, todo em `ativa`.
- [ ] **Nunca** rodar de novo `2026-11-29-cargos-usuarios.sql` (nem os SQLs antigos de antes dele) depois deste arquivo.
- [ ] Entrar na clínica de teste como Dono: tudo funciona como antes, sem faixa de aviso (clínica ativa, plano Fundadora com todos os módulos).

## 2. Criar o primeiro admin

O arquivo `.env.local` deste projeto aponta para a homologação, mas confira antes: a chave e o endereço devem ser os do Supabase da **homologação**, nunca os da produção.

- [ ] No terminal, na pasta do projeto, rodar (trocando e-mail e senha por valores de teste):
  `node --env-file=.env.local scripts/criar-admin.mjs teste+admin@exemplo.com UmaSenhaDeTeste123 "Admin Teste"`
- [ ] Deve aparecer a mensagem de sucesso (sem erro). Esse login **não** ganha clínica própria.
- [ ] Entrar no sistema com esse e-mail e senha e abrir `/admin`: aparece a tela **Clínicas**.

## 3. Planos e clínicas no Admin

- [ ] Em `/admin`, a lista mostra as clínicas, com plano, situação, fim do teste e dentistas. Testar a busca por nome e os filtros de situação e de plano.
- [ ] A seção **Clínicas a apagar** só aparece quando alguma clínica cancelada já passou do prazo de 90 dias. Neste teste ela normalmente **não** aparece, e isso não é falha.
- [ ] Em `/admin/planos`, conferir que o plano Fundadora aparece.
- [ ] Clicar em **Novo plano**: nome **Básico**, preço `99,90`, **Máximo de dentistas** = 2, dias de teste 14. Deixar **Estoque** desmarcado. Os módulos essenciais (Agenda, Pacientes, Prontuário, Orçamentos, Financeiro, Relatórios, Configurações) aparecem marcados e travados. Marcar **Público** e **Ativo** e clicar em **Salvar**. O plano aparece na lista.
- [ ] Abrir a ficha da clínica de teste (clicar nela na lista), em **Plano** escolher **Básico** e clicar em **Trocar plano**. Aparece "Plano alterado."
- [ ] Entrar na clínica de teste como Dono (outra janela ou janela anônima): o **Estoque** sumiu do menu, mesmo para o Dono. Em Configurações > Cargos, a linha do Estoque mostra "Não incluso no seu plano".
- [ ] Abrir `/estoque` pelo endereço: aparece o aviso de sem acesso.
- [ ] Em Configurações > Profissionais, deixar a clínica de teste com 2 dentistas e tentar cadastrar um **terceiro**: é recusado com "Seu plano permite até 2 dentistas. Fale com o suporte para mudar de plano."
- [ ] Voltar ao Admin e trocar a clínica de teste para o plano **Fundadora**: o Estoque volta e o terceiro dentista passa a ser aceito (apagar ou desativar o dentista extra depois).

## 4. Suspender e reativar

- [ ] Na ficha da clínica de teste, clicar em **Suspender** e confirmar. A situação vira Suspensa.
- [ ] Como **Dono** da clínica de teste: aparece a faixa "Conta suspensa. O sistema está em modo somente leitura; seus dados continuam disponíveis." Dá para abrir e ler tudo, mas os botões de criar, editar, salvar e apagar não funcionam (ou não aparecem).
- [ ] Como **Dentista** da clínica de teste: a mesma faixa e o mesmo modo somente leitura.
- [ ] WhatsApp automático parado: criar (antes de suspender, ou depois reativar e suspender de novo) uma consulta de teste e conferir que as mensagens automáticas agendadas **não** saem, e que a resposta automática de confirmação e o agente de IA não respondem. Por outro lado, uma mensagem recebida de paciente continua aparecendo na tela de Mensagens, e a resposta "1" ou "2" de um paciente ainda atualiza a consulta.
- [ ] Na ficha, clicar em **Reativar** e confirmar. A faixa some, o sistema volta a permitir alterações, e o WhatsApp automático volta a funcionar.
- [ ] (Opcional, só com uma clínica de teste descartável) **Cancelar**: pede para digitar o nome da clínica; só habilita o botão **Confirmar cancelamento** quando o nome está igual. A clínica fica em somente leitura e aparece em **Clínicas a apagar** quando o prazo vencer. **Não** cancelar a clínica de teste principal.

## 5. Teste grátis acabando

> **SÓ NA CLÍNICA DE TESTE, NA HOMOLOGAÇÃO. NUNCA NA PRODUÇÃO.** Troque `<id da clínica de teste>` pelo id anotado no item 0.

- [ ] Colar no SQL Editor e clicar em Run:
  `update clinics set status = 'em_teste', trial_ends_at = (now() at time zone 'America/Sao_Paulo')::date + 3 where id = '<id da clínica de teste>';`
  Entrar como Dono: faixa "Teste grátis: faltam 3 dias." (com `+ 1`: "Teste grátis: falta 1 dia."; com `(now() at time zone 'America/Sao_Paulo')::date`: "Último dia do teste grátis.")
- [ ] Colar e rodar:
  `update clinics set status = 'em_teste', trial_ends_at = (now() at time zone 'America/Sao_Paulo')::date - 1 where id = '<id da clínica de teste>';`
  Recarregar a tela: faixa "O teste grátis terminou. O sistema está em modo somente leitura." e tudo só para leitura.
- [ ] No Admin, na ficha da clínica de teste, em **Teste** escolher uma data futura em "Novo fim do teste" e clicar em **Estender teste**. Aparece "Teste estendido." Na clínica, a faixa volta a mostrar os dias que faltam e dá para alterar de novo.
- [ ] (Opcional) Pôr a situação `atrasada` e conferir que só o **Dono** vê a faixa "Há uma mensalidade em atraso." (o Dentista não vê). Em `atrasada` o sistema continua liberado:
  `update clinics set status = 'atrasada' where id = '<id da clínica de teste>';`
- [ ] Ao final, devolver a clínica ao normal pelo Admin (Reativar) ou com: `update clinics set status = 'ativa' where id = '<id da clínica de teste>';`

## 6. Entrar como a clínica (suporte)

- [ ] Logado como admin, na ficha da clínica de teste, clicar em **Entrar como esta clínica**. O sistema abre na clínica.
- [ ] Aparece uma faixa fixa sob a barra de cima: "Você está como (nome da clínica) (suporte) — Sair".
- [ ] O admin enxerga e usa a clínica como Dono (dentro do plano e da situação dela: se a clínica está suspensa, só lê).
- [ ] Clicar em **Sair** na faixa: sai da clínica e a faixa some (deve voltar para o Admin).
- [ ] Na ficha da clínica, em **Auditoria**, aparecem os eventos de entrada e de saída do suporte, com o nome do admin, e também os de troca de plano, suspensão e teste feitos antes. Conferir que não há nome nem dado de paciente nesses registros.
- [ ] Em **Usuários** da ficha: lista os usuários da clínica com cargo e e-mail.

## 7. Quem não é admin

- [ ] Com o login Dono (ou Dentista) da clínica de teste, abrir `/admin` pelo endereço: o sistema leva para `/agenda`. Também `/admin/planos` e `/admin/clinicas/<qualquer id>`.
- [ ] Sem estar logado, abrir `/admin`: vai para a tela de login.
- [ ] Um cadastro novo de clínica (e-mail de teste) nasce com situação em teste, com a data de fim do teste preenchida e plano público. Conferir: `select name, status, trial_ends_at from clinics order by created_at desc limit 1;`

## 8. Produção (no fim de todas as etapas)

A produção está adiada: será feita só depois de concluídas todas as etapas do projeto, e **só com autorização do dono**, por escrito, e com backup recente conferido.

- [ ] O dono autorizou por escrito.
- [ ] Backup recente conferido.
- [ ] Rodar na produção, **na ordem e uma vez cada**: SQL da etapa 1 (`2026-11-29-cargos-usuarios.sql`), depois SQL da etapa 2 (`2026-12-01-planos-admin.sql`), depois os das etapas seguintes. **Nunca** voltar a rodar o SQL da etapa 1 depois da etapa 2.
- [ ] Conferir as clínicas existentes: `select c.name, c.status, p.name from clinics c left join plans p on p.id = c.plan_id;` (todas `ativa` e `Fundadora`).
- [ ] Criar o admin com `node --env-file=.env.local scripts/criar-admin.mjs`, mas agora com as chaves da **produção** e o e-mail real do dono. Não usar o SQL de simular teste vencido na produção.
- [ ] Entrar com a conta de uma clínica atual: deve funcionar como antes, sem faixa.
- [ ] **Antes de abrir o cadastro de clínicas novas**: no Admin, em **Planos**, criar ao menos um plano **público** e **ativo** (a Fundadora não é pública). Sem ele, o cadastro em `/register` cria a clínica sem plano até a etapa 3. Conferir: `select name, public, active from plans where public and active;` (pelo menos uma linha).

> **Depois do SQL do fluxo de atendimento (`2026-12-03-fluxo-atendimento.sql`):** nunca rode de novo `2026-11-29-cargos-usuarios.sql`, `2026-12-01-planos-admin.sql` nem `2026-12-02-cadastro-cobranca.sql`. O de planos refaz as permissões da tabela `clinics` e tira a de `auto_close_since`. Se a etapa 2 for rodada de novo, rode `2026-12-03-fluxo-atendimento.sql` outra vez em seguida.
