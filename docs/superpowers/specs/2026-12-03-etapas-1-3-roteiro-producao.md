# Roteiro de produção: etapas 1 a 3 (cargos, planos e Admin, cadastro e cobrança)

Para quem vai aplicar: siga na ordem e marque cada item. Se algo não bater, **pare** e anote o que apareceu na tela antes de seguir. Este roteiro mexe no banco da produção, que tem dados reais. Nada daqui é teste: os testes já foram feitos na homologação, com os roteiros de cada etapa.

- **Produção:** projeto Supabase `sistemadental-prod`, endereço `https://app.sistemadental.com.br`, aplicativo de produção no Coolify (branch `main`).
- **Código:** PR da branch `release/etapas-1-3-producao` para a `main`. É a develop inteira, com os conflitos da main já resolvidos.
- **Repositório público:** não cole chaves, senhas, `CRON_SECRET` nem dados da clínica em PRs, issues ou commits.

O roteiro tem quatro partes:
- **A:** preparar, sem efeito para quem usa o sistema. Pode ser feita em qualquer dia.
- **B:** janela de atualização. Tudo seguido, num horário sem atendimento.
- **C:** conferências logo depois.
- **D:** antes de divulgar o cadastro.

> **Subir antes da conta Asaas de produção ficar pronta.** Pode. Pule A2, as três variáveis `ASSINATURA_ASAAS_*` de A3 (deixe-as sem criar), B9 e a parte D. Cargos, usuários, Admin e o plano Fundadora funcionam sem o Asaas. Enquanto não houver plano público com preço, `/cadastro` mostra "Cadastro indisponível no momento." e nenhuma clínica nova entra. **Não** troque nenhuma clínica para um plano com preço antes da conta: o Admin responde que não conseguiu falar com o Asaas e nada muda. Quando a conta for aprovada, faça A2, as variáveis de A3 (com redeploy), B9 e a parte D.

## A. Preparar (qualquer dia antes da janela)

### A1. Autorização
- [ ] O dono autorizou por escrito (mensagem) a aplicar as etapas 1 a 3 na produção.

### A2. Conta Asaas de produção do Sistema Dental
É uma conta **própria do Sistema Dental**, em <https://www.asaas.com>. Não é a conta Asaas de nenhuma clínica, nem a do sandbox.

- [ ] Conta criada e **aprovada** pelo Asaas. A aprovação pede documentos e pode levar alguns dias, por isso este passo vem primeiro.
- [ ] Em Integrações > Chaves de API, gerar uma chave de produção. Ela começa com `$aact_prod_`. Guarde a chave só no Coolify, nunca em arquivo do projeto.
- [ ] Gerar um token para o webhook, no terminal:
  `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`
  O token não pode ter sequências numéricas (como `1234`). Se tiver, gere de novo.

### A3. Variáveis no Coolify (aplicativo de produção)
- [ ] Criar ou conferir as variáveis:
  - `ASSINATURA_ASAAS_API_KEY` = a chave de produção, com **"Is Literal" marcado**. A chave começa com `$`: sem essa opção, o valor fica vazio e o sistema responde "Não foi possível falar com o Asaas".
  - `ASSINATURA_ASAAS_ENV` = `production`
  - `ASSINATURA_ASAAS_WEBHOOK_TOKEN` = o token gerado
  - `APP_URL` = `https://app.sistemadental.com.br` (já existe; conferir)
  - `CRON_SECRET`: já existe; anote onde encontrá-lo, porque ele é usado no item B8.
- [ ] Não precisa de redeploy agora: o deploy do merge (B7) já usa as variáveis novas.

### A4. Supabase da produção (Auth), sem ligar a confirmação ainda
Em Authentication:

- [ ] URL Configuration > **Site URL** = `https://app.sistemadental.com.br`
- [ ] URL Configuration > **Redirect URLs**, incluir as duas linhas:
  - `https://app.sistemadental.com.br/definir-senha` (convite e link de senha)
  - `https://app.sistemadental.com.br/auth/confirmar` (confirmação do cadastro)
- [ ] SMTP Settings: o SMTP próprio (Resend) está ativo, com o remetente da produção.
- [ ] Emails, templates em português, iguais aos da homologação:
  - **Invite user** (convite de usuário).
  - **Reset password**, usado por "Enviar link de senha".
  - **Confirm signup**, com o link exatamente assim:
    `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=email`
- [ ] **Não** ligar "Confirm email" agora. Isso fica para o item B6: com o código antigo no ar, quem se cadastrasse ficaria preso esperando um e-mail que o código antigo não trata.

### A5. Conferências do banco da produção (só leitura)
No SQL Editor da produção, anotar os resultados:

