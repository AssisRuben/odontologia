# Roteiro de homologação: cadastro e cobrança da plataforma (etapa 3)

Para quem vai testar: siga na ordem. Marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só dados de teste: nomes e e-mails inventados (por exemplo `teste+dono1@exemplo.com`) e o CPF de teste `529.982.247-25`. Nunca use dados reais de clínica.

"Colar no SQL Editor e clicar em Run" quer dizer: no Supabase, abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.

> **ATENÇÃO, ordem e momento do SQL.** O arquivo `supabase/2026-12-02-cadastro-cobranca.sql` só roda **depois** dos SQLs das etapas 1 (`2026-11-29-cargos-usuarios.sql`) e 2 (`2026-12-01-planos-admin.sql`), e **logo antes do merge deste PR**. Depois dele, o gatilho antigo do banco deixa de criar clínicas: quem se cadastrar precisa do código novo no ar. Por isso o SQL e o deploy vão juntos. **Nunca** rodar de novo os SQLs das etapas 1 e 2 depois dele (religariam o cadastro antigo). Este arquivo, sozinho, pode rodar mais de uma vez sem problema.

**Resumo da ordem:** (1) backup e conferências (item 0); (2) conta Asaas sandbox e variáveis no Coolify (item 2); (3) ajustes de Auth no Supabase (item 3); (4) rodar o SQL (item 1) e fazer o merge do PR na `develop`; (5) redeploy e rotina `assinaturas` (item 4); (6) plano público no Admin (item 5); (7) testes (itens 6 e 7).

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npm test` e `npm run test:rls`: precisam terminar sem falhas.
- [ ] Backup do banco da homologação. No plano Free o Supabase não guarda backups (Database > Backups fica vazio); fazer uma cópia com o Docker, usando a connection string do **Session pooler** (botão Connect do projeto), com a senha do banco:
  `docker run --rm postgres:17 pg_dump "<connection string>" --no-owner --no-privileges -n public -f - > "$HOME\Documentsackup-homolog.sql"`
  (erro de versão do servidor → trocar `postgres:17` pela versão indicada). Guardar o arquivo **fora** do repositório: ele tem dados e o repositório é público.
- [ ] Confirmar que os SQLs das etapas 1 e 2 já foram rodados (`select count(*) from platform_admins;` e `select count(*) from clinic_users;` rodam sem erro).
- [ ] SMTP próprio (Resend) já configurado no Supabase da homologação. É obrigatório: o e-mail embutido do Supabase permite pouquíssimos envios por hora e o cadastro depende de e-mail.
- [ ] Ter o login de admin da etapa 2 para usar `/admin`.

## 1. Rodar o SQL (logo antes do merge; fazer depois dos itens 2 e 3)

- [ ] Colar `supabase/2026-12-02-cadastro-cobranca.sql` no SQL Editor e clicar em Run. Deve terminar sem erro.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro.
- [ ] Conferir as tabelas novas: `select count(*) from subscription_payments;`, `... subscription_events;` e `... signup_attempts;` (cada uma roda no SQL Editor e devolve 0).
- [ ] Fazer o merge do PR na `develop` e esperar o deploy da homologação terminar.

## 2. Asaas sandbox e variáveis no Coolify

A conta é a do **Sistema Dental** (não a de uma clínica), em <https://sandbox.asaas.com>.

- [ ] No Asaas sandbox: Integrações > Chaves de API > gerar uma chave. Ela começa com `$aact_hmlg_`.
- [ ] Gerar um token aleatório para o webhook (no terminal):
  `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`
  O resultado tem 32 caracteres ou mais e não pode ter sequências numéricas (como `1234`). Se tiver, gerar de novo.
- [ ] No Coolify, aplicativo da homologação, variáveis de ambiente:
  - `ASSINATURA_ASAAS_API_KEY` = a chave do sandbox
  - `ASSINATURA_ASAAS_ENV` = `sandbox`
  - `ASSINATURA_ASAAS_WEBHOOK_TOKEN` = o token gerado
  - `APP_URL` = `https://homolog.sistemadental.com.br` (precisa ser o endereço público: o redirecionamento depois da confirmação do e-mail usa esse valor)
