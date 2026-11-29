# Admin, planos, assinatura e cargos — Design

**Data:** 2026-11-29
**Status:** revisado pelo construtor; perguntas respondidas pelo dono; aguardando aprovação

## 1. Intenção e por quê

O Sistema Dental hoje atende uma clínica (a Anne). O dono quer **escalar o produto com clientes que chegam sozinhos pelo site e pelo Instagram**: a clínica escolhe um plano, informa os dados de cobrança, usa um teste grátis e passa a pagar, sem ninguém da equipe no meio. Para isso são necessárias três coisas:

1. **Cargos e usuários na clínica**: a clínica que chega sozinha precisa cadastrar a recepcionista e decidir o que cada pessoa vê, sem pedir ajuda.
2. **Admin do Sistema Dental** (`/admin`): o dono cadastra planos e acompanha cada clínica — dados gerais, plano, situação, teste, cobrança e auditoria.
3. **Cadastro com teste grátis e cobrança automática** pelo Asaas da conta do Sistema Dental.

Sucesso: uma clínica desconhecida vê o Instagram, se cadastra, configura a equipe, usa o teste, paga, e o dono acompanha tudo pelo Admin sem intervir.

## 2. Objetivos, não objetivos e anti-objetivos

**Objetivos**
- Planos com preço, número máximo de dentistas, dias de teste e lista de módulos liberados.
- Cadastro de clínica nova com escolha de plano, dados de cobrança e forma de pagamento (cartão ou Pix/boleto).
- Situação da clínica controlada sozinha pela cobrança (teste → ativa → atrasada → suspensa; cancelada).
- Cargos prontos e editáveis por clínica, com permissão por módulo; convite de usuários por e-mail.
- Permissões aplicadas **no banco** (RLS), não só no menu.

**Não objetivos (desta versão)**
- O site de divulgação em si (fica para outro projeto; aqui só a página de cadastro e uma lista pública de planos para o site consumir).
- Dentista ver só os próprios pacientes e a própria agenda (decisão do dono: depois).
- Vendedores/comissão de venda; limites de uso por plano (mensagens, espaço); cobrança proporcional na troca de plano; cupom de desconto.

**Anti-objetivos (seria fracasso mesmo funcionando)**
- Prontuário trancado: clínica suspensa ou cancelada perder acesso de leitura aos próprios dados.
- Uma recepcionista conseguir ler o Financeiro ou o prontuário por fora do menu (link direto, API, console do navegador).
- A Anne (produção, dados reais) ficar sem acesso ou perder dado na migração.
- O servidor do Sistema Dental receber ou guardar número de cartão.
- O cadastro aberto de hoje continuar criando clínica sem plano.

## 3. Restrições

- Next.js 16 (ler `node_modules/next/dist/docs/` antes de codar; o middleware chama-se `src/proxy.ts`), Supabase com RLS, testes em Vitest com dependências injetadas, telas com os tokens de cor do layout (petróleo/gengiva).
- Repositório **público**: nada da clínica real em commits, PRs ou docs.
- SQL de cada etapa num arquivo `supabase/AAAA-MM-DD-<tema>.sql` que pode ser rodado mais de uma vez, aplicado à mão na homologação e na produção **antes** do merge; `supabase/schema.sql` atualizado para bancos novos.
- Fluxo: branch da tarefa → PR para `develop` (homologação) → PR `develop` → `main` (produção). O dono faz os merges.
- Cerca de 70 telas leem o banco direto do navegador com a sessão do usuário; várias rotas do servidor usam a chave de serviço (que ignora RLS) — ver 6.4.
- A clínica já usa o Asaas **dela** (tabela `payment_connections`, webhook `/api/webhooks/asaas`) para cobrar pacientes. A assinatura do Sistema Dental usa uma **conta Asaas própria do Sistema Dental**, com variáveis de ambiente próprias e webhook próprio. As duas não se misturam.

## 4. Abordagens consideradas

1. **Tudo no mesmo sistema, reaproveitando o B.IA, com permissões no RLS (escolhida).** `/admin`, planos, situações, assinatura Asaas, "entrar como" e auditoria vêm do B.IA (`C:\Workspace\B.IA`) adaptados. O acesso passa a vir de uma tabela de usuários da clínica com cargo; as policies checam plano e cargo. Custa mexer nas policies de quase todas as tabelas e uma migração cuidadosa da produção.
2. **Mesmo sistema, permissões no servidor.** Todas as telas passariam a usar rotas do servidor que conferem o cargo. Reescreve ~70 telas para chegar à mesma proteção; descartada.
3. **Admin como sistema separado.** Dois deploys e dois logins sem ganho real; o B.IA mostrou que `/admin` no mesmo app funciona. Descartada.

