## Para que serve

A ficha do paciente reúne tudo sobre ele: dados de contato, convênio, anamnese, odontograma, tratamentos, orçamentos, próteses, pagamentos, evoluções e documentos.

## Cadastrar um paciente

1. No menu, clique em **Pacientes**.
2. Clique em **Cadastrar paciente** (no celular, **Novo**).
3. Preencha **Nome completo** (obrigatório) e o que tiver: dados pessoais (CPF, nascimento, gênero, convênio e carteirinha), contato (telefone, WhatsApp, e-mail), endereço e responsável financeiro. São os mesmos campos de **Editar paciente**, então dá para completar depois.
4. Clique em **Cadastrar**.

Para achar um paciente, digite nome, telefone ou CPF na busca da lista, ou use **Buscar paciente** no alto de qualquer tela (veja [Acesso ao sistema](#acesso)). Não precisa acertar os acentos: "joao" acha "João".

![Lista de pacientes](/ajuda/img/pacientes-lista.png)

## Aniversariantes e retornos

Na lista de pacientes há duas abas para chamar o paciente de volta:

- **Aniversariantes**: quem faz aniversário no mês, em ordem de dia. O número ao lado da aba mostra quantos são.
- **Retornos semestrais**: quem veio pela última vez há 6 meses ou mais e não tem consulta marcada. Aparece a data da última consulta, dos mais antigos para os mais novos. Abra a ficha e use **Enviar WhatsApp** com o modelo de retorno, ou ligue e marque na [Agenda](#agenda).

A busca também funciona dentro das duas abas.

![Retornos semestrais](/ajuda/img/pacientes-retornos.png)

## Completar o cadastro

Na ficha, clique em **Editar**. A janela tem:

- **Dados pessoais**: nome, CPF, data de nascimento, gênero;
- **Contato**: **Telefone**, **WhatsApp** e **E-mail**. Marque **Não enviar WhatsApp** se o paciente não quer receber mensagens;
- **Endereço**;
- **Convênio**: **Particular** ou o convênio, com **Carteirinha** e **Validade**;
- **Responsável pelo pagamento (opcional)**: nome e CPF de quem paga, se não for o paciente (ex.: pais de uma criança).

Clique em **Salvar alterações**.

## Excluir um cadastro repetido

Se o mesmo paciente foi cadastrado duas vezes, abra a ficha do cadastro que sobrou, clique em **Editar** e, no fim da janela, em **Excluir paciente**. Confirme em **Excluir**.

Só dá para excluir um paciente que ainda não tem nada registrado: nenhuma consulta, evolução, anamnese, orçamento, pagamento, documento, guia, prótese ou conversa de WhatsApp. Se tiver, o sistema diz o que impede e o cadastro fica como está, porque o prontuário precisa ser guardado. Nesse caso, use o cadastro que tem o histórico. A opção aparece para quem pode alterar pacientes.

## Visão geral da ficha

A primeira aba, **Visão Geral**, mostra as informações de contato, as **Observações clínicas**, o **Odontograma**, as últimas evoluções e o total pago. No alto da ficha, **Enviar WhatsApp** manda uma mensagem ao paciente: texto livre ou um modelo pronto (lembrete, retorno, cobrança, link de pagamento).

![Ficha do paciente](/ajuda/img/pacientes-ficha.png)

No odontograma, cada dente com tratamento aparece colorido conforme o status (planejado, em andamento, concluído). Clique num dente colorido para ver os detalhes. Há também a visão dos dentes **Decíduos** (de leite).

## Anamnese

1. Abra a aba **Anamneses** e clique em **Nova anamnese**.
2. Escolha o **Modelo** (veja [Modelos de anamnese](#anamnese)).
3. Responda as perguntas e use **Observações gerais** para o que não couber nelas.
4. Clique em **Salvar anamnese**.

Com a [inteligência artificial](#ia) ativa, use **Preencher por voz**: dite ou escreva as respostas do paciente do seu jeito e clique em **Preencher com IA**. O sistema distribui as respostas nas perguntas do modelo; confira antes de salvar.

![Anamnese preenchida](/ajuda/img/pacientes-anamnese.png)

## Tratamentos e odontograma

1. Abra a aba **Tratamentos** e clique em **Novo Tratamento**.
2. Preencha o **Procedimento** (ex.: Canal), o **Profissional**, a **Data**, o **Valor (R$)** e o **Status**: **Planejado**, **Em andamento**, **Concluído** ou **Cancelado**.
3. Em **Dentes e faces**, clique nos dentes e escolha as faces (Mesial, Distal, Oclusal / Incisal, Vestibular, Lingual / Palatino ou Toda a superfície).
4. Se o paciente tem convênio, escolha **Convênio** e busque o procedimento na tabela da operadora. O valor vem da tabela, e o procedimento entra numa guia (veja [Convênios: guias e lotes](#convenios)).
5. Ao concluir, preencha **Executado em**: essa data é usada na comissão do dentista.
6. Clique em **Salvar tratamento**.

Quando um tratamento é concluído, ele mostra **Material pendente**: clique em **Dar baixa** para tirar do [Estoque](#estoque) o material usado (ou indicar que não usou material). Tratamentos de convênio aparecem também em **Guias**, logo abaixo.

Os tratamentos aparecem no odontograma da **Visão Geral**.

![Tratamentos do paciente](/ajuda/img/pacientes-tratamentos.png)

## Evoluções

A evolução é o registro do que foi feito em cada atendimento. Ela é criada pela [Agenda](#agenda): clique na consulta e em **Adicionar evolução**.

- Escreva a evolução ou fale. Com a [IA conectada](#ia), use **Gravar**: o áudio é transcrito pela IA, que reconhece termos de odontologia (faces, dentes, procedimentos, produtos). Sem IA, aparece **Ditar**: o navegador escreve enquanto você fala, mas costuma errar termos técnicos. Clique em **Parar** para terminar.
- **Organizar com IA** deixa o texto no formato de prontuário e pode sugerir próximos passos, como marcar retorno.
- **Adicionar imagem** anexa fotos ou radiografias.
- Se o procedimento concluído usa material de um kit, o sistema pergunta se quer dar baixa no [Estoque](#estoque).

Todas as evoluções ficam na aba **Evoluções** da ficha, da mais nova para a mais antiga.

![Evoluções do paciente](/ajuda/img/pacientes-evolucoes.png)

## Orçamentos, próteses e pagamentos

- **Orçamentos**: crie e envie orçamentos ao paciente pela ficha. O passo a passo está em [Orçamentos](#orcamentos).
- **Próteses**: lista os trabalhos de laboratório do paciente, com o histórico de idas e voltas (veja [Prótese](#protese)).
- **Pagamentos**: lista as cobranças do paciente. **Nova cobrança** registra um pagamento ou gera boleto, Pix ou carnê (veja [Financeiro](#financeiro)).

## Documentos

1. Abra a aba **Documentos** e clique em **Adicionar** (ou em "Clique para adicionar arquivos").
2. Escolha o arquivo (imagens, PDFs e documentos) e a categoria: **Radiografia**, **Documento** ou **Outros**.

Clique num documento para abri-lo.

## Emitir atestados, declarações e receitas

Na aba **Documentos** da ficha, clique em **Emitir documento** e escolha o tipo:

- **Atestado de afastamento**: afasta o paciente por um número de dias;
- **Atestado de período**: atesta o período em que o paciente esteve em atendimento;
- **Declaração de comparecimento**: confirma que o paciente esteve na clínica, com os horários da consulta do dia;
- **Declaração de acompanhante**: confirma que alguém acompanhou o paciente;
- **Receituário**: receita de medicamentos.

Abre uma janela com o formulário e, abaixo dele, o texto do documento numa caixa que você pode editar. Os dados já vêm preenchidos: paciente, dentista com o CRO, clínica e os horários da consulta do dia. O texto pode ser editado antes de imprimir; **Refazer a partir do modelo** devolve o texto original. Quando estiver certo, clique em **Emitir e imprimir**: abre a folha para impressão. Para guardar em arquivo, escolha **Salvar como PDF** na janela de impressão do navegador.

Os documentos emitidos ficam em **Documentos emitidos**, na mesma aba. Use **Reimprimir** para imprimir de novo. Não confunda com os arquivos que você anexa na aba (radiografias, PDFs e outros, descritos em **Documentos** acima): esses são arquivos enviados; os documentos emitidos são gerados pelo sistema.

**Quem pode emitir**

- Atestados e receituário exigem a permissão de **Prontuário**: quem pode editar emite, quem pode ver apenas consulta e reimprime.
- Declarações exigem a permissão de **Pacientes**. Por isso a recepção consegue emitir declarações.

**Dentista.** Quem está vinculado a um dentista (e não é o Dono) emite apenas no nome dele. O Dono e quem não tem dentista vinculado, como a recepção, escolhem o dentista. Se o dentista não tem CRO cadastrado, o sistema avisa e o documento sai só com o nome; cadastre o CRO em **Configurações > Gestão de profissionais** (veja [Profissionais](#profissionais)).

**CID.** O CID só aparece no documento se você marcar **Paciente autorizou incluir o CID**.

**Finalidade.** Nos atestados e declarações, escolha para que serve o documento: **Trabalhistas**, **Escolares** ou **Outra**. Em Outra, complete a frase "para …", por exemplo "fins de concurso público". O texto passa a dizer, por exemplo, "Atesto, para fins escolares, que…". Sem a finalidade, o documento não é emitido, como recomenda o manual do CFO.

**Ciente.** Os atestados e declarações saem com uma linha de **Ciente** abaixo da assinatura do dentista. Quem assina é o paciente ou o responsável; na declaração de acompanhante, é o acompanhante. Desmarque **Incluir linha de Ciente** para imprimir sem ela.

**Local e data.** A cidade vem do endereço da clínica. Se não houver, digite: o sistema lembra naquele computador.

**Receituário.** O documento traz a idade e o sexo do paciente quando estão cadastrados (a farmácia costuma exigir). Use **Inserir modelo** para adicionar uma receita comum à lista de medicamentos e ajuste o que precisar. **Imprimir em 2 vias** já vem marcado quando há antibiótico, porque a farmácia fica com uma via.

**Não dá para editar nem apagar.** O documento emitido faz parte do prontuário. Para corrigir, emita um novo. Por isso um paciente com documentos emitidos também não pode ser excluído.

**Assinatura.** É feita à mão na folha impressa.