- [ ] **Redeploy** do aplicativo no Coolify (as variáveis só valem depois).
- [ ] No Asaas sandbox: Integrações > Webhooks > novo webhook:
  - URL: `https://homolog.sistemadental.com.br/api/webhooks/assinatura`
  - Token de autenticação: o mesmo token do passo acima
  - Eventos: os de cobrança (`PAYMENT_*`)
  - Marcar como ativo e fila sincronizada ligada, se perguntado.
- [ ] Nada a configurar sobre quando a fatura aparece: o Asaas gera as faturas da assinatura sempre **40 dias antes do vencimento** (não há ajuste na conta). Como o teste grátis é mais curto que isso, a 1ª fatura aparece logo que a assinatura é criada.

## 3. Supabase da homologação (Auth)

Em Authentication:

- [ ] Sign In / Providers > Email: **"Confirm email" LIGADO**.
- [ ] Emails > template **Confirm signup**: o link do botão/texto deve ser exatamente
  `{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=email`
- [ ] URL Configuration > **Site URL** = `https://homolog.sistemadental.com.br`
- [ ] URL Configuration > **Redirect URLs** inclui `https://homolog.sistemadental.com.br/auth/confirmar`
- [ ] SMTP Settings: o SMTP próprio (Resend) está ativo.

## 4. Rotina automática

- [ ] No Supabase, Database > Extensions: pg_cron e pg_net ativos (já estão na homologação).
- [ ] Colar `supabase/agendamentos.sql` no SQL Editor (com `v_app_url` e `v_secret` preenchidos como nos testes anteriores) e clicar em Run. Pode rodar de novo sem problema.
- [ ] Conferir: `select jobname, schedule, active from cron.job order by jobname;` mostra `assinaturas` com `0 * * * *` e `active = true`, junto com as outras quatro.
- [ ] (Opcional) Chamar a rotina à mão para conferir que responde (no PowerShell use `curl.exe`):
  `curl.exe -X POST https://homolog.sistemadental.com.br/api/cron/assinaturas -H "Authorization: Bearer <CRON_SECRET>"`
  Deve devolver contagens (`ativadas`, `reconciliadas`, `mudancas`, `apagados`, `confirmados`, `erros`), com `erros` = 0.

## 5. Plano público no Admin

- [ ] Em `/admin/planos`, criar (ou conferir) ao menos um plano **Público** e **Ativo**, com **preço** (por exemplo `Básico`, `99,90`, 14 dias de teste).
- [ ] Conferir: `select name, public, active, price_cents from plans where public and active;` (pelo menos uma linha com preço).
- [ ] Abrir `https://homolog.sistemadental.com.br/cadastro` em janela anônima: a página abre com os planos. (Se aparecer "Cadastro indisponível no momento.", falta o plano público e ativo com preço.)

## 6. Testes do cadastro