O dono deixou o "como" com o construtor e confirmou a abordagem 1.

## 5. Decisões do dono

| Tema | Decisão |
|---|---|
| Por quê | Escalar com clientes vindos do site e do Instagram, em autoatendimento |
| Pagamento no cadastro | **A clínica escolhe**: cartão (cobra sozinho no fim do teste) ou Pix/boleto (fatura antes do fim do teste) |
| O que diferencia planos | Preço + número de dentistas + **módulos liberados** (marcados no Admin) |
| Cargos | **Prontos e editáveis** pela clínica; novos cargos permitidos; por módulo: não vê / só vê / vê e altera; Dono sempre tudo |
| Dentista só o seu | Fica para depois |
| Resumo da seção 7 | Aprovado como um todo ("está tudo certo"), incluindo as propostas abaixo marcadas como *proposta aprovada* |

## 6. Design

### 6.1 Módulos (base comum de planos e cargos)

Uma lista fixa no código (`src/lib/acesso/modulos.ts`) e espelhada no banco. Cada módulo tem chave, nome, se é **essencial** (sempre liberado em todo plano) e as tabelas que ele cobre.

| Chave | Tela(s) | Essencial | Tabelas principais |
|---|---|---|---|
| `agenda` | Agenda | sim | appointments |
| `pacientes` | Pacientes (cadastro, documentos) | sim | patients, documents |
| `prontuario` | Abas clínicas do paciente (anamnese, evoluções, tratamentos, odontograma) | sim | anamneses, evolutions, treatments, treatment_teeth |
| `orcamentos` | Orçamentos | sim | budgets, budget_items, budget_events, budget_links, budget_signatures |
| `financeiro` | Financeiro (recebimentos, despesas, caixa, livro-caixa, comissões, notas, A receber) | sim | payments, expenses, expense_recurrences, cash_balances, commission_closings, fiscal_invoices, health_receipts, payment_customers, payment_events, legacy_payments |
| `convenios` | Convênios/TISS | não | insurance_plans, insurance_plan_procedures, insurance_guides, insurance_guide_items, insurance_batches, glosa_reasons |
| `mensagens` | Mensagens e conversas do WhatsApp, mensagens automáticas | não | messages, conversations, message_settings, whatsapp_connections |
| `agente_ia` | Agente de IA no WhatsApp | não | (configuração do agente) |
| `protese` | Prótese, Laboratórios | não | prosthetics, prosthetic_events, laboratories |
| `estoque` | Estoque e kits | não | inventory_items, inventory_lots, inventory_movements, inventory_kits, inventory_kit_items |
| `relatorios` | Relatórios e indicadores | sim | (lê de outras tabelas pelo servidor) |
| `configuracoes` | Configurações da clínica | sim | clinics, professionals, anamnesis_templates, ai_connections, payment_connections, cartão/taxas |

*Chamada do construtor, a confirmar no plano:* a lista de essenciais acima (proposta: tudo o que um consultório usa no dia a dia é essencial; ficam opcionais os módulos que custam infraestrutura ou são de clínica maior). O dono pode, no Admin, tirar um opcional de qualquer plano; essenciais não podem ser tirados. A atribuição exata de cada tabela a um módulo é do construtor, que deve ler as telas: tabela usada por dois módulos (por exemplo `treatments`, lida pelo orçamento e pelo financeiro) fica com a regra de leitura do módulo mais permissivo que precisa dela e de escrita do módulo dono.

**"Usuários e cargos"** não é módulo: só o Dono acessa.

### 6.2 Cargos e usuários (etapa 1)

**Banco**
- `clinic_roles` (id, clinic_id, nome, `is_owner`, `permissions` jsonb `{modulo: 'none'|'read'|'write'}`, created_at). Cada clínica nasce com **Dono** (`is_owner`, não editável nem apagável), **Dentista** e **Recepcionista** com as permissões da tabela abaixo.
- `clinic_users` (id, clinic_id, user_id, role_id, professional_id opcional, `active`, convidado_em, created_at; único por clinic_id + user_id). Pelo menos um Dono ativo por clínica (trigger impede remover ou rebaixar o último).
- `professionals.user_id` continua existindo, agora só para ligar o login ao profissional da agenda; **deixa de dar acesso**.
- `user_clinic_ids()` passa a ler `clinic_users` ativos (mais a sessão de suporte, etapa 2).
- Funções de apoio, `SECURITY DEFINER`, para as policies: `clinic_module_level(clinic_id, modulo)` → `none|read|write`, considerando (a) Dono = `write` em tudo, (b) cargo do usuário, (c) plano da clínica (módulo fora do plano = `none` para todos), (d) situação da clínica (suspensa/cancelada rebaixa `write` para `read`; etapa 2).
- Policies: cada tabela troca o `clinic_member` único por SELECT com `clinic_module_level(...) IN ('read','write')` e INSERT/UPDATE/DELETE com `= 'write'`. Tabelas filhas seguem o pai, como hoje.

