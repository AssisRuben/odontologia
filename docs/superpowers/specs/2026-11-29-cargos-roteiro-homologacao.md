# Roteiro de homologação: cargos e usuários

Para quem vai testar: siga na ordem. Marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só dados de teste (nomes e e-mails inventados, por exemplo `teste+dentista@exemplo.com`).

O arquivo de SQL é `supabase/2026-11-29-cargos-usuarios.sql`. Em cada ambiente a ordem é: **primeiro o SQL, depois o merge e o deploy do código**. Isso é seguro porque o código antigo continua funcionando depois do SQL: os logins existentes viram Dono com todos os módulos, `professionals.user_id` é mantido e o cadastro novo também cria o Dono.

**Homologação:** (1) backup e conferências (item 0); (2) rodar o SQL na homologação (item 2); (3) fazer o merge do PR na `develop`; (4) aguardar o deploy da homologação; (5) testes (itens 3 a 6).

**Produção (só com autorização do dono e backup conferido):** (1) conferências; (2) rodar o SQL na produção; (3) PR `develop` para `main` e merge; (4) aguardar o deploy; (5) conferências na produção (item 7).

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npm run test:rls`: testa o SQL num banco em memória (banco novo, arquivo da migração duas vezes e o schema antigo) e precisa terminar com `0 falha(s)`.
- [ ] Confirmar que existe um backup recente do banco (Supabase > Database > Backups) e anotar a data.
- [ ] No SQL Editor, listar as policies de storage e guardar o resultado:
  `SELECT policyname FROM pg_policies WHERE schemaname = 'storage';`
- [ ] Anotar quantos logins existem hoje (a tabela clinic_users ainda não existe): `select count(DISTINCT user_id) from professionals where user_id is not null;`. Este é o número de logins de antes.

## 1. Configurar o e-mail e o endereço do convite (Supabase da homologação)

- [ ] Em Authentication > URL Configuration, incluir em Redirect URLs: `https://homolog.sistemadental.com.br/definir-senha`.
- [ ] Em Authentication > Email Templates > "Invite user", conferir que o texto está em português e que o link do botão aponta para o endereço do sistema.
- [ ] (Antes da etapa de produção) incluir também `https://sistemadental.com.br/definir-senha` na produção, com o endereço de produção correto.

## 2. Rodar o SQL

- [ ] Abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.
- [ ] Se o arquivo parar com erro dizendo que há mais de um login em uma clínica (ou um login em mais de uma clínica), nada foi alterado. Leia a mensagem: ela diz o que fazer (deixar um só login por clínica, `professionals.user_id = NULL` nos demais), depois rode de novo.
- [ ] Ler as mensagens (NOTICE) no resultado. Se aparecerem policies de storage com outros nomes, elas são só avisadas, não apagadas: anotar os nomes e avisar o desenvolvedor.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro e sem criar Donos novos.
- [ ] Se o pré-check passou, conferir: `select count(*) from clinic_users;` deve ser igual ao número de logins de antes (item 0).
- [ ] Conferir as policies de storage de novo, com a mesma consulta do item 0.
- [ ] Depois deste arquivo, **não** rodar de novo estes SQLs antigos, porque recriam a função e as policies antigas: `2026-11-02-isolamento-por-clinica.sql`, `2026-11-02-whatsapp-automatico.sql`, `2026-11-04-cobranca-asaas.sql`, `2026-11-05-funil-orcamentos.sql`, `2026-11-05-livro-caixa.sql`.
- [ ] **SÓ NA HOMOLOGAÇÃO, com uma clínica de teste. NUNCA NA PRODUÇÃO.** No Supabase, tentar apagar (Authentication > Users) o login do único Dono dessa clínica de teste: deve falhar com o erro `ULTIMO_DONO`. É o esperado.

## 3. Preparar os três logins de teste

- [ ] Entrar como Dono da conta de teste. Menu completo, todos os cartões em Configurações (incluindo **Usuários** e **Cargos**).
- [ ] Em Configurações > Cargos, conferir que existem Dono (Acesso total, sem lápis nem lixeira), Dentista e Recepcionista.
- [ ] Em Configurações > Usuários, convidar `teste+dentista@exemplo.com` (nome "Dentista Teste", cargo Dentista, ligado a um profissional da agenda) e `teste+recepcao@exemplo.com` (nome "Recepção Teste", cargo Recepcionista).
- [ ] Os dois ficam com situação "Convite enviado".

## 4. O link do convite