- [ ] Logins de hoje: `select count(distinct user_id) from professionals where user_id is not null;`
- [ ] Clínicas de hoje: `select count(*) from clinics;`
- [ ] Policies de storage: `select policyname from pg_policies where schemaname = 'storage';`
- [ ] Um login por clínica e uma clínica por login. As duas consultas abaixo devem voltar **vazias**:
  `select clinic_id from professionals where user_id is not null group by 1 having count(distinct user_id) > 1;`
  `select user_id from professionals where user_id is not null group by 1 having count(distinct clinic_id) > 1;`
  Se alguma voltar com linhas, pare e fale com o desenvolvedor antes da janela.

## B. Janela de atualização (tudo seguido, sem atendimento acontecendo)

> **Ordem dos SQLs, uma vez cada:** etapa 1 → etapa 2 → etapa 3 → excluir-paciente. **Nunca** rodar de novo um SQL de etapa anterior depois do seguinte. Também nunca rodar de novo os SQLs antigos de 2026-11-02 a 2026-11-05: eles devolvem as funções e as policies antigas.

### B1. Backup
O plano Free não guarda backups no painel. Faça uma cópia com o Docker:

- [ ] No Supabase da produção, botão **Connect** > **Session pooler**: copiar a connection string e trocar `[YOUR-PASSWORD]` pela senha do banco.
- [ ] No PowerShell:
  `docker run --rm -v "$HOME\Documents:/backup" postgres:17 pg_dump "<connection string>" --no-owner --no-privileges -n public -n auth -f /backup/backup-producao-AAAA-MM-DD.sql`
  O próprio pg_dump grava o arquivo. Não use `>` no PowerShell, que grava em UTF-16.
  - Erro de versão do servidor: troque `postgres:17` pela versão que a mensagem indicar.
  - Erro de permissão no schema `auth`: rode sem `-n auth` e avise o desenvolvedor.
- [ ] Conferir que o arquivo **não está vazio** (tem vários MB) e guardar **fora** do repositório: ele tem dados reais.

### B2. SQL da etapa 1: cargos e usuários
- [ ] Colar `supabase/2026-11-29-cargos-usuarios.sql` no SQL Editor e clicar em **Run**. Deve terminar sem erro.
  - Se parar dizendo que há mais de um login numa clínica, nada foi alterado. Pare e fale com o desenvolvedor.
- [ ] Ler os avisos (NOTICE). Se houver policies de storage com outros nomes, anote: são só avisadas, não apagadas.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro.
- [ ] `select count(*) from clinic_users;` deve dar o mesmo número de logins anotado em A5.
- [ ] Na consulta de policies de storage de A5, as policies dos buckets `anneOdonto` e `expense-receipts` aparecem com os nomes novos (`_ler`, `_inserir`, `_apagar`) no lugar de `_select`, `_insert` e `_delete`. As outras continuam iguais.
- [ ] **Não** fazer o teste de apagar o único Dono, que era só da homologação.

### B3. SQL da etapa 2: planos, Admin e situações
- [ ] Colar `supabase/2026-12-01-planos-admin.sql` e clicar em **Run**. Rodar uma segunda vez. Os dois sem erro.
- [ ] `select c.name, c.status, p.name from clinics c left join plans p on p.id = c.plan_id;` deve mostrar todas as clínicas em `ativa` com o plano `Fundadora`.
- [ ] `select status, count(*) from clinics group by 1;` deve dar o mesmo total de A5, todo em `ativa`.

### B4. SQL da etapa 3: cadastro e cobrança
A partir daqui o cadastro antigo deixa de criar clínica. Siga sem pausa até o deploy (B7).

- [ ] Colar `supabase/2026-12-02-cadastro-cobranca.sql` e clicar em **Run**. Rodar uma segunda vez. Os dois sem erro.
- [ ] As três tabelas novas devem existir e voltar 0: `select count(*) from subscription_payments;`, `select count(*) from subscription_events;` e `select count(*) from signup_attempts;`.

### B5. Excluir paciente, de novo
O SQL da etapa 1 recria a permissão de apagar paciente direto. Este arquivo a retira de novo e faz a exclusão passar a exigir permissão de alterar pacientes.

- [ ] Colar `supabase/2026-12-03-excluir-paciente.sql` e clicar em **Run**. Deve terminar sem erro.
- [ ] `select policyname from pg_policies where tablename = 'patients';` **não** pode ter `patients_apagar`.

### B6. Ligar a confirmação de e-mail
- [ ] Em Authentication > Sign In / Providers > Email: ligar **"Confirm email"**.

### B7. Código
- [ ] Fazer o merge do PR `release/etapas-1-3-producao` → `main` (não apagar a branch `develop`).
- [ ] Aguardar o deploy da produção terminar no Coolify.

### B8. Rotinas automáticas
- [ ] Copiar `supabase/agendamentos.sql` e preencher:
  - `v_app_url` = `https://app.sistemadental.com.br`
  - `v_secret` = o `CRON_SECRET` do Coolify da **produção**
- [ ] Colar o arquivo preenchido no SQL Editor e clicar em **Run**. Não salve o arquivo preenchido no projeto.
- [ ] `select jobname, schedule, active from cron.job order by jobname;` deve mostrar **5 linhas**, entre elas `assinaturas | 0 * * * * | true`.