**Cargos prontos** (aprovados):

| Módulo | Dentista | Recepcionista |
|---|---|---|
| Agenda, Pacientes, Orçamentos, Prótese, Estoque | vê e altera | vê e altera |
| Prontuário | vê e altera | não vê |
| Financeiro | não vê | vê e altera |
| Convênios, Mensagens | só vê | vê e altera |
| Agente de IA | não vê | vê e altera |
| Relatórios, Configurações | não vê | não vê |

(*Chamada do construtor:* Agente de IA segue Mensagens para a recepção, já que é ela quem atende as conversas.)

**Telas**
- Configurações → **Usuários**: lista (nome, e-mail, cargo, situação), **Convidar** (e-mail, nome, cargo, opcionalmente ligar a um profissional da agenda), trocar cargo, desativar/reativar, reenviar convite. Respeita o limite de dentistas do plano só para profissionais da agenda, não para usuários.
- Configurações → **Cargos**: lista; editar mostra a grade módulo × (não vê / só vê / vê e altera); módulos fora do plano aparecem desabilitados com "não incluso no seu plano"; criar cargo novo partindo de um existente; apagar só cargo sem usuários.
- Menu lateral, menu inferior do celular, busca rápida, sino de pendências e botões de ação escondem o que o usuário não vê; com "só vê", botões de criar/editar/apagar somem. Acesso direto a uma página sem permissão mostra "Você não tem acesso a este módulo" (o `proxy.ts` ou o layout de cada rota checa).
- Na ficha do paciente, sem `prontuario` somem as abas clínicas.

**Convite:** pelo servidor (chave de serviço) com `auth.admin.inviteUserByEmail` e redirecionamento para uma página de definir senha; o e-mail sai pelo SMTP já configurado (Resend). Usuário que já tem conta é só vinculado.

**Migração (produção da Anne):** cada `professionals.user_id` não nulo vira `clinic_users` com cargo **Dono**, ligado àquele profissional; cada clínica existente ganha os três cargos prontos. Na produção só a Anne tem login (confirmado pelo dono em 2026-11-29). O SQL tem pré-verificação: se encontrar mais de um login por clínica na produção, para sem alterar nada, para não promover ninguém a Dono por engano. Contagem de usuários com acesso antes/depois deve ser igual; testado primeiro na homologação.

### 6.3 Planos, Admin e situações (etapa 2)

**Banco** (adaptado de `B.IA/supabase/schema.sql`):
- `plans` (id, nome, descrição curta, `price_cents`, `max_professionals`, `trial_days`, `modules` text[], `public` (aparece no cadastro), `active`, ordem, created_at). Leitura: qualquer usuário logado e a API pública; escrita só servidor.
- `clinics` ganha: `plan_id`, `status` (`em_teste`, `ativa`, `atrasada`, `suspensa`, `cancelada`), `trial_ends_at`, `billing_*` (CPF/CNPJ, e-mail, endereço de cobrança, forma escolhida), `asaas_customer_id`, `asaas_subscription_id`, `manual_suspension`, `grace_days` (padrão 10), `cancelled_at`, `delete_after`. O usuário da clínica **não** pode alterar essas colunas (GRANT UPDATE por coluna, como no B.IA).
- `platform_admins` (user_id, nome) — só servidor. Primeiro admin criado por script (`scripts/criar-admin.mjs`, como no B.IA).
- `support_sessions` e `admin_audit_log` — como no B.IA.
- `clinic_events` (clinic_id, quando, tipo, quem, detalhe jsonb sem dado pessoal de paciente): cadastro, mudança de plano, de situação, pagamento confirmado/vencido, teste estendido, usuário convidado/desativado, cargo alterado, entrada de suporte. É a "auditoria" que o Admin mostra por clínica. *Proposta aprovada:* auditoria de **conta**, não de cada alteração em paciente.