- [ ] Sem ninguém logado no navegador (janela anônima): abrir o link do e-mail do Dentista, definir uma senha e entrar. Deve cair em uma tela que o cargo permite.
- [ ] Em um navegador onde **outro usuário já está logado** (por exemplo o Dono), abrir o link do convite da Recepção: deve criar a senha da Recepção, e **não** pode trocar a senha do usuário que já estava logado. Depois, conferir que o Dono ainda entra com a senha de antes.
- [ ] Abrir um link já usado ou vencido: deve aparecer "Este link expirou". Em Usuários, **Reenviar convite** gera um novo.
- [ ] Abrir `/definir-senha` sem link nenhum: também mostra "Este link expirou".
- [ ] Para um usuário que já entrou (ou abriu o link e fechou sem definir a senha), a linha dele em Usuários mostra **Enviar link de senha**: o aviso diz "Link enviado para" e o e-mail; o link leva a **Definir senha**. A sua própria linha não tem esse botão.
- [ ] Depois de definir a senha por um link, a barra de endereço não mostra mais `#access_token=...`.

## 5. Conferir cada cargo

### Dono
- [ ] Menu, barra de baixo e "Mais" completos; todos os cartões em Configurações (Configurações da clínica, Gestão de profissionais, Usuários, Cargos, Taxas de maquininhas, Laboratórios de prótese, Configurações de mensagens, Gestão de convênios, Modelos de anamnese, Pagamentos, Inteligência artificial e Agente do WhatsApp); todas as abas e botões da ficha do paciente.

### Dentista (`teste+dentista@exemplo.com`)
- [ ] O menu não mostra Financeiro e Relatórios. Configurações aparece, só com os cartões Laboratórios de prótese, Configurações de mensagens e Gestão de convênios.
- [ ] Em Configurações > Gestão de convênios e Configurações de mensagens (só vê): as telas abrem para leitura, sem Adicionar, Excluir, Salvar operadora, Desativar nem botões de conectar. Em Laboratórios de prótese (vê e altera) dá para adicionar e editar.
- [ ] Abrir `/financeiro` pelo endereço: aparece "Você não tem acesso a este módulo".
- [ ] Abrir `/api/comissoes` no navegador, logado como Dentista: deve ser recusado (erro de acesso), sem mostrar dados.
- [ ] Ficha do paciente: não há a aba Pagamentos; abrir `?aba=pagamentos` na ficha cai na Visão Geral.
- [ ] Orçamentos: não aparecem "Cobrado", "Gerar cobrança" nem opção de link de pagamento no WhatsApp.
- [ ] Mensagens e Convênios (só vê): as telas abrem, mas somem Enviar WhatsApp, Criar guia, lote e registrar pagamento.
- [ ] Agenda e prontuário: consegue criar consulta, evolução e anamnese.
- [ ] Relatórios: não abre (sem acesso).

### Recepcionista (`teste+recepcao@exemplo.com`)
- [ ] A ficha não tem as abas Anamneses, Tratamentos e Evoluções, nem o cartão "Últimas Evoluções".
- [ ] Na Agenda, o popover da consulta não tem "Adicionar evolução".
- [ ] Configurações mostra só Laboratórios, Mensagens, Convênios e Agente.
- [ ] Em `/configuracoes/mensagens`, o horário fica desabilitado e não há botão Salvar.
- [ ] Financeiro abre e permite lançar despesas e pagamentos.

## 6. Usuários e cargos (como Dono)

- [ ] Criar o cargo "Auxiliar" só com Estoque ("Vê e altera"). Convidar um terceiro e-mail de teste com esse cargo, abrir o link, definir senha: o menu mostra só Estoque.
- [ ] Cargo que só tem Financeiro: ao entrar, cai em `/agenda` e é levado para `/financeiro`.
- [ ] Cargo com tudo em "Não vê": aviso "Seu cargo ainda não tem acesso a nenhum módulo", com botão Sair.
- [ ] Trocar o cargo e o profissional da agenda de um usuário; a pessoa vê a mudança ao recarregar.
- [ ] Desativar um usuário: ele não entra mais (aviso de desativado). Reativar: volta a entrar.
- [ ] Dar o cargo Dono a outro usuário de teste e depois voltar o cargo dele para Recepcionista: funciona. A sua própria linha fica sem caixas de escolha nem Desativar.
- [ ] Tentar apagar um cargo que tem usuário: o botão fica desabilitado. Apagar um cargo sem usuários: funciona.
- [ ] Criar um cargo usando "Copiar de" Recepcionista: a grade vem preenchida igual.
- [ ] Um login sem vínculo com nenhuma clínica entra e vê o aviso com "Configurações → Usuários".
- [ ] Não é possível desativar nem trocar o cargo do único Dono.

## 7. Produção (só com autorização do dono)

- [ ] O dono autorizou por escrito (mensagem) a aplicar na produção.
- [ ] Backup recente conferido (item 0) e Redirect URL de produção incluído (item 1).
- [ ] Repetir na produção **somente** estes passos: do item 0 (backup e consultas, contagem de logins); do item 2 (rodar o SQL, ler NOTICEs, rodar de novo, conferir contagem e policies). **Não** repetir o teste do `ULTIMO_DONO` (apagar login) nem criar usuários ou cargos de teste. Depois do deploy, entrar com a conta da clínica atual: deve entrar como **Dono** e ver tudo, com menu e Configurações iguais aos de antes.
- [ ] Só então convidar a equipe real, um a um, em Configurações > Usuários.
