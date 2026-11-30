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

## Dúvidas comuns

**A pessoa não recebeu o e-mail do convite.** Peça para olhar o spam e, se não estiver lá, use **Reenviar convite** (ou **Enviar link de senha**).

**A pessoa esqueceu a senha.** Na lista de **Usuários**, clique em **Enviar link de senha** na linha dela.

**Quero que alguém tenha quase tudo, menos o Financeiro.** Crie um cargo novo copiando de **Recepcionista** ou **Dentista**, ajuste a grade e salve.

**Cadastrei o profissional, mas ele não aparece no convite.** Cadastre antes em [Profissionais](#profissionais).