**Situação e efeitos** (*proposta aprovada*):
- `em_teste`: tudo do plano liberado até `trial_ends_at`; faixa "Teste grátis: faltam N dias".
- `ativa`: normal.
- `atrasada`: faixa para o Dono com link da fatura; tudo funciona.
- `suspensa` (após `grace_days` atrasada, ou manual pelo admin, ou fim do teste sem pagamento): **somente leitura** em tudo, exportações continuam; mensagens automáticas, agente de IA e envio de cobrança a paciente param; faixa explicando e com link para pagar.
- `cancelada` (pela clínica ou pelo admin): igual a suspensa até `delete_after` (cancelamento + 90 dias); aviso por e-mail 15 dias antes. *Chamada do construtor:* a exclusão não é automática — o Admin lista "clínicas a apagar" e o dono confirma, porque é irreversível e envolve prontuário (com exportação prévia).
- Os crons (`/api/cron/messages`, `/api/cron/payments`) e o webhook do Evolution passam a ignorar clínicas suspensas/canceladas.

**Admin (`/admin`)** — layout próprio, fora do `(dashboard)`, acessível só para `platform_admins` (checado no `proxy.ts` e em cada rota `/api/admin/*`).
- **Clínicas**: busca, filtro por situação e plano; colunas nome, plano, situação, fim do teste, próxima cobrança, dentistas/limite, criada em.
- **Ficha da clínica**: dados gerais e de cobrança; plano e situação; teste; cobranças (espelho do Asaas, com link da fatura); usuários (nome, e-mail, cargo, sem dados de pacientes); auditoria (`clinic_events`). Ações: mudar plano, estender teste, suspender/reativar, cancelar, "entrar como esta clínica".
- **Entrar como** (*proposta aprovada*): sessão de suporte de 2 h como Dono, faixa fixa "Você está como {clínica} — Sair", entrada e saída em `admin_audit_log` e `clinic_events`. Sem pedido de autorização da clínica nesta versão.
- **Planos**: criar/editar/desativar; módulos marcados por checkbox (essenciais marcados e travados). Plano desativado some do cadastro mas continua valendo para quem já tem.
- **Troca de plano** (regra do B.IA): preço vale a partir da próxima cobrança; módulos e limite valem na hora. Rebaixar para um plano com menos dentistas do que a clínica tem: permitido, mas a clínica não cadastra novos até ficar dentro do limite.

**Na clínica:** Configurações → **Plano e cobrança** (só Dono): plano, situação, fim do teste, forma de pagamento, faturas, trocar forma de pagamento, cancelar assinatura.

**A Anne** (*proposta aprovada*): plano **"Fundadora"** (não público, todos os módulos, preço 0 ou o que o dono definir), situação `ativa`, sem assinatura no Asaas até o dono decidir.

### 6.4 Rotas do servidor com chave de serviço

As rotas que usam `src/lib/supabase/admin.ts` ignoram RLS. Toda rota autenticada (não `public`, `cron` ou `webhooks`) passa a chamar um guarda único, por exemplo `exigirModulo(modulo, 'read'|'write')`, que resolve clínica + nível com as mesmas regras de `clinic_module_level` e responde 403. `getCurrentClinic()` passa a ler `clinic_users`. As rotas de escrita também recusam com a clínica suspensa/cancelada. As rotas de Relatórios/Indicadores exigem `relatorios` e, para números financeiros, também `financeiro: read` (*chamada do construtor*).

### 6.5 Cadastro e cobrança (etapa 3)

**Página `/cadastro`** (substitui `/register`; `/register` redireciona). Aceita `?plano=<id>` vindo do site.
```
1. Plano     → escolhe entre os planos públicos (mostra preço, dentistas, módulos, dias grátis)
2. Clínica   → nome, CPF ou CNPJ, telefone, endereço
3. Você      → nome, e-mail, senha
4. Pagamento → [Cartão] ou [Pix/boleto]
→ confirmação de e-mail → Agenda, com faixa do teste
```
- Tudo é criado por uma rota do servidor (usuário, clínica, Dono, cargos prontos, mensagens padrão, cliente no Asaas, assinatura), não mais pelo trigger `handle_new_user`. O trigger deixa de criar clínica, porque usuários convidados também passam por `auth.users`.
- Confirmação de e-mail ligada no Supabase; e-mail já usado recebe mensagem clara.
- **API pública** `GET /api/public/planos` para o site listar planos públicos e preços.
- Proteção contra abuso: limite de cadastros por IP e por e-mail; validação de CPF/CNPJ.