- [ ] **Cadastro com Pix/boleto.** Em `/cadastro`, passar pelos quatro passos (plano, clínica, você, pagamento) com: clínica `Clínica Teste Um`, CPF `529.982.247-25`, e-mail `teste+dono1@exemplo.com` (use um endereço que realmente receba e-mail, no formato de teste que você controle) e forma **Pix ou boleto**. Ao final, aparece "Quase lá!" com o aviso do e-mail. Não dá para entrar ainda.
- [ ] Conferir: `select name, status, signup_pending from clinics order by created_at desc limit 1;` mostra `signup_pending = true`.
- [ ] **Confirmação.** Abrir o e-mail e clicar no link: o sistema entra direto na `/agenda`, já logado. Repetir: `signup_pending` agora é `false`, situação `em_teste`.
- [ ] Clicar no mesmo link de novo: leva para o login com aviso de link inválido (sem erro feio).
- [ ] **E-mail repetido.** Tentar `/cadastro` de novo com o mesmo e-mail: recusa com "Este e-mail já tem cadastro. Entre com seu e-mail e senha.", sem criar outra clínica.
- [ ] **CPF repetido, sem teste grátis.** Cadastrar outra clínica (`Clínica Teste Dois`, e-mail `teste+dono2@exemplo.com`) com o **mesmo CPF** `529.982.247-25`. Depois de confirmar, `select name, status, trial_ends_at from clinics order by created_at desc limit 1;` mostra `trial_ends_at` igual a **hoje** (sem teste).
- [ ] **Limites.** (Opcional) Tentar mais de 3 cadastros com o mesmo e-mail no mesmo dia, ou mais de 5 do mesmo computador na hora: o sistema recusa com aviso para tentar mais tarde.
- [ ] **Cadastro com cartão.** Cadastrar `Clínica Teste Três` (CPF de teste diferente, válido e inventado, ou `529.982.247-25` se aceitar ficar sem teste) com a forma **Cartão**. O sistema **não** pede número de cartão em nenhum passo.
- [ ] **Cadastro não confirmado some em 7 dias.** (Opcional, teste por SQL) Fazer um cadastro e não confirmar; mudar a data: `update clinics set created_at = now() - interval '8 days' where signup_pending and name = 'Clínica Teste Quatro';` e chamar a rotina `assinaturas` (item 4). A clínica e o login somem.
- [ ] **Cadastro com e-mail confirmado por fora não some.** (Opcional, teste por SQL) Fazer outro cadastro (`Clínica Teste Cinco`) e, sem clicar no link, confirmar o e-mail pelo painel do Supabase (Authentication > Users > o usuário > Confirm email). Mudar a data como no item anterior e chamar a rotina: a clínica **não** some, `signup_pending` vira `false` e a resposta da rotina conta `confirmados` = 1. Na rodada seguinte da rotina, a assinatura dela é criada no Asaas.

## 7. Testes da cobrança

Use a clínica `Clínica Teste Um` (Pix/boleto), logada como Dono.

