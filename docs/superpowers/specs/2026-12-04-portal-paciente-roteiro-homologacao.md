# Roteiro de homologação: portal do paciente (parte 1)

Para quem vai testar: siga na ordem. Marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só dados de teste (pacientes inventados, telefone seu). Nunca use dados reais de clínica.

"Colar no SQL Editor e clicar em Run" quer dizer: no Supabase, abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.

> **⚠️ ATENÇÃO: PRIMEIRO O SQL, DEPOIS O DEPLOY. NUNCA AO CONTRÁRIO.**
>
> O arquivo `supabase/2026-12-04-portal-paciente.sql` roda na homologação **antes do merge do PR**, e na produção **antes do merge `develop` para `main`**. Se o código novo for para o ar antes do SQL, **não é só o portal que quebra**:
> - **toda marcação pelo agente do WhatsApp falha** (o código chama `book_whatsapp_appointment` com o parâmetro novo `p_source`, que só existe depois do SQL);
> - **o envio automático de mensagens falha para todas as clínicas** (o ciclo lê a coluna `clinics.portal_config`, que só existe depois do SQL): confirmações, lembretes, cobranças, aniversários, tudo para.
>
> O SQL deve rodar **depois** de `supabase/2026-12-04-etiquetas-consulta.sql` (que já está em produção). Pode rodar mais de uma vez sem problema, e não atrapalha o código antigo que está no ar (pode rodar com folga antes do merge).

O que o SQL faz, em palavras simples:
- cria as tabelas de links e de acessos do portal e a configuração do portal na clínica;
- cria as funções que contam erros de data e bloqueiam o link (`portal_registrar_erro`, `portal_registrar_acerto`, `portal_garantir_link`). A `portal_registrar_acerto` é apagada e recriada a cada execução, por isso é normal;
- troca a função de marcar consulta (`book_whatsapp_appointment`): agora ela sabe se veio do WhatsApp ou do portal e limita as marcações em aberto por paciente (`LIMITE_PORTAL`);
- liga o módulo `portal_paciente` em todos os planos;
- troca a função de excluir paciente (`excluir_paciente`): o link e os acessos do portal não contam mais como "histórico" (um cadastro duplicado que só teve o link copiado pode ser excluído; o link vai junto);
- troca a função que cria os modelos de mensagem de **clínicas novas** (`seed_message_settings`): só elas já nascem com a linha `{portal}` na confirmação e no lembrete. **Modelos já salvos não mudam.** Clínica antiga adiciona a linha em **Mensagens > Automáticas**: no lembrete, pelo botão do aviso (que só aparece com o portal ligado); na confirmação, digitando a linha à mão (ver a seção B).

Mudança de comportamento no WhatsApp (proposital): **uma consulta remarcada pelo agente do WhatsApp agora mantém a origem da consulta original.** Se a original foi marcada na agenda (manual) ou não tinha origem, a nova também não terá: ela **perde a marca WhatsApp** na agenda e **deixa de contar no limite de consultas futuras marcadas pelo WhatsApp** do agente. Isso é esperado (a remarcação não é uma marcação nova); não registrar como defeito.

