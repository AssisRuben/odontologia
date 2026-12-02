## Para que serve

Aqui você escolhe quem entra no sistema e o que cada pessoa pode ver e alterar. Cada pessoa tem o seu próprio e-mail e senha, e um **cargo** que define o acesso. Só o **Dono** da clínica vê e usa as telas de **Usuários** e **Cargos**.

## Cargos prontos

O sistema já traz três cargos:

- **Dono**: acesso total a tudo. Não dá para editar nem apagar. Quem criou a conta da clínica é o Dono.
- **Dentista** e **Recepcionista**: já vêm preenchidos, como na tabela abaixo, e podem ser editados.

| Módulo | Dentista | Recepcionista |
| --- | --- | --- |
| Agenda | Vê e altera | Vê e altera |
| Pacientes | Vê e altera | Vê e altera |
| Prontuário | Vê e altera | Não vê |
| Orçamentos | Vê e altera | Vê e altera |
| Financeiro | Não vê | Vê e altera |
| Convênios | Só vê | Vê e altera |
| Mensagens | Só vê | Vê e altera |
| Agente de IA | Não vê | Vê e altera |
| Prótese | Vê e altera | Vê e altera |
| Estoque | Vê e altera | Vê e altera |
| Relatórios | Não vê | Não vê |
| Configurações | Não vê | Não vê |

## Convidar um usuário

1. Em **Configurações**, clique em **Usuários**.
2. Clique em **Convidar usuário**.
3. Preencha o **Nome** e o **E-mail** da pessoa e escolha o **Cargo**.
4. Se a pessoa é dentista e tem agenda, escolha em **Profissional da agenda** o profissional dela. Assim as consultas dela ficam ligadas a esse nome. Este campo é opcional.
5. Clique em **Convidar**.

A pessoa recebe um e-mail com um link. Ao abrir o link, ela cria a própria senha na tela **Definir senha** e já entra no sistema. Se o link expirar ("Este link expirou"), use **Reenviar convite** na linha dela, na lista.

Se a pessoa já entrou alguma vez (ou abriu o link mas não chegou a criar a senha) e precisa de uma senha nova, o botão da linha dela se chama **Enviar link de senha**: ela recebe um e-mail para criar outra senha na mesma tela **Definir senha**. Em qualquer caso aparece o aviso "Link enviado para" com o e-mail da pessoa.

Cada e-mail pertence a uma só clínica.

## Trocar o cargo ou desativar

Na lista de **Usuários**, troque o **Cargo** ou o **Profissional da agenda** direto nas caixas de escolha da linha da pessoa. A mudança vale na próxima vez que a pessoa abrir uma tela.

Para tirar o acesso de alguém, clique em **Desativar**. A pessoa não entra mais, mas o histórico dela (consultas, evoluções) continua. Para devolver o acesso, clique em **Reativar**.

Você pode dar o cargo **Dono** a outra pessoa, e também trocar o cargo ou desativar outro Dono. Só a sua própria linha fica travada: ninguém muda o próprio acesso. O último Dono da clínica não pode ser desativado nem ter o cargo trocado, para a clínica nunca ficar sem administrador.

## Criar ou editar um cargo

1. Em **Configurações**, clique em **Cargos**.
2. Clique em **Novo cargo**, dê um **Nome** (ex.: Auxiliar) e, se quiser, escolha **Copiar de** outro cargo para começar com as mesmas permissões.
3. Na grade, escolha para cada módulo uma das três opções:
   - **Não vê**: o módulo some do menu e não abre.
   - **Só vê**: a pessoa consulta, mas não cria, edita nem apaga.
   - **Vê e altera**: acesso completo ao módulo.
4. Clique em **Salvar**.

Para mudar um cargo existente, clique no lápis ao lado dele, ajuste a grade e salve. A lixeira só funciona quando nenhum usuário usa o cargo.

## O que acontece com "Só vê"

Com **Só vê**, a pessoa abre as telas do módulo e lê as informações, mas os botões de criar, editar, registrar e apagar não aparecem. Sem acesso a **Financeiro**, valores cobrados e links de pagamento também ficam escondidos nas fichas e nos orçamentos. Quem não tem acesso a um módulo e digita o endereço dele vê o aviso "Você não tem acesso a este módulo".

## Plano e situação da clínica

O que cada cargo pode ver também depende do **plano** da clínica e da situação dela.

**Plano.** Se um módulo não está no plano da clínica, ele some do menu para todo mundo, inclusive o Dono, mesmo que o cargo permita. Na grade de **Cargos**, esse módulo aparece com o aviso "Não incluso no seu plano". Para incluir o módulo, fale com o suporte. O plano também pode limitar quantos dentistas a clínica cadastra: ao passar do limite, aparece "Seu plano permite até N dentistas. Fale com o suporte para mudar de plano."