### B9. Webhook do Asaas de produção
- [ ] No Asaas de produção do Sistema Dental, em Integrações > Webhooks, criar um webhook novo:
  - URL: `https://app.sistemadental.com.br/api/webhooks/assinatura`
  - Token de autenticação: o mesmo de `ASSINATURA_ASAAS_WEBHOOK_TOKEN`
  - Eventos: os de cobrança (`PAYMENT_*`)
  - Ativo; com fila sincronizada, se perguntar.

### B10. Primeiro admin da produção
- [ ] Criar um arquivo **fora do projeto**, por exemplo `$HOME\Documents\prod-admin.env`, com duas linhas: `NEXT_PUBLIC_SUPABASE_URL=` (endereço do `sistemadental-prod`) e `SUPABASE_SERVICE_ROLE_KEY=` (chave service_role da produção, em Project Settings > API Keys).
- [ ] Na pasta do projeto:
  `node --env-file="$HOME\Documents\prod-admin.env" scripts/criar-admin.mjs <seu e-mail> <senha forte> "<seu nome>"`
  Use um e-mail que **não** seja o login da clínica. O admin não pode ser usuário de clínica.
- [ ] **Apagar** o arquivo `prod-admin.env` logo depois.

## C. Conferências (logo depois da janela)

- [ ] Entrar com o login da clínica atual: entra como **Dono**, sem faixa de aviso, com menu e Configurações completos. Agenda, pacientes e financeiro iguais aos de antes.
- [ ] Em Configurações > Usuários, o login aparece como Dono. Em Configurações > Cargos, aparecem Dono, Dentista e Recepcionista.
- [ ] Abrir um paciente, editar e salvar algo simples. A alteração é gravada.
- [ ] Com o login de admin, abrir `/admin`: a clínica aparece **Ativa** no plano **Fundadora**.
- [ ] Abrir `https://app.sistemadental.com.br/cadastro` numa janela anônima. Mostrar "Cadastro indisponível no momento." é o esperado enquanto não houver plano público (item D1).
- [ ] Depois da próxima hora cheia, conferir que a rotina respondeu:
  `select status_code, content, created from net._http_response order by created desc limit 5;`
  A linha da hora cheia (minuto 00) deve ter `200` e conteúdo com `"ativadas"`. Se vier `401`, o `CRON_SECRET` de B8 está errado: rodar B8 de novo com o valor certo.

## D. Antes de divulgar o cadastro

### D1. Planos de venda
- [ ] Em `/admin/planos`, criar os planos de venda: nome, preço, máximo de dentistas, dias de teste e módulos. Marque **Público** e **Ativo**.
- [ ] `select name, public, active, price_cents from plans where public and active;` deve ter pelo menos uma linha com preço.
- [ ] `/cadastro` em janela anônima deve mostrar os planos.

### D2. Uma volta completa com dinheiro de verdade (valor baixo)
- [ ] Criar no Admin um plano "Teste interno", **Público** e **Ativo**, com preço `5,00` (o mínimo que o Asaas aceita) e 1 dia de teste. Ele fica público só durante este teste.
- [ ] Fazer um cadastro real em `/cadastro`:
  - Plano: "Teste interno".
  - Nome da clínica: "Teste interno".
  - Um e-mail seu, que recebe de verdade.
  - Forma Pix/boleto.
  - O CPF usado perde o teste grátis num próximo cadastro: escolha um documento que não vá ser usado por uma clínica de verdade.
- [ ] Logo depois do cadastro, no Admin, **desmarcar Público** do plano "Teste interno".
- [ ] Confirmar o e-mail: deve entrar direto na agenda.
- [ ] No painel do Asaas de produção, a assinatura e a 1ª fatura devem ser de R$ 5,00.
- [ ] Pagar a 1ª fatura por Pix, em Configurações > Plano e cobrança > **Pagar agora**. Em poucos minutos a clínica vira **Ativa** e a fatura aparece paga.
- [ ] No painel do Asaas, em Webhooks, não deve haver falhas.
- [ ] No Admin, **Cancelar** a clínica "Teste interno". A assinatura deve sumir do Asaas.
- [ ] (Opcional) Estornar o Pix de R$ 5,00 no painel do Asaas. Desativar o plano "Teste interno".

### D3. Equipe
- [ ] Convidar a equipe real, um a um, em Configurações > Usuários, com o cargo de cada pessoa.

## Se algo der errado

- **Erro num SQL (B2 a B5):** os arquivos param sem deixar coisa pela metade, e podem rodar de novo depois de corrigido. Anote a mensagem e fale com o desenvolvedor. Não pule para o próximo SQL.
- **O sistema não abre depois do deploy:** no GitHub, usar **Revert** no PR da `main` e aguardar o deploy. O banco já atualizado funciona com o código antigo, exceto o cadastro de clínica nova, que fica parado até o código novo voltar.
- **Perda de dados ou problema sério no banco:** o último recurso é o backup de B1, que só deve ser restaurado junto com o desenvolvedor.
