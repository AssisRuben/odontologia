# Dental App

Sistema de gestão para clínica odontológica: agenda, pacientes (prontuário, odontograma, anamnese, orçamentos, documentos), financeiro, prótese, estoque e relatórios.

**Stack:** Next.js 16 · React 19 · Tailwind CSS v4 · Supabase (banco Postgres, login e armazenamento de arquivos)

---

## Como rodar o projeto do zero

Você vai precisar de:
- [Node.js](https://nodejs.org) 20 ou mais recente
- [Git](https://git-scm.com)
- Uma conta gratuita no [Supabase](https://supabase.com)

### 1. Baixar o código

```bash
git clone https://github.com/AssisRuben/odontologia.git
cd odontologia
npm install
```

### 2. Criar o banco no Supabase

1. Entre em [supabase.com/dashboard](https://supabase.com/dashboard) e clique em **New project**.
   Escolha um nome, defina uma senha para o banco (guarde-a) e a região **South America (São Paulo)**.
2. Espere o projeto terminar de ser criado (1–2 minutos).
3. No menu lateral, abra **SQL Editor** → **New query**.
4. Copie **todo** o conteúdo do arquivo [`supabase/schema.sql`](supabase/schema.sql), cole no editor e clique em **Run**.
   Deve aparecer *"Success. No rows returned"*. Isso cria todas as tabelas, permissões, o bucket de documentos e as funções do cadastro. O cadastro de clínica passa pela rota `/cadastro` (servidor), não por gatilho do banco.
5. No menu lateral, abra **Authentication** → **Sign In / Providers** → **Email** e deixe **"Confirm email" LIGADO**: o cadastro só libera a clínica depois do link do e-mail, que passa por `/auth/confirmar`. Configure o template "Confirm signup" e as Redirect URLs (incluindo `http://localhost:3000/auth/confirmar` para testar localmente) como em "Cadastro e cobrança da plataforma", mais abaixo.

### 3. Configurar as chaves

1. No Supabase, abra **Project Settings** → **API** (ou **API Keys**).
2. Na pasta do projeto, copie o arquivo `.env.example` com o nome `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
3. Preencha o `.env.local` com os valores do seu projeto:

   | Variável | Onde encontrar |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL (ex.: `https://abcdxyz.supabase.co`) |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave `anon` / `public` |
   | `SUPABASE_SERVICE_ROLE_KEY` | chave `service_role` — **secreta**, usada só pelo script de dados de teste |

> ⚠️ O `.env.local` **nunca** vai para o GitHub (já está no `.gitignore`). Não cole essas chaves no código.

### 4. Rodar

```bash
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000), clique em **Criar conta** e cadastre-se com seu nome e o nome da clínica.
Pronto: você entra na agenda com uma clínica vazia.

### 5. (Opcional) Carregar dados de teste

Para preencher a clínica com pacientes, profissionais, agendamentos, pagamentos, despesas, próteses e estoque fictícios:

```bash
node --env-file=.env.local scripts/seed.mjs
```

Os dados vão para a primeira clínica do banco (a que foi criada no seu cadastro). Para escolher outra, defina `CLINIC_ID=<id da clínica>` no `.env.local`.
Pode rodar mais de uma vez sem duplicar nada.

---

## WhatsApp automático

O sistema pode enviar sozinho, pelo WhatsApp da clínica, cinco mensagens automáticas: confirmação de consulta, lembrete de consulta, retorno (paciente que passou 6 meses sem voltar), aniversário e cobrança de pagamento em atraso. As respostas dos pacientes à confirmação ("1 = confirmo", "2 = desmarcar") atualizam a agenda.

Para isso o app conversa com a **Evolution API**, um serviço que mantém o WhatsApp da clínica conectado (como o "WhatsApp Web"). Você precisa dele rodando em algum lugar: no seu computador (para testar) ou num servidor (produção).

### 1. Preparar o banco

1. No Supabase, abra **Database** → **Extensions** e ative **pg_cron** e **pg_net**.
2. Se o seu banco é antigo, aplique antes [`supabase/2026-11-02-isolamento-por-clinica.sql`](supabase/2026-11-02-isolamento-por-clinica.sql) e depois [`supabase/2026-11-02-whatsapp-automatico.sql`](supabase/2026-11-02-whatsapp-automatico.sql) (SQL Editor → cole o arquivo → **Run**). Pode rodar de novo sem problema.
3. Bancos novos criados com `supabase/schema.sql` já têm as tabelas, mas o `schema.sql` **não** ativa pg_cron e pg_net: faça o passo 1 de qualquer forma.
4. Nas configurações da API do Supabase (**Project Settings** → **Data API**), deixe **Max rows** em 1000 ou mais: o envio automático lê o banco em páginas de 1000 linhas.

### 2. Variáveis de ambiente

Acrescente no `.env.local` (veja o `.env.example`):

| Variável | O que é |
|---|---|
| `EVOLUTION_API_URL` | endereço da Evolution API (local: `http://localhost:8080`) |
| `EVOLUTION_API_KEY` | chave de administrador da Evolution API (a mesma `AUTHENTICATION_API_KEY` do `.env.evolution`) |
| `CRON_SECRET` | senha que o agendador do banco usa para chamar `/api/cron/messages` |
| `EVOLUTION_WEBHOOK_TOKEN` | senha que a Evolution API usa ao avisar o app de respostas e desconexões |
| `APP_URL` | endereço do app que a Evolution API consegue acessar (veja abaixo) |

Para gerar uma senha aleatória (use uma diferente para cada segredo):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Evolution API no seu computador (teste)

Precisa do [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalado e aberto (no Windows também).

```bash
cp .env.evolution.example .env.evolution
# edite .env.evolution: defina AUTHENTICATION_API_KEY e a senha do Postgres
# (a senha também vai dentro de DATABASE_CONNECTION_URI; as duas precisam ser iguais)
docker compose -f docker-compose.evolution.yml --env-file .env.evolution up -d
```

No `.env.local`: `EVOLUTION_API_URL=http://localhost:8080`, `EVOLUTION_API_KEY` igual à `AUTHENTICATION_API_KEY`, e
`APP_URL=http://host.docker.internal:3000`. Como a Evolution roda dentro do Docker, ela chama o app por `host.docker.internal`; use a **porta que o `npm run dev` mostrar** (3000, ou 3001 se a 3000 estiver ocupada). Reinicie o `npm run dev` depois de mudar o `.env.local`.

No teste local o banco (Supabase na nuvem) não consegue chamar o seu computador, então o disparo a cada 5 minutos não acontece sozinho. Para testar, chame o endpoint à mão:

```bash
curl -X POST http://localhost:3000/api/cron/messages -H "Authorization: Bearer SEU_CRON_SECRET"
```

No PowerShell do Windows use `curl.exe` no lugar de `curl` (ou rode no Git Bash).

### 4. Produção

- **App:** na Vercel, cadastre as 5 variáveis acima (com `APP_URL` = endereço público do app, sem barra no final).
- **Evolution API:** num servidor (VPS) com Docker, usando o mesmo `docker-compose.evolution.yml`. Coloque `EVOLUTION_API_URL` apontando para ele, de preferência com HTTPS.
- **Agendador:** no fim de `supabase/2026-11-02-whatsapp-automatico.sql` há um bloco `cron.schedule` comentado. Descomente, troque `<APP_URL>` e `<CRON_SECRET>` e rode só esse bloco no SQL Editor. Ele faz o banco chamar `POST /api/cron/messages` **a cada 5 minutos**, e é essa chamada que envia as mensagens.

### 5. Conectar o WhatsApp da clínica

1. No app: **Configurações** → **Configurações de mensagens** → **Conectar WhatsApp**. Aparece um QR code.
2. No celular da clínica: WhatsApp → **Aparelhos conectados** → **Conectar aparelho** e escaneie o QR code.
3. Em **Mensagens** → **Automáticas**, ligue os tipos de mensagem que quiser.

### Cuidados

Esta integração usa a conexão **não oficial** do WhatsApp (Evolution/Baileys). Se o número enviar demais, ele **pode ser banido**. Por isso o app só envia entre 08:00 e 20:00, respeita um limite diário (padrão: 300 mensagens) e espaça os envios com intervalos aleatórios. O recall só vale para pacientes que completaram 6 meses nos últimos 30 dias. Prefira um número da clínica dedicado a isso.

Privacidade: o app só guarda mensagens recebidas de pacientes cadastrados (ou de quem recebeu uma confirmação nas últimas 48 horas). Conversas de outras pessoas com o número da clínica não vão para o banco.

---

## Cobrança integrada (Asaas)

O app pode gerar cobranças (Pix, boleto, cartão), enviar o link ao paciente pelo WhatsApp e dar baixa sozinho quando o pagamento cai. Quem processa o dinheiro é o **Asaas**: cada clínica usa a **sua própria conta** lá.

### O que o app faz

- **À vista:** um link em que o paciente escolhe Pix, boleto ou cartão.
- **Carnê:** boletos mensais, cada um com QR code Pix.
- **Cartão parcelado:** até 12x.
- **Registrar sem link:** para dinheiro, maquininha própria ou convênio.
- O link vai pelo WhatsApp da clínica; as notificações do próprio Asaas ficam desligadas. O status do pagamento atualiza automaticamente. Multa e juros padrão: 2% e 1% ao mês.

### 1. Conta e chave de API

- Teste: conta no sandbox, <https://sandbox.asaas.com>. Produção: <https://www.asaas.com>.
- A chave fica no painel do Asaas em **Integrações** → **Chaves de API**.
- No app: **Configurações** → **Pagamentos**, escolha **Teste (sandbox)** ou **Produção** e cole a chave. O app cadastra o webhook sozinho.

### 2. Banco

No SQL Editor do Supabase, aplique [`supabase/2026-11-04-cobranca-asaas.sql`](supabase/2026-11-04-cobranca-asaas.sql) (pode rodar de novo sem problema).

Conferência diária (garante que nenhum pagamento fique desatualizado): no fim desse arquivo há um bloco `cron.schedule('payments-reconcile', '0 9 * * *', …)` comentado. Descomente, troque `<APP_URL>` e `<CRON_SECRET>` e rode só esse bloco. Ele roda todo dia às 06:00 (Brasília). Para disparar à mão:

```bash
curl -X POST <APP_URL>/api/cron/payments -H "Authorization: Bearer <CRON_SECRET>"
```

Conferência rápida das cobranças em criação (quando o Asaas não responde na hora, a cobrança fica "sendo criada"): logo abaixo há um segundo bloco, `cron.schedule('payments-creating', '*/15 * * * *', …)`, que chama `<APP_URL>/api/cron/payments?scope=creating` **a cada 15 minutos** e só confere essas cobranças. Descomente, faça as mesmas trocas e rode só esse bloco. Sem ele, essas cobranças só se resolvem na conferência diária.

No PowerShell use `curl.exe` no lugar de `curl`.

### 3. Webhook e teste local

O Asaas avisa o app em `<ASAAS_WEBHOOK_BASE_URL ou APP_URL>/api/webhooks/asaas`. Esse endereço precisa ser **HTTPS público**, acessível pelo Asaas.

Para testar no seu computador, use um túnel:

1. `npx cloudflared tunnel --url http://localhost:3001` (use a porta do seu `npm run dev`).
2. No `.env.local`, defina `ASAAS_WEBHOOK_BASE_URL` com o endereço do túnel e reinicie o `npm run dev`.
3. Em **Configurações** → **Pagamentos**, (re)conecte a chave para o webhook apontar para o túnel.

Sem túnel, os pagamentos ainda são atualizados pela conferência diária (ou disparando-a à mão, como acima).

### 4. Nota fiscal (NFS-e)

Só para clínicas com **CNPJ**. A parte fiscal (inscrição municipal, certificado digital etc.) é configurada no **painel do Asaas**. No app, defina descrição, código do serviço (padrão 4.12), alíquota de ISS e, se quiser, **Emitir automaticamente ao receber**. Cada nota custa cerca de R$ 0,49 no Asaas. Dentista como pessoa física não é coberto (o livro-caixa e o Carnê-Leão têm seção própria, "Livro-caixa e Carnê-Leão", logo abaixo).

### Taxas e limites

- O Asaas cobra taxa por pagamento recebido; consulte a tabela oficial: <https://www.asaas.com/precos-e-taxas>.
- Máximo de 12 parcelas; mínimo de R$ 5,00 por parcela.
- Parcelas de cartão não podem ser marcadas como recebidas em dinheiro.
- Estornos são feitos no painel do Asaas.
- Cobranças criadas direto no painel do Asaas não são importadas para o app.

---

## Cadastro e cobrança da plataforma (assinatura)

Quem abre uma conta em `/cadastro` escolhe um plano público, ganha o teste grátis e paga a mensalidade ao **Sistema Dental**, pela conta Asaas **do próprio Sistema Dental** (separada da conta que cada clínica usa para cobrar pacientes). O servidor nunca recebe nem guarda número de cartão: quem paga a 1ª fatura pelo link do Asaas é a clínica.

### 1. Banco

Rodar `supabase/2026-12-02-cadastro-cobranca.sql` **depois** dos SQLs das etapas 1 e 2 (uma vez cada, nessa ordem; os das etapas 1 e 2 nunca rodam de novo depois dele). Este pode rodar mais de uma vez. Ele desliga a criação de clínica pelo gatilho de `auth.users`: o cadastro passa a ser da rota `/api/public/cadastro`, então o SQL e o código novo vão juntos. Depois, rodar de novo `supabase/agendamentos.sql` para agendar a rotina `assinaturas`.

### 2. Variáveis de ambiente

| Variável | O que é |
|---|---|
| `ASSINATURA_ASAAS_API_KEY` | chave da conta Asaas do Sistema Dental (sandbox: começa com `$aact_hmlg_`) |
| `ASSINATURA_ASAAS_ENV` | só o valor exato `production` usa a produção; qualquer outro usa o sandbox |
| `ASSINATURA_ASAAS_WEBHOOK_TOKEN` | senha que o Asaas envia ao avisar `/api/webhooks/assinatura` (32+ caracteres, sem sequências numéricas) |

`APP_URL` precisa ser o endereço público do app (por exemplo `https://homolog.sistemadental.com.br`): o redirecionamento depois da confirmação do e-mail usa esse valor. Para gerar o token:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
```

### 3. Asaas

No painel do Asaas do Sistema Dental, em Integrações > Webhooks, cadastrar `<APP_URL>/api/webhooks/assinatura` com o token acima e os eventos de cobrança (`PAYMENT_*`). O Asaas gera cada fatura da assinatura 40 dias antes do vencimento (não há ajuste na conta): com o teste grátis mais curto que isso, a 1ª fatura aparece logo que a assinatura é criada.

### 4. Confirmação de e-mail (Supabase)

O cadastro exige **Authentication > Sign In / Providers > Email > "Confirm email" LIGADO**. No template **Confirm signup** (Authentication > Emails), o link deve ser:

```
{{ .SiteURL }}/auth/confirmar?token_hash={{ .TokenHash }}&type=email
```

Configure também **Site URL** com o endereço do app e inclua `<APP_URL>/auth/confirmar` em **Redirect URLs**. Use um SMTP próprio (por exemplo Resend): o SMTP embutido do Supabase permite pouquíssimos e-mails por hora.

### 5. Rotina

`assinaturas` (de hora em hora, `POST /api/cron/assinaturas` com `Authorization: Bearer <CRON_SECRET>`) cria a cobrança das clínicas confirmadas que ainda não têm, reconcilia as faturas com o Asaas (é ela que passa `atrasada` para `suspensa` com o passar dos dias), encerra os cancelamentos cujo período pago acabou e apaga cadastros não confirmados em 7 dias. Agendada por `supabase/agendamentos.sql`.

### Regras

- Um teste grátis por CPF/CNPJ; limites do cadastro: 5 tentativas por IP por hora e 3 por e-mail por dia.
- Situação pela cobrança: paga = `ativa`; vencida há menos de 10 dias (clínica que já pagou) = `atrasada`; 10 dias ou mais, ou teste vencido sem pagamento = `suspensa`.
- Cancelamento: com período pago, o acesso vai até o dia anterior ao próximo vencimento; no teste, é imediato. Dados guardados por 90 dias.
- Roteiro de teste: [`docs/superpowers/specs/2026-12-02-cadastro-cobranca-roteiro-homologacao.md`](docs/superpowers/specs/2026-12-02-cadastro-cobranca-roteiro-homologacao.md).

---

## Livro-caixa e Carnê-Leão

Controle de receitas e despesas do dentista que atende como pessoa física: despesas com comprovante, livro-caixa mensal, recibos do Receita Saúde e pacote para o contador.

### 1. Banco

No SQL Editor do Supabase, aplique [`supabase/2026-11-05-livro-caixa.sql`](supabase/2026-11-05-livro-caixa.sql) (pode rodar de novo sem problema). Ele cria as colunas novas de despesas e pacientes, a tabela de recibos e o bucket privado de comprovantes. Também torna privado o bucket `anneOdonto`: os documentos dos pacientes passam a abrir por link temporário.

### O que o app faz

- **Despesas** (Financeiro → Despesas): cadastro com categoria já classificada para o Carnê-Leão, data de pagamento e comprovante (foto pelo celular ou PDF, até 10 MB).
- **Livro-caixa** (Financeiro → Livro-caixa): por mês, receitas de pacientes, despesas dedutíveis, resultado do mês e alertas.
- **Recibos do Receita Saúde**: pagamentos de pacientes a emitir, com nome e CPF do pagador e do paciente, botões para copiar CPF e valor e marcação de "emitido" (com opção de desfazer).
- **Pacote do contador**: o botão "Baixar pacote do contador" gera um `.zip` com `resumo.pdf`, `lancamentos.csv` e a pasta `comprovantes/`. Se os comprovantes somarem mais de 100 MB, o zip sai sem a pasta, com um `LEIA-ME.txt` explicando.

### O que não faz

- Não calcula imposto.
- Não emite recibo no Receita Saúde. O recibo é emitido no app da Receita ou no Carnê-Leão Web; aqui você só marca como emitido.
- Não transmite nada à Receita.

> Valores para conferência. O cálculo oficial do imposto é feito no Carnê-Leão Web.

### Regras

- **Regime de caixa:** receita no mês em que foi recebida; despesa no mês em que foi paga.
- **Convênios ficam fora do Carnê-Leão:** o imposto é retido pela fonte pagadora. Não têm recibo no Receita Saúde e aparecem só como informação no livro-caixa.
- **Responsável pelo pagamento:** no cadastro do paciente, nome e CPF de quem paga (pai, mãe, responsável). Vazio = o próprio paciente. É esse CPF que vai no recibo.
- **Tarifas do Asaas:** entram como despesa "Tarifas de cobrança" (valor bruto menos valor líquido de cada pagamento), sem lançamento manual.
- **Confirmar com o contador** se as tarifas do Asaas podem ser deduzidas no Carnê-Leão.

---

## Funil de orçamentos e assinatura

Envio do orçamento pelo WhatsApp, aprovação e assinatura pelo paciente no celular, lembretes automáticos e acompanhamento do que foi fechado ou perdido.

### 1. Banco e endereço do app

1. No SQL Editor do Supabase, aplique [`supabase/2026-11-05-funil-orcamentos.sql`](supabase/2026-11-05-funil-orcamentos.sql) (pode rodar de novo sem problema).
2. O link do orçamento precisa ser um endereço que o celular do paciente alcance. Em produção, o `APP_URL` já serve. Em teste local, o `APP_URL` aponta para o Docker (`host.docker.internal`), então use um túnel, por exemplo `npx cloudflared tunnel --url http://localhost:3001`, e coloque o endereço gerado em `PUBLIC_APP_URL` (sem mexer no `APP_URL`). Reinicie o `npm run dev` depois.
3. Os lembretes rodam na rotina de mensagens que já existe (`/api/cron/messages`). A mesma rotina marca como vencidos os orçamentos fora da validade.

### O que o app faz

- **Envio pelo WhatsApp** com um link para o paciente.
- **Página do paciente:** ele escolhe os itens que quer, assina com nome e CPF, ou recusa.
- **Lembretes** nos dias 3 e 7 depois do envio (configuráveis em Mensagens).
- **Para ligar:** lista de orçamentos parados, com registro de cada contato.
- **Aprovação pela recepção**, quando o paciente decide fora do link.
- **Comprovante em PDF** da aprovação. O paciente pode baixar por 30 dias.
- **Página Orçamentos** com indicadores por período e por dentista.
- **Validade padrão** em Configurações → Clínica.
- **Gerar cobrança** com o valor aprovado.

### O que não faz

- Não usa provedor de assinatura. É assinatura eletrônica simples, aceita em contratos entre particulares (Lei 14.063/2020). Para prova mais forte, dá para adicionar depois um provedor como ZapSign ou Clicksign (não está nesta versão).
- Não conta orçamentos antigos nos números do funil: eles não têm data de envio.

### Regras

- **Orçamento aprovado fica travado.** Para mudar, crie outro.
- **Editar um orçamento enviado desativa o link.** Reenvie para o paciente.
- **5 CPFs errados** bloqueiam a assinatura daquele link por 1 hora.

---

## Evolução e anamnese por voz (IA)

Grave ou dite a evolução do atendimento e a anamnese; a IA organiza o texto e sugere as ações no sistema.

### 1. Banco e chave da OpenAI

1. No SQL Editor do Supabase, aplique [`supabase/2026-11-06-evolucao-por-voz.sql`](supabase/2026-11-06-evolucao-por-voz.sql) (pode rodar de novo sem problema). **Aplique o SQL antes de publicar (deploy) o código novo**: sem ele, salvar a anamnese dá erro.
2. Não há variável de ambiente nova: a chave é de cada clínica. Em Configurações → Inteligência artificial, cole a chave da OpenAI da clínica. Ela é testada antes de salvar e só os 4 últimos dígitos aparecem depois.
3. Escolha o modelo: **Econômico** (`gpt-6-luna`, padrão) ou **Mais caprichado** (`gpt-6.1-terra`). A mesma tela mostra o uso do mês com o custo estimado em dólar.
4. Uploads de áudio usam `experimental.proxyClientMaxBodySize: '26mb'` no `next.config.ts` (já configurado). Na hospedagem (Vercel) o corpo da requisição tem limite de cerca de 4,5 MB, então o app envia até ~4 MB por gravação (cerca de 10 min).

### O que o app faz

- **Evolução** (agenda → janela de evolução):
  - **Gravar:** transcreve com a OpenAI (`gpt-transcribe`), até ~4 MB por gravação (cerca de 10 min). O áudio não é salvo.
  - **Ditar:** usa o reconhecimento de voz do navegador ou do celular, sem custo (veja LGPD abaixo).
  - **Organizar com IA:** devolve o texto em seções e sugestões já marcadas: concluir ou iniciar item de orçamento aprovado, atualizar tratamento, lançar tratamento novo no odontograma (valor R$ 0) e retorno que abre o agendamento.
  - **Salvar e aplicar N sugestões** grava tudo de uma vez.
- **Modelo de anamnese padrão:** toda clínica já vem com o modelo "Anamnese Geral" (11 perguntas), que pode ser editado ou apagado em Configurações → Modelos de anamnese. Para bancos que já existiam, aplique [`supabase/2026-11-06-anamnese-padrao.sql`](supabase/2026-11-06-anamnese-padrao.sql) (pode rodar de novo sem problema): ele cria o modelo só nas clínicas que ainda não têm nenhum.
- **Anamnese:** Gravar/Ditar e **Preencher com IA**, que preenche só as perguntas em branco; detalhes vão para Observações. Sem chave cadastrada, Ditar escreve direto em Observações.

### Custo estimado

- Transcrição: US$ 0,0045 por minuto.
- Uma evolução (3 min de áudio + organizar): cerca de US$ 0,015 no modelo econômico.

### LGPD

- São dados de saúde. Por padrão, segundo a política da OpenAI para a API, os dados não são usados para treinar modelos.
- A clínica deve aceitar o DPA (acordo de processamento de dados) na conta dela na OpenAI.
- **Ditar** usa o serviço de voz do navegador ou do celular (Google no Chrome/Android, Apple no Safari/iPhone) e pode enviar o áudio a eles. Para mais controle, prefira **Gravar** (OpenAI, coberta pelo DPA da clínica).
- Recomendamos mencionar o uso de IA no termo de consentimento ou na política de privacidade da clínica.
- A ficha enviada à IA não leva nome, CPF, telefone, e-mail, endereço, data de nascimento, idade nem sexo.

---

## Agente de IA no WhatsApp

Um assistente que responde pelo WhatsApp da clínica: tira dúvidas, informa as próximas consultas do paciente e passa para a recepção quando for preciso. Vem desligado.

### 1. Banco, pré-requisitos e como ligar

1. No SQL Editor do Supabase, aplique [`supabase/2026-11-06-agente-whatsapp.sql`](supabase/2026-11-06-agente-whatsapp.sql) (pode rodar de novo sem problema). **Aplique o SQL ANTES de publicar (deploy) o código novo.** A confirmação por "1"/"2" que já existe agora lê `clinics.agent_config` e a tabela `conversations`; sem o SQL, as confirmações deixam de funcionar.
2. Pré-requisitos: WhatsApp conectado (Configurações → Mensagens) e chave da OpenAI cadastrada (Configurações → Inteligência artificial).
3. Para ligar: Configurações → Agente do WhatsApp.
4. A rota do webhook (`src/app/api/webhooks/evolution`) agora usa `maxDuration = 60` e `after()`: responde ao WhatsApp na hora e termina o trabalho do agente depois. Confira se a hospedagem permite 60 s por função.
5. A instância da Evolution precisa entregar `messages.upsert` também das mensagens enviadas pela clínica (`fromMe`): confira se o webhook da instância está inscrito em `messages.upsert`. É isso que permite detectar "respondido pelo celular".
6. Desative a saudação e a mensagem de ausência do WhatsApp Business: o agente responde no lugar delas. (Uma mensagem do celular da clínica até 10 s depois da mensagem do paciente é tratada como saudação automática: fica no histórico, mas não tira a conversa do agente.)

### O que o app faz

- **Responde pacientes e contatos novos** com as informações que a clínica escreve na configuração do agente.
- **Entende áudios** do paciente (transcreve com a OpenAI).
- **Informa as próximas consultas** (até 3) de quem é paciente cadastrado.
- **Passa para a recepção** quando o assunto foge do que sabe, quando o paciente pede, com muitas mensagens seguidas ou se a recepção responder pelo celular.
- **Caixa de conversas** em Mensagens → Conversas, com filtro "Aguardando recepção", resposta direta, assumir/devolver ao agente e cadastro do paciente. O menu mostra um contador de conversas aguardando.
- **Pausa e retoma sozinho:** depois de 12 h sem atividade, o agente volta a atender.
- **Paciente que não quer WhatsApp:** se a ficha do paciente estiver marcada para não receber WhatsApp, o agente não responde e passa a conversa para a recepção. Um pedido feito só na conversa não muda essa marcação.

### O que não faz

- Agendamento: só como descrito em "Agendamento pelo agente", logo abaixo.
- Só fala de valores se eles estiverem no texto que a clínica escreveu na configuração do agente.
- Não dá diagnósticos nem orientação clínica.
- Só responde a quem escreveu: não envia mensagens por conta própria.
- Limita-se a 30 respostas por conversa a cada 24 h.

### Agendamento pelo agente

O agente também marca, remarca e desmarca consultas pelo WhatsApp.

1. **Banco:** aplique [`supabase/2026-11-06-agente-agendamento.sql`](supabase/2026-11-06-agente-agendamento.sql) (pode rodar de novo) **antes** de publicar o código novo.
2. **Profissionais:** em Configurações → Profissionais, marque "Atende pelo WhatsApp" e defina o horário de cada profissional. Sem isso, ninguém aparece nas ofertas.
3. **Tipos e regras:** em Configurações → Agente do WhatsApp, configure os tipos de consulta (nome, duração, quais profissionais) e as regras (antecedência mínima, dias à frente, intervalo entre horários).
4. **Horário da clínica:** os horários oferecidos também ficam dentro do horário de funcionamento definido em Configurações → Agente do WhatsApp. Sem horário da clínica, nenhum horário é oferecido.

Como funciona:

- O agente oferece até 5 horários numerados; o paciente responde com o número e o agente confirma a consulta. As ofertas expiram em 2 horas.
- Remarcar e desmarcar respeitam a antecedência mínima; em cima da hora, a conversa passa para a recepção.
- Cada paciente pode ter no máximo 2 consultas futuras marcadas pelo WhatsApp; acima disso, a conversa passa para a recepção.
- Contato novo (número que não é paciente) vira uma ficha, marcada como cadastrada pelo WhatsApp, para completar CPF e dados no atendimento.
- Na agenda, consultas marcadas pelo agente têm o ícone do WhatsApp; na conversa, aparece o rótulo "Consulta marcada/remarcada/desmarcada" com link para o dia.

O que não faz:

- Feriados e bloqueios dedicados.
- Lista de espera.
- Sinal ou pagamento antecipado.
- Sala ou cadeira.
- Agendar para outra pessoa (passa para a recepção).
- Vários procedimentos numa consulta.
- Lembrete diferente para consultas marcadas pelo WhatsApp.

### Custo estimado

- Resposta de texto: cerca de US$ 0,001 no modelo Econômico.
- Áudio: US$ 0,0045 por minuto (áudios de até 5 min).
- O uso do mês aparece em Configurações → Inteligência artificial.

### LGPD

- Com o agente ligado, mensagens de números desconhecidos são guardadas na caixa de conversas (com o agente desligado, não são).
- O áudio não é salvo: só o texto transcrito.
- Vão à OpenAI: o texto das últimas 20 mensagens da conversa (cobranças e orçamentos vão sem o texto, só a indicação de que houve uma mensagem automática), as informações da clínica e, para pacientes, o primeiro nome e as próximas consultas. CPF, e-mail e endereço não vão.
- Vale o mesmo cuidado da seção anterior: aceitar o DPA da OpenAI e mencionar o uso de IA na política de privacidade.

---

## Convênios

Guias de convênio odontológico: autorização por procedimento, lote mensal por operadora e controle do que já foi digitado no portal. O app **prepara** o lote; o envio à operadora continua sendo feito pela clínica no portal dela.

### 1. Banco

No SQL Editor do Supabase, rode nesta ordem (podem rodar de novo sem problema):

1. [`supabase/2026-11-07-convenios-guias.sql`](supabase/2026-11-07-convenios-guias.sql)
2. [`supabase/2026-11-07-tuss-odontologia.sql`](supabase/2026-11-07-tuss-odontologia.sql): 370 códigos TUSS odontológicos (Tabela 22 da ANS, versão 202609).

Aplique o SQL ANTES de publicar (deploy) o código novo.

### 2. Como usar

1. **Operadora:** em Configurações → Convênios, cadastre a operadora com registro ANS, código do prestador, dia de fechamento e prazo de envio (dias após o fechamento).
2. **Tabela:** cadastre os procedimentos da operadora (código, nome e valor); a busca TUSS ajuda a preencher.
3. **Carteirinha:** na ficha do paciente, informe a operadora e a carteirinha.
4. **Tratamento:** ao planejar o tratamento, escolha o procedimento da tabela do convênio.
5. **Guia:** na aba Tratamentos do paciente, crie a guia com os tratamentos escolhidos e registre a autorização (número, senha, validade, itens autorizados ou negados com motivo).
6. **Lote do mês:** em Convênios → Lotes, os itens prontos entram sozinhos no lote do período. Digite no portal da operadora e marque "digitado" em cada item. Se preciso, "Tirar do lote" adia o item para o próximo período.
7. **Enviar:** "Marcar como enviado" pede protocolo e data; o lote fica travado. **Imprimir** gera só o lote aberto.
8. **Pendências:** a aba Pendências lista guias aguardando, senhas vencendo, tratamentos sem faturar e lotes perto do prazo. O menu mostra o contador. Ao calcular as pendências (aba ou contador do menu) o app também monta os lotes, inclusive de operadora desativada que tenha dia de fechamento.

### O que o app faz

- Cria os lotes por operadora a partir do dia de fechamento e calcula o prazo de envio.
- Marca itens **Atrasado** (executados antes do período do lote).
- Avisa guias aguardando há mais de 7 dias, senhas que vencem em até 7 dias e lotes com prazo em até 3 dias.

### O que não faz

- Não gera XML TISS nem envia nada à operadora (fica para a 7b).
- Pagamento, glosa e recurso: veja "Pagamento e glosas" abaixo.
- Não cobra o paciente pelo valor do convênio.

### Regras

- Até 30 itens por guia; um tratamento ativo só pode estar em uma guia.
- Item em lote não recebe nova resposta nem é cancelado; os demais itens da mesma guia seguem normalmente (cancelar a guia cancela só os itens fora de lote). Com item em lote, número, senha e validade da guia não mudam. Lote enviado não pode ser alterado.
- Pendências olham tratamentos concluídos nos últimos 6 meses; procedimento desativado na tabela conta como fora da tabela.
- Convênio com guias não pode ser excluído: desative-o.
- Lotes abertos e enviados aparecem sempre; lotes pagos aparecem por 6 meses.

### Pagamento e glosas

Depois de enviar o lote, o app acompanha o pagamento da operadora, as glosas e os recursos.

**Banco:** no SQL Editor do Supabase, rode nesta ordem (podem rodar de novo sem problema), antes de publicar o código novo:

1. [`supabase/2026-11-08-convenios-pagamentos.sql`](supabase/2026-11-08-convenios-pagamentos.sql)
2. [`supabase/2026-11-08-motivos-glosa.sql`](supabase/2026-11-08-motivos-glosa.sql): 470 motivos de glosa (Tabela 38 da ANS, versão 202609).

**Como usar:**

1. **Prazos:** em Configurações → Convênios, informe em cada operadora o prazo de pagamento e o prazo de recurso, em dias (padrão 30; de 0 a 180).
2. **Registrar pagamento:** em Convênios → Pagamentos (ou no botão "Registrar pagamento" do lote enviado, na aba Lotes), abra o lote e informe a data do depósito. "Tudo pago" preenche cada item com o valor integral; nos itens com glosa, informe o valor pago e o motivo (código da ANS; observação de até 200 caracteres). A conferência compara a soma dos itens com o valor depositado.
3. **Financeiro:** o pagamento gera um recebimento "Convênio" por paciente (descrição "operadora — lote mm/aaaa"), que também entra no livro-caixa.
4. **Recurso:** no item glosado, "Recorrer" registra a justificativa (até 2000 caracteres). Depois registre o resultado: aceito (com o valor recuperado) ou negado (glosa definitiva). O valor de recurso aceito é recebido em um novo recebimento "operadora — recurso de glosa código"; até lá o item fica "Aceito — aguardando pagamento". Se decidir não recorrer, "Não recorrer" torna a glosa definitiva e tira o alerta de prazo. Glosas em recurso ou aceitas sem recebimento continuam na lista mesmo depois de 6 meses.
5. **Pagos:** o bloco "Pagos (últimos 6 meses)" mostra, por lote, o valor enviado, pago e glosado.
6. **Ficha do paciente:** os itens de lote pago mostram a situação (Pago, Glosado · código, Em recurso, Aceito — aguardando pagamento, Recuperado, Glosa definitiva).
7. **Pendências:** lotes com pagamento atrasado, prazo de recurso vencendo (5 dias) ou vencido, e recurso aceito sem recebimento há mais de 30 dias.
8. **Desfazer pagamento:** cancela os recebimentos do lote, apaga as glosas e os recursos registrados nele e volta o lote a "aguardando pagamento". Fica bloqueado se algum recurso já tiver o valor recebido.

**O que não faz:**

- Não divide o pagamento em parcelas.
- Não importa o demonstrativo de pagamento da operadora.
- Não gera relatório de glosas.

---

## Comissões

Comissão dos dentistas por percentual sobre o que a clínica efetivamente recebeu, com fechamento mensal, pagamento e extrato imprimível.

### 1. Banco

No SQL Editor do Supabase, rode [`supabase/2026-11-08-comissoes.sql`](supabase/2026-11-08-comissoes.sql) (pode rodar de novo sem problema), ANTES de publicar o código novo.

### 2. Percentuais

Em Configurações → Profissionais, edite cada dentista e informe:

- **% comissão particular** (0 a 100, até 2 casas);
- **% comissão convênio** (opcional; vazio = igual ao particular). Vale também para recursos de glosa. Só pode ser preenchido junto com o particular;
- **Comissão a partir de** (mês; obrigatório quando há percentual). Ao preencher o percentual, o campo já vem com o mês atual. Recebimentos, itens de convênio e laboratório anteriores a esse mês **não entram** na comissão, nem como ajuste: o que já foi pago ao dentista fora do sistema não é pago de novo. Meses anteriores aparecem zerados e não podem ser fechados ("Mês anterior ao início da comissão").

Ao rodar o script, quem já tem percentual recebe como mês inicial o mês atual (em São Paulo); ajuste em Configurações se a comissão deve começar em outro mês.

Dentista sem percentual aparece em Financeiro → Comissões como "Sem percentual", sem valores; com percentual e sem mês inicial, como "Sem mês inicial".

### 3. Como o cálculo funciona

- **Só conta o que foi recebido.** O valor pago pelo paciente (recebimentos "pago", exceto convênio) quita os tratamentos concluídos do mais antigo para o mais novo, paciente por paciente. Cada pedaço quitado vira uma linha do extrato, com a data do recebimento (ou da conclusão do tratamento, se o paciente pagou antes).
- **Adiantamento:** o que o paciente pagou antes de o tratamento ser concluído fica como crédito e só vira comissão quando o tratamento é concluído.
- **Data de conclusão:** é o dia em que o tratamento foi marcado como concluído. Para corrigir, edite o tratamento na ficha do paciente e ajuste "Executado em" (não aceita data futura). Mudar a data de um tratamento de um mês já fechado gera ajuste no mês seguinte.
- **Taxa do Asaas:** a base é o valor líquido (descontadas as taxas) quando o recebimento tem valor líquido registrado.
- **Convênio:** o valor pago pela operadora a cada item (e o valor recuperado em recurso) comissiona o dentista do tratamento, com o percentual de convênio, na data do recebimento.
- **Laboratório:** despesas de categoria "Laboratório" pagas, ligadas a um dentista, descontam o percentual particular do custo na comissão do mês do pagamento.
- **Tratamento sem dentista** consome o recebimento, mas ninguém recebe comissão por ele.
- **Mudança de percentual vale daqui para frente.** Num mês já fechado, o cálculo usa sempre o percentual congelado no fechamento daquele mês; os meses não fechados usam o percentual atual. Mudar o percentual não gera ajuste sobre meses fechados.

### 4. Fechar, pagar, desfazer e reabrir

Em Financeiro → Comissões, escolha o mês (padrão: mês anterior). O mês corrente mostra valores parciais e não pode ser fechado.

1. **Ver extrato:** mostra cada parte (data, paciente, tratamento, origem, base, %, comissão), os descontos de laboratório, os ajustes e o total. **Imprimir** gera só o extrato.
2. **Fechar mês:** congela o extrato do dentista (só mês encerrado e total maior que zero).
3. **Marcar como pago:** informe a data e a forma de pagamento. Isso cria uma despesa paga "Comissão — nome — mm/aaaa" (categoria "Comissões de dentistas", grupo custeio), que entra no livro-caixa.
4. **Desfazer pagamento:** apaga a despesa e volta o mês a "fechado".
5. **Reabrir:** apaga o fechamento (não é possível com o mês pago nem se houver um mês posterior fechado).

### 5. Ajustes

Mês fechado nunca muda. Estorno, recebimento atrasado ou mês anterior (desde o mês inicial) que não foi fechado entram como **"Ajustes de meses anteriores"** no mês seguinte (podem ser negativos; com total negativo ou zero não dá para fechar o mês). Um estorno ou recebimento atrasado com data num mês fechado é ajustado pelo percentual congelado daquele mês.

### O que não faz

- Não define percentual por procedimento.
- Não deixa o dentista ver só a própria comissão (não há perfis de acesso).
- Não calcula RPA nem retenção de impostos.
- Não controla adiantamentos ao dentista.
- Não trata metas e bônus.
- Não liga um recebimento a um tratamento específico manualmente.

Confirme com o contador se a comissão paga a dentistas é dedutível no Carnê-Leão da sua clínica antes de depender dessa despesa na declaração.

---

## Indicadores

Painel em Relatórios → Visão geral, com números reais da clínica: escolha o mês (setas) e, se quiser, um dentista. Cada cartão mostra a variação contra o mês anterior e há a tendência dos últimos 6 meses. Não exige script de banco. Datas em horário de São Paulo; o mês corrente aparece como parcial.

### Definições

- **Agenda** (consultas do mês cujo horário já passou): *atendidas* = concluídas ou em atendimento; *faltas* = não compareceu; *canceladas* = canceladas; *sem desfecho* = agendada, confirmada ou aguardando já passada (o painel avisa e leva à Agenda).
- **Comparecimento** = atendidas ÷ (atendidas + faltas). **Taxa de faltas** = faltas ÷ (atendidas + faltas). **Cancelamentos** = canceladas ÷ todas as consultas passadas do mês. Cancelada não entra no comparecimento. Sem base de cálculo aparece `—`.
- **Pacientes que mais faltam:** quem tem 2 ou mais faltas nos 6 meses até o mês escolhido (até 10, mais faltas primeiro e, em empate, por nome; mostra a última falta e leva à ficha). Respeita o filtro de dentista.
- **Recebido** = soma bruta dos recebimentos pagos no mês (estornados e cancelados não entram). **Convênio** = forma de pagamento convênio; **particular** = o restante.
- **Ticket médio** = recebido ÷ pacientes distintos com recebimento no mês (paciente com dois pagamentos conta uma vez); também separado em particular e convênio.
- **Produção** = valor dos tratamentos concluídos no mês (pela data de "Executado em"), total e por dentista; tratamento sem dentista aparece como "Sem dentista".
- **Aprovação de orçamentos:** o mesmo funil de Orçamentos, para os enviados no mês: apresentados, aprovados, taxa em valor e em quantidade, tempo médio até aprovar e quebra por dentista.
- **Pacientes novos** = cadastros criados no mês; o painel informa quantos vieram pelo WhatsApp.
- **Variação:** taxas em pontos percentuais (`▲ 5 p.p.`), valores e contagens em porcentagem (`▼ 12%`); nas taxas, `novo` só quando o mês anterior não tinha base (sem atendimentos ou sem orçamentos), e nas contagens e valores, `novo` quando o mês anterior era zero e o atual não; `—` quando não há dado ou os dois meses são zero. Mais faltas aparece em vermelho.
- **Filtro por dentista:** vale para agenda, produção e orçamentos. Recebido, ticket e pacientes novos são sempre da clínica inteira (o recebimento não tem dentista) e o cartão avisa "geral da clínica".

### O que não faz

- Não tem metas configuráveis, exportação em PDF/Excel nem intervalo livre de datas (só mês).
- Não cobre estoque e prótese, nem filtro por convênio.
- Não altera dados: é só leitura.

---

## Primeiro admin da plataforma

O painel `/admin` só abre para quem está em `platform_admins`. Para criar o primeiro admin (login já confirmado, sem clínica), com o SQL de planos/Admin já aplicado e `SUPABASE_SERVICE_ROLE_KEY` no `.env.local`:

```bash
node --env-file=.env.local scripts/criar-admin.mjs <email> <senha> <nome>
```

## Trabalhando em equipe

- **Antes de começar a mexer:** `git pull`
- **Ao terminar algo:** `git add .` → `git commit -m "o que foi feito"` → `git push`
- Para mudanças grandes, crie uma branch (`git checkout -b nome-da-mudanca`) e abra um Pull Request no GitHub.
- **Mudou o banco?** (nova tabela, nova coluna) Crie um arquivo SQL novo em `supabase/` com a alteração (ex.: `supabase/2026-10-20-adiciona-coluna-x.sql`) e faça commit junto com o código, para que os outros possam aplicar no banco deles.

## Estrutura

```
src/
  app/(auth)/          login e cadastro
  app/(dashboard)/     telas do sistema (agenda, pacientes, financeiro, ...)
  components/          componentes por área (agenda, paciente, layout, ui)
  lib/supabase/        conexão com o Supabase (navegador e servidor)
  lib/orcamentos/      regras do funil de orçamentos e assinatura
  store/               estado global (clínica atual)
  types/               tipos das tabelas
  proxy.ts             redireciona para /login quem não está logado
supabase/schema.sql    estrutura completa do banco — use este para criar um banco novo
scripts/seed.mjs       dados de teste (antigos)
scripts/demo/          npm run demo: conta e dados de demonstração completos
scripts/manual/        npm run manual: capturas e PDF do manual
```

Os arquivos `seed.sql` e `scripts/*.sql` são histórico do banco original e **não** são necessários num banco novo: tudo o que eles fazem já está em `supabase/schema.sql`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | roda em modo desenvolvimento (localhost:3000) |
| `npm run build` | gera a versão de produção |
| `npm run start` | roda a versão de produção |
| `npm run lint` | verifica o código |
| `npm test` | roda os testes automáticos |
| `npm run demo` | cria a conta de demonstração com dados completos (veja abaixo) |
| `npm run manual` | refaz as capturas e o PDF do manual (veja abaixo) |

## Manual do sistema

O manual fica em **Ajuda** no menu (`/ajuda`) e também em PDF (`public/ajuda/manual.pdf`).

- **Textos:** um arquivo por capítulo em `src/content/ajuda/` (ex.: `agenda.md`). A ordem e os títulos ficam em `src/content/ajuda/indice.ts`.
- **Capturas:** a lista fica em `scripts/manual/capturas.mjs`; as imagens vão para `public/ajuda/img/`.
- O `npm test` confere se toda imagem citada existe e se todo capítulo do índice tem arquivo.

### Refazer capturas e PDF

Uma vez só: `npx playwright install chromium` (navegador usado pelo script).

Sempre que uma tela mudar:

```bash
npm run demo         # recria a conta e os dados de demonstração
npm run dev          # em um terminal
npm run manual       # em outro
```

- `npm run demo` cria (ou atualiza) o login `demo@manual.local` com a "Clínica Demonstração" e recria **só os dados dessa clínica**, com datas em volta de hoje. A senha é gerada a cada execução e gravada em `MANUAL_EMAIL`/`MANUAL_SENHA` no `.env.local`. Também serve para testar o sistema com dados completos: entre com esse login.
- `npm run manual` entra com essa conta, fotografa cada tela e gera o PDF. Se alguma captura falhar, ele lista quais e não gera o PDF.
- Nas capturas, campos de chave (OpenAI, Asaas, WhatsApp) aparecem com valores falsos, e nada é salvo.