**Teste grátis.** Durante o teste aparece uma faixa avisando quantos dias faltam ("Teste grátis: faltam N dias", "falta 1 dia" ou "Último dia do teste grátis"). Quando o teste termina, o sistema fica em modo somente leitura.

**Conta suspensa, cancelada ou teste terminado.** O sistema fica em **modo somente leitura** para todos os cargos: dá para abrir e consultar tudo, mas não dá para criar, editar nem apagar, e os botões de alteração deixam de funcionar. Os dados continuam guardados. Com isso, as mensagens automáticas de WhatsApp, a resposta automática de confirmação e o agente de IA ficam parados. As mensagens que os pacientes enviam continuam sendo guardadas, e a resposta "1" ou "2" de confirmação ainda atualiza a consulta.

**Mensalidade em atraso.** Só o **Dono** vê a faixa de aviso. O sistema continua funcionando normalmente.

Para pagar a mensalidade, trocar a forma de pagamento ou cancelar, veja a seção "Plano e cobrança" logo abaixo. Para trocar de plano, estender o teste ou reativar uma conta suspensa pelo suporte, fale com ele.

**Suporte na sua clínica.** Para ajudar, o suporte pode entrar na sua clínica por até 2 horas, com acesso de Dono. Cada entrada e saída fica registrada.

## Plano e cobrança

Em **Configurações > Plano e cobrança** o **Dono** vê o plano e a mensalidade, a situação da clínica, a fatura em aberto, o histórico de faturas e as opções de forma de pagamento e de cancelamento.

**Como a cobrança funciona.** Ao criar a conta, a clínica ganha um **teste grátis** (cada CPF ou CNPJ tem direito a um só teste). A primeira fatura vence no último dia do teste e, depois, uma nova fatura é gerada todo mês, sempre pelo valor do plano.

**Forma de pagamento.** Você escolhe no cadastro e pode trocar quando quiser, na mesma tela:

- **Pix ou boleto:** a cada mês você recebe a fatura e paga pelo link dela.
- **Cartão:** o sistema **nunca** pede nem guarda o número do seu cartão. Você paga a primeira fatura pelo link (uma página segura do Asaas, a empresa que processa o pagamento) e as faturas seguintes são cobradas sozinhas nesse mesmo cartão.

**Fatura.** Quando há uma fatura em aberto, aparece o botão **Pagar agora** (também na faixa de aviso no alto da tela, só para o Dono). Ele abre a página de pagamento. Depois de pagar, a situação da clínica se atualiza sozinha em poucos minutos.

**Se a mensalidade atrasar:**

- Logo após o vencimento, a clínica fica **em atraso** e continua funcionando normalmente. O Dono vê a faixa "Há uma mensalidade em atraso" com o botão **Pagar agora**.
- Se o atraso chegar a **10 dias**, a clínica fica **suspensa**: o sistema passa a ser só de leitura, mas você ainda consegue abrir a fatura e pagar.
- Se o teste grátis terminar sem nenhum pagamento, a clínica também fica suspensa até a primeira fatura ser paga (ou até o suporte estender o teste).
- Ao pagar, a clínica volta ao normal sozinha.

**Cancelar.** Em **Cancelar assinatura** (o sistema pede uma confirmação):

- Se você já pagou algum período, o acesso continua até o dia anterior ao próximo vencimento, e só depois a conta fica cancelada.
- Se ainda está no teste grátis, o cancelamento vale na hora.
- Os dados ficam guardados por **90 dias** depois do cancelamento e depois são apagados.
- Não há novas cobranças depois que você cancela.

## Dúvidas comuns

**O sistema está só para leitura e eu não consigo alterar nada.** Veja a faixa no alto da tela: ela diz se o teste terminou ou se a conta está suspensa ou cancelada. Fale com o suporte.

**Criei a conta, mas não consigo entrar.** O cadastro só vale depois de clicar no link do e-mail de confirmação (olhe também o spam). Quem não confirma em 7 dias tem o cadastro apagado e precisa se cadastrar de novo.

**Paguei a fatura e o sistema ainda mostra atraso.** A confirmação do pagamento pode levar alguns minutos (boleto, até 2 dias úteis). Se passar disso, fale com o suporte.

**Um módulo some do menu, mas o cargo tem acesso.** Provavelmente ele não está incluído no plano da clínica. Fale com o suporte.

**A pessoa não recebeu o e-mail do convite.** Peça para olhar o spam e, se não estiver lá, use **Reenviar convite** (ou **Enviar link de senha**).

**A pessoa esqueceu a senha.** Na lista de **Usuários**, clique em **Enviar link de senha** na linha dela.

**Quero que alguém tenha quase tudo, menos o Financeiro.** Crie um cargo novo copiando de **Recepcionista** ou **Dentista**, ajuste a grade e salve.

**Cadastrei o profissional, mas ele não aparece no convite.** Cadastre antes em [Profissionais](#profissionais).