**Asaas (conta do Sistema Dental)** — reaproveitar `B.IA/src/lib/cobranca/*` e `src/app/api/webhooks/asaas` do B.IA, num caminho novo aqui (`/api/webhooks/assinatura`, com token próprio, separado do webhook das clínicas).
- Cria cliente e assinatura mensal com primeiro vencimento em `trial_ends_at`.
- **Cartão**: a clínica cadastra o cartão numa página do Asaas; o sistema nunca recebe o número. O construtor deve confirmar na documentação do Asaas qual recurso faz isso com primeira cobrança só no fim do teste (checkout hospedado ou link de pagamento com tokenização). **Se nenhum servir (decisão do dono):** quem escolheu cartão recebe o link da 1ª mensalidade alguns dias antes do fim do teste, paga com cartão por ele, e as cobranças seguintes são automáticas no mesmo cartão.
- **Pix/boleto**: a fatura é gerada 5 dias antes do fim do teste e enviada por e-mail (Asaas) com o link; a faixa do teste mostra o link.
- Webhook: pago → `ativa`; vencido → `atrasada`; cron diário: `atrasada` há mais de `grace_days` → `suspensa`; `em_teste` com teste vencido e sem pagamento → `suspensa`. Eventos com dedupe pelo id (como `subscription_events` do B.IA).
- Estender teste no Admin muda o vencimento da próxima cobrança no Asaas.

## 7. Ordem de construção

Cada etapa tem plano próprio, SQL próprio, PR para develop, teste na homologação e só então produção.

1. **Cargos e usuários** — módulos, `clinic_roles`, `clinic_users`, policies novas, guarda das rotas, telas Usuários e Cargos, menu, migração da Anne. Planos ainda não existem: todas as clínicas com todos os módulos.
2. **Planos, Admin e situações** — `plans`, colunas da clínica, `platform_admins`, suporte, auditoria, `/admin`, faixas, somente leitura, crons respeitando situação, plano Fundadora para a Anne.
3. **Cadastro e cobrança** — `/cadastro`, API pública de planos, Asaas do Sistema Dental, webhook, cron de situação, tela Plano e cobrança.

## 8. Testes e segurança

- Testes de RLS automáticos (como `B.IA/tests/integracao/rls.test.ts`) contra um projeto Supabase de teste: recepcionista não lê prontuário nem financeiro; "só vê" não escreve; módulo fora do plano some; suspensa não escreve; usuário de outra clínica não lê nada; Dono não perde acesso.
- Testes unitários do cálculo de nível (`cargo × plano × situação`) e da máquina de situações.
- Conferência manual na homologação com três logins (Dono, Dentista, Recepcionista) e um admin.
- Migração da produção só com autorização explícita do dono, após backup conferido.

## 9. Chamadas do construtor após a revisão

- **Limite de dentistas** conta as linhas de `professionals` (quem tem agenda); recepcionista sem agenda não é profissional e não conta. `max_professionals` nulo = sem limite (plano Fundadora).
- **Uma clínica por login** nesta versão: convite para e-mail que já está em outra clínica é recusado com mensagem clara. A sessão de suporte do admin é à parte (admin não é usuário de clínica) e, enquanto ativa, define a clínica dele.
- **WhatsApp com clínica suspensa/cancelada:** mensagens recebidas continuam sendo gravadas; param só as respostas automáticas, o agente de IA e os envios agendados. O "somente leitura" vale para o usuário, não para o registro que o sistema faz do que chega.
- **Cancelamento:** pela clínica, com período pago, fica `ativa` até o fim do período e depois `cancelada`; durante o teste, `cancelada` na hora. A assinatura no Asaas é removida no ato (sem novas cobranças). `delete_after` = data em que virou `cancelada` + 90 dias.
- **Ordem do cadastro:** usuário, clínica, Dono e cargos são criados na hora; cliente e assinatura no Asaas só depois da confirmação do e-mail (cadastro não confirmado em 7 dias é apagado). **Um teste grátis por CPF/CNPJ:** um segundo cadastro com o mesmo documento entra sem teste.

## 10. Deixado ao construtor

- Nomes de arquivos, componentes e rotas internas, seguindo o padrão do projeto e do B.IA.
- Atribuição fina de cada tabela a um módulo (6.1) e o tratamento de tabelas compartilhadas.
- Textos das faixas, e-mails e telas, no tom do sistema.
- Como esconder botões por permissão (hook/contexto a partir do `ClinicProvider`).
- Limites exatos de abuso no cadastro.
- Recurso do Asaas para cartão com teste (com o anti-objetivo de nunca tocar no número do cartão).