- [ ] **Fatura e link.** Abrir **Configurações > Plano e cobrança**: aparece o plano, a mensalidade e a situação "Em teste". A fatura e o link "Pagar a 1ª mensalidade" na faixa do teste aparecem assim que a assinatura é criada no Asaas (ele gera a fatura 40 dias antes do vencimento); a rotina `assinaturas` (de hora em hora, ou chamada à mão) também cria a assinatura se ela ainda não existir. Conferir no painel do Asaas sandbox a assinatura da clínica, com valor igual ao do plano e 1º vencimento no fim do teste.
- [ ] A faixa no alto da tela mostra "Teste grátis: faltam N dias." com o link **Pagar a 1ª mensalidade** (só para o Dono; um Dentista não vê o link).
- [ ] **Pagar no sandbox.** Abrir o link da fatura e pagar (no sandbox do Asaas, na própria página de cobrança ou pelo painel: "Receber em dinheiro"/simular pagamento). Em poucos minutos a situação vira **Ativa** e a faixa some. Na tela do plano, a fatura aparece como paga.
- [ ] **Vencer sem pagar, clínica que já pagou → atrasada.** O Asaas não aceita vencimento no passado e só gera a próxima fatura 40 dias antes; a cobrança vira "vencida" (OVERDUE) só no dia seguinte ao vencimento. Para não esperar um mês: no painel do Asaas sandbox, na **assinatura** da clínica, mudar o **próximo vencimento** para **hoje** (o Asaas gera na hora a fatura de hoje e o webhook a traz para o sistema) e, para encurtar a tolerância nesta clínica de teste, `update clinics set grace_days = 2 where name = '<nome da clínica>';`. **No dia seguinte**, na ficha do Admin, **Atualizar do Asaas**: a clínica vira **Em atraso**. O Dono vê "Há uma mensalidade em atraso." com **Pagar agora**; o sistema continua totalmente liberado; o Dentista não vê a faixa.
- [ ] **Atraso além da tolerância → suspensa.** **Dois dias** depois do vencimento (com `grace_days = 2`), **Atualizar do Asaas**: a situação vira **Suspensa**, com faixa "Conta suspensa. O sistema está em modo somente leitura..." e botão **Pagar agora**. Dá para ler tudo e a tela de Plano e cobrança continua funcionando (pagar, trocar a forma, cancelar). Pagar a fatura: volta a **Ativa**. No fim, `update clinics set grace_days = 10 where name = '<nome da clínica>';`.
- [ ] **Teste vencido sem pagamento → suspensa** (mostra a tela de suspensa no mesmo dia, sem esperar). Na clínica `Clínica Teste Dois` ou em outra clínica em teste, sem nenhum pagamento: `update clinics set trial_ends_at = (now() at time zone 'America/Sao_Paulo')::date - 1 where name = 'Clínica Teste Dois';` e chamar a rotina: situação **Suspensa**, com a faixa "Conta suspensa. O sistema está em modo somente leitura; seus dados continuam disponíveis." e (para o Dono, quando há fatura) o botão **Pagar agora**. (Rodar só na homologação, só em clínica de teste.)
- [ ] **Trocar a forma de pagamento.** Em Plano e cobrança, trocar de Pix/boleto para Cartão e voltar: aparece "Forma de pagamento atualizada." e no Asaas sandbox o tipo da assinatura muda. Nenhum campo de cartão aparece em nenhuma tela do sistema.
- [ ] **Cancelar, com período pago.** Numa clínica que já pagou, clicar em **Cancelar assinatura** e confirmar. Aparece "Assinatura cancelada: o acesso continua até (data)", a data é o dia anterior ao próximo vencimento, a situação continua Ativa, a faixa informa o acesso até a data e a assinatura some do Asaas sandbox. Para conferir o fim: `update clinics set cancel_at = (now() at time zone 'America/Sao_Paulo')::date - 1 where name = '<nome da clínica>';` e chamar a rotina `assinaturas`: situação **Cancelada**, somente leitura.
- [ ] **Cancelar, durante o teste.** Numa clínica em teste e sem pagamento, cancelar: vira **Cancelada** na hora. Na ficha do Admin, a data de apagamento é a de hoje + 90 dias.
- [ ] **Admin: estender teste.** Em `/admin`, na ficha de uma clínica em teste com assinatura, **Estender teste** para uma data futura. Conferir no painel do Asaas sandbox que o **vencimento da assinatura** acompanhou a nova data **e** que a **fatura pendente já gerada** (a 1ª mensalidade, se já apareceu) também passou a vencer na nova data. Na ficha, a fatura aparece com o vencimento novo.
- [ ] **Admin: estender teste de uma clínica suspensa pela cobrança.** Na `Clínica Teste Dois` (suspensa porque o teste venceu sem pagamento, item acima), a ficha mostra **Estender teste** e não mostra **Reativar**. Estender para uma data futura: a situação volta a **Em teste**, a fatura vencida passa a vencer na nova data no Asaas sandbox (e aparece "Em aberto" na ficha), e a faixa volta a "Teste grátis: faltam N dias.". Numa clínica suspensa ou em atraso que **já pagou** alguma fatura, nem **Reativar** nem **Estender teste** aparecem: ela volta pagando.
- [ ] **Admin: trocar plano.** Trocar o plano da clínica por outro de preço diferente: conferir no Asaas sandbox que o **valor da assinatura** mudou para o preço do novo plano. Numa clínica **em teste** (nenhuma fatura paga), a **1ª fatura já gerada** também passa ao preço novo; numa clínica que já pagou, as faturas já geradas ficam com o valor delas e o preço novo vale das próximas em diante.
- [ ] **Admin: plano gratuito para pago.** Numa clínica ativa num plano gratuito (sem assinatura), trocar para um plano com preço: o plano muda e a ficha mostra o aviso "Plano trocado. A clínica está sem assinatura: use "Gerar assinatura".". Clicar em **Gerar assinatura** e conferir a assinatura no Asaas sandbox.
- [ ] **Suporte na clínica.** Entrar como a clínica pelo Admin e trocar a forma de pagamento em Plano e cobrança: na ficha da clínica, a auditoria mostra a troca com o nome do admin.
- [ ] **Admin: cobrança na ficha.** A ficha da clínica mostra a cobrança (assinatura e faturas) e as ações ligadas ao Asaas funcionam sem erro. Nenhuma tela do Admin mostra número de cartão.
- [ ] **Webhook.** No painel do Asaas sandbox, em Webhooks, a fila não mostra falhas (códigos 401/500). Um webhook com token errado é recusado (`curl.exe -X POST https://homolog.sistemadental.com.br/api/webhooks/assinatura -H "asaas-access-token: errado" -d "{}"` devolve 401).