Regras de bloqueio (para conferir mais adiante):
- 5 datas erradas seguidas: espera de 15 minutos. Um celular que já está logado continua funcionando durante a espera.
- 10 datas erradas acumuladas: acesso travado até a clínica destravar. A trava derruba até os celulares já logados.
- Data digitada em formato inválido (incompleta, letras) **não conta** como erro.

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npx vitest run` e `npm run test:rls`: precisam terminar sem falhas. Rodar também `npx tsc --noEmit` e `npm run build`. Já feito nesta entrega: 3591 testes e 831 testes de banco passando.
- [ ] Ter na homologação uma clínica de teste com: usuário **Dono**, um **Dentista** com agenda e expediente cadastrado (dias e horários), e um paciente de teste com **telefone seu** (para receber o WhatsApp) e **data de nascimento preenchida**.
- [ ] Ter um segundo paciente de teste, também com data de nascimento.
- [ ] Ter um celular com navegador e, se possível, um iPhone e um Android.

## A. Antes do merge: SQL e variável

- [ ] Colar `supabase/2026-12-04-portal-paciente.sql` no SQL Editor da homologação e clicar em Run. Deve terminar sem erro.
- [ ] Rodar o mesmo arquivo uma segunda vez: deve terminar sem erro.
- [ ] Gerar o segredo do portal, com **no mínimo 32 caracteres**: `openssl rand -base64 48` (ou outro gerador de senha longa).
- [ ] No Coolify da homologação, criar a variável `PORTAL_SECRET` com esse valor. Se o valor tiver o sinal `$`, marcar **Is Literal**.
- [ ] Guardar o segredo em local seguro. **Trocar `PORTAL_SECRET` depois desloga todos os pacientes** de todos os celulares (eles digitam a data de novo).
- [ ] Fazer o redeploy da homologação (a variável só vale depois do deploy) e esperar terminar.
- [ ] Conferir: sem `PORTAL_SECRET`, ou com menos de 32 caracteres, aparece "Portal indisponível" em dois lugares: na página do paciente ("Portal indisponível. Fale com a clínica.") e em **Configurações > Portal do paciente** ("Portal indisponível no servidor; fale com o suporte."). Com a variável certa, nenhum dos dois aparece. (Teste opcional: usar um segredo curto, ver as mensagens, voltar ao certo.)
- [ ] Conferir que o SQL acima **já rodou** na homologação. Só então fazer o merge do PR na `develop` e esperar o deploy (código antes do SQL derruba o agente do WhatsApp e as mensagens automáticas; ver o aviso no topo).

## B. Ligar o portal na clínica de teste

- [ ] Entrar como Dono em **Configurações > Portal do paciente**. Ligar o portal.
- [ ] Ligar **Portal ligado**. Marcar **Paciente pode marcar consulta nova** e, em "Tipos de consulta que o paciente pode marcar", liberar **Avaliação** (e, se quiser, outros tipos). Se aparecer o aviso para preencher o horário da clínica, preencher em **Configurações > Agente** primeiro. Em **Remarcar/desmarcar até ... horas antes**, definir o limite (por exemplo, 24). Clicar em **Salvar**: aparece "Salvo". Recarregar a página: tudo continua como foi salvo.
- [ ] Em **Configurações > Profissionais**, abrir o dentista de teste: ligar **Aceita marcação online (WhatsApp e portal)** e conferir que há dias e horários de expediente. Salvar.
- [ ] Em **Mensagens > Automáticas** (menu Mensagens, não Configurações), com o portal já ligado e salvo: se o modelo do **lembrete** não tem `{portal}` (clínica antiga), aparece o aviso "Inclua o link do portal no lembrete". Clicar em **Incluir link do portal** e conferir que a linha entrou no lembrete. Esse aviso só existe para o lembrete. Na **confirmação**, digitar a linha à mão no fim do texto: `Veja, confirme ou remarque: {portal}` e salvar. Em clínica criada depois do SQL, a linha já vem nos dois modelos.
- [ ] Com o portal **desligado** (teste rápido): o link de um paciente mostra que o portal não está disponível. Ligar de novo.
- [ ] Tipo desativado não trava a tela: com **Avaliação** liberada e salva, ir em **Configurações > Agente** e desativar Avaliação (ou removê-la). Voltar em **Configurações > Portal do paciente**: Avaliação não aparece mais na lista; **Salvar** funciona (aparece "Salvo"), e desligar o portal também salva. Reativar Avaliação no agente e liberá-la de novo no portal.

## C. No celular: o caminho do paciente

Use o paciente de teste 1, com o seu telefone.

- [ ] No prontuário do paciente, aparece "Último acesso ao portal: Ainda não acessou" e os botões **Enviar link do portal**, **Copiar link** e **Gerar novo link**.
- [ ] Clicar em **Enviar link do portal**: a mensagem chega no WhatsApp do celular com o endereço `/p/...`. (Paciente sem data de nascimento: o botão fica desabilitado com explicação.)
- [ ] Abrir o link no celular. A tela pede a **data de nascimento**.
- [ ] Digitar uma data incompleta ou com letras: mostra aviso de formato e **não conta como erro**.
- [ ] Digitar a data **com as barras e sem zeros**, por exemplo `5/3/1990` (dia e mês com um dígito): o campo vira `05/03/1990` sozinho e o botão **Entrar** fica disponível. Digitar só números (`05031990`) também vira `05/03/1990`. Apagar com a tecla de apagar funciona normalmente, sem travar nas barras.
- [ ] Errar a data **5 vezes** (datas completas, mas erradas): aparece a espera de 15 minutos e a data certa não entra durante a espera.
- [ ] Em outro celular/navegador já logado antes da espera (se tiver): continua funcionando durante a espera.
- [ ] Depois da espera, digitar a data **certa**: entra no portal. (Desenvolvedor: para não esperar os 15 minutos, pode limpar o bloqueio direto no banco, só em teste.)
- [ ] Conferir as **5 abas**: **Início**, **Consultas**, **Tratamento**, **Pagar**, **Docs e cuidados**. Todas abrem, sem erro.
- [ ] **Confirmar** uma consulta futura marcada na agenda: o botão funciona, a tela volta mostrando a consulta confirmada. Na agenda do sistema, a consulta aparece confirmada. **Não** ganha a marca **Portal**: confirmar não muda a origem da consulta (se ela foi marcada na agenda, continua sem marca; se veio do WhatsApp, continua com a marca WhatsApp).
- [ ] **Remarcar**: escolher outro horário livre. A consulta nova aparece e a antiga fica cancelada pelo paciente. A nova **mantém a origem da original**: consulta marcada na agenda continua sem marca, consulta do WhatsApp continua WhatsApp. **Não** aparece a marca **Portal** (ela só aparece em consulta marcada pelo **Marcar** do portal, no item abaixo).
- [ ] **Remarcar com dentista sem expediente:** em **Configurações > Profissionais**, apagar temporariamente o expediente de um dentista que tem consulta futura com o paciente. No portal, tocar em **Remarcar** nessa consulta: em vez dos dias, aparece "Para remarcar, fale com a clínica." e o botão **Falar com a clínica**. Recolocar o expediente.
- [ ] **Desmarcar**: aparece a pergunta de confirmação; cancelar na pergunta não faz nada; confirmar cancela a consulta.
- [ ] **Marcar** uma consulta nova (tipo Avaliação): só aparecem dentistas com marcação online e horários livres. Marcar. Na agenda do sistema, aparece com a marca **Portal**.
- [ ] Tentar marcar mais consultas em aberto do que o limite por paciente: o portal recusa com mensagem clara (limite `LIMITE_PORTAL`).
- [ ] Consulta dentro do limite de horas (por exemplo, daqui a poucas horas): **Desmarcar** e **Remarcar** não são oferecidos, com orientação para ligar para a clínica.
- [ ] Abrir **Pagar**: lista as parcelas em aberto. Parcela com link de pagamento mostra o botão **Pagar**, que leva ao pagamento. Parcela sem link de pagamento mostra o botão **Falar com a clínica** (abre o WhatsApp da clínica) ou, se a clínica não tem WhatsApp cadastrado, o texto "Fale com a clínica para pagar". Conferir os dois casos se possível.
- [ ] **Falar com a clínica no celular.** Tocar em **Falar com a clínica** (em Pagar, ou numa consulta dentro do limite de horas): o **WhatsApp abre na conversa com o número da clínica** (o telefone cadastrado em Configurações da clínica, com o 55 do Brasil na frente). Não pode abrir "número inválido" nem uma conversa com outro número. Conferir com o telefone da clínica salvo com máscara, por exemplo `(11) 99999-0000`.
- [ ] **Sair.** No topo do portal, tocar em **Sair**: volta para a tela que pede a data de nascimento. Atualizar a página: continua pedindo a data (o celular deixou de estar lembrado). Digitar a data certa: entra de novo.
- [ ] No prontuário, "Último acesso ao portal" agora mostra data e hora.

## D. Outro paciente no mesmo celular

- [ ] No mesmo celular, abrir o link do **paciente de teste 2** (gere pelo prontuário dele com **Copiar link**).
- [ ] O portal **pede a data de novo** (não reaproveita o login do paciente 1).
- [ ] Voltar ao link do paciente 1: continua logado (ou pede a data, mas nunca mostra dados do paciente 2).

## E. Gerar novo link

- [ ] No prontuário do paciente 1, clicar em **Gerar novo link**. A pergunta "O link antigo para de funcionar. Continuar?" aparece. Confirmar.
- [ ] Abrir o **link antigo** no celular: não funciona (mensagem de link inválido ou expirado).
- [ ] Copiar/enviar o link novo: funciona e pede a data.
- [ ] Atenção: mensagens automáticas que **já estavam na fila** (confirmação ou lembrete agendados antes de clicar em **Gerar novo link**) saem com o **link antigo**, que não funciona mais. Isso é esperado; as mensagens criadas depois já levam o link novo. Se precisar, use **Enviar link do portal** para mandar o novo na hora.
- [ ] Excluir cadastro duplicado com link: cadastrar um paciente de teste duplicado (sem consultas nem nada), clicar em **Copiar link** no prontuário dele e depois excluir o paciente (**Editar paciente > Excluir paciente**). A exclusão funciona (antes falhava com "outros registros").

## F. Travas e suspensão

- [ ] Travamento: com o paciente 2, errar a data até acumular **10 erros** no total (passando pelas esperas, ou apenas de dias diferentes). O acesso fica **travado**; mesmo um celular já logado é barrado.
- [ ] No prontuário do paciente 2 aparece o botão **Destravar acesso** (é assim que a clínica libera; não precisa mexer no banco). Clicar: o paciente volta a conseguir entrar com a data certa.
- [ ] Deixar a clínica de teste bloqueada (suspensa pelo admin da plataforma, ou com o teste grátis vencido). O portal passa a ser **só leitura**: o paciente vê tudo, mas Confirmar, Remarcar, Desmarcar e Marcar não funcionam e mostram "A clínica está com o sistema bloqueado. Fale com a clínica."
- [ ] Reativar a clínica de teste e conferir que as ações voltam.

## G. Pontos que ninguém conseguiu conferir no celular ainda

Estes itens foram escritos e testados só por testes automáticos. O testador deve olhar com atenção, no celular de verdade:

- [ ] **Layout em 375 px.** Nenhuma das telas tem **rolagem horizontal**; os textos não são cortados; as **5 abas** cabem na barra inferior e todas dá para tocar. Conferir em celular pequeno (largura 375 px) e em um maior.
- [ ] **Adicionar à tela inicial.** No Android (Chrome: menu > Adicionar à tela inicial) e no iPhone (Safari: Compartilhar > Adicionar à Tela de Início): o atalho é criado, abre em tela cheia, com o nome do portal. **Atenção:** o ícone é só em SVG; no iPhone pode aparecer um **ícone genérico** (uma letra ou miniatura da página). Isso é esperado; anote como ficou. Se incomodar, ícone PNG fica para uma próxima versão.
- [ ] **Pergunta ao Desmarcar.** A caixa de confirmação aparece no celular, o botão de cancelar da caixa não desmarca, o de confirmar desmarca.
- [ ] **Redirecionamentos depois das ações.** Depois de Confirmar, Remarcar, Desmarcar e Marcar, o portal volta para a tela certa já com o resultado visível (consulta confirmada, nova consulta, etc.), sem tela em branco, sem erro e sem repetir a ação ao voltar/atualizar a página.
- [ ] **Voltar do navegador.** Depois de entrar com a data, o botão voltar do celular não cai numa tela quebrada.

## H. Produção (depois de a homologação passar)

O fluxo do projeto é: branch da tarefa, PR para a `develop`, e `develop` para `main`. Quem faz os merges é o dono. O SQL e a variável precisam estar prontos **antes** de cada merge.

- [ ] Antes do merge `develop` para `main`: colar `supabase/2026-12-04-portal-paciente.sql` no SQL Editor do **Supabase de produção** e clicar em Run (depois de `2026-12-04-etiquetas-consulta.sql`, que já está lá). Deve terminar sem erro.
- [ ] Rodar uma segunda vez para conferir que não dá erro.
- [ ] Gerar um `PORTAL_SECRET` **novo** para a produção (não reaproveitar o da homologação), com no mínimo 32 caracteres. No Coolify de produção, criar a variável (marcar **Is Literal** se tiver `$`). Guardar em local seguro.
- [ ] Conferir que o SQL **já rodou na produção** (item acima). Só então fazer o merge `develop` para `main` e esperar o deploy (a variável precisa estar salva antes do deploy). Código na produção sem o SQL derruba a marcação pelo agente do WhatsApp e as mensagens automáticas de **todas** as clínicas.
- [ ] Na clínica real, o portal vem **desligado**: ligar e salvar quando decidir, em **Configurações > Portal do paciente**. Só **depois** de ligar, em **Mensagens > Automáticas**, usar o botão **Incluir link do portal** no lembrete (o aviso só aparece com o portal ligado) e digitar à mão `Veja, confirme ou remarque: {portal}` na confirmação, porque modelos já salvos não mudam.
- [ ] Teste final na produção com um paciente de teste (telefone seu): enviar o link, entrar com a data, ver as abas. Depois apagar ou desativar o paciente de teste.