## 8. Conferência do cartão (decide se o plano de reserva basta)

O sistema nunca recebe o número do cartão: a clínica paga a **1ª fatura** pelo link do Asaas e o Asaas cobra as seguintes **no mesmo cartão**. Este teste confirma que isso realmente acontece no sandbox.

- [ ] Numa clínica com forma **Cartão** (a `Clínica Teste Três`), abrir a fatura em Plano e cobrança > **Pagar agora** e pagar com um cartão de teste do sandbox do Asaas (a lista de cartões de teste está na documentação do Asaas; use só esses números de teste).
- [ ] No painel do Asaas sandbox, abrir a assinatura dessa clínica e conferir que o cartão ficou **salvo** nela e que a **próxima cobrança** está agendada no mesmo cartão e será cobrada **sozinha**, sem a clínica precisar pagar de novo.
- [ ] Se **não** ficar assim (a próxima fatura chega pedindo pagamento de novo, ou o cartão não aparece na assinatura): **parar, anotar o que o painel mostra e falar com o dono antes da produção.** Neste caso o plano de reserva é a clínica pagar a fatura todo mês pelo link, e quem decide se isso basta é o dono.

## 9. Produção (no fim de todas as etapas)

A produção só acontece depois de concluídas todas as etapas do projeto, **com autorização do dono por escrito**, e com backup recente conferido.

- [ ] O dono autorizou por escrito. Backup recente conferido.
- [ ] Mesma ordem da homologação: SQLs das etapas 1, 2 e 3 (nessa ordem, uma vez cada), `supabase/agendamentos.sql` com o endereço e o `CRON_SECRET` da produção.
- [ ] Conta Asaas de **produção** do Sistema Dental: chave de produção em `ASSINATURA_ASAAS_API_KEY` e `ASSINATURA_ASAAS_ENV` = `production`; novo token em `ASSINATURA_ASAAS_WEBHOOK_TOKEN`; `APP_URL` = endereço público da produção. Redeploy.
- [ ] Webhook no Asaas de produção apontando para o domínio de produção (`.../api/webhooks/assinatura`), com o token e os eventos `PAYMENT_*`.
- [ ] Supabase da produção: "Confirm email" ligado, template "Confirm signup" com o link do item 3, Site URL e Redirect URLs com o domínio de produção, SMTP próprio.
- [ ] Plano público e ativo com preço criado no Admin da produção antes de divulgar o `/cadastro`.
- [ ] Repetir em produção, com uma clínica de teste e valor baixo, o cadastro, a confirmação e o pagamento da primeira fatura, e depois cancelar a clínica de teste.
