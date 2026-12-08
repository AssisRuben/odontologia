# Finalidade e linha de "Ciente" nos atestados e declarações — design curto

Complementa `2026-12-04-documentos-clinicos-design.md` (já em produção).

## Por quê
O Manual do Prontuário do CFO (Anexo 6, obs. 8) prefere a finalidade concreta ("para fins escolares", "para fins trabalhistas") ao genérico "para os devidos fins". Os modelos do anexo também trazem uma linha de "Ciente/De acordo" para quem recebe o documento assinar.

## Escopo
- Vale para os 4 tipos de atestado e declaração: `atestado_afastamento`, `atestado_periodo`, `declaracao_comparecimento` e `declaracao_acompanhante`. O receituário fica de fora.
- Não é objetivo criar uma coluna nova, um SQL novo ou relatórios por finalidade.

## Abordagens consideradas
1. **Finalidade no texto e "Ciente" no `header` jsonb (escolhida).** A finalidade entra na frase do corpo, que já é gravada em `body`. O rótulo da linha de "Ciente" é gravado em `header.ciente`, então a reimpressão sai igual à original. Não precisa de SQL, porque o `header` já é um objeto jsonb livre.
2. **Colunas `purpose` e `acknowledgment` em `issued_documents`.** Permitiria filtrar por finalidade, mas exige rodar SQL em dois bancos, e ninguém pediu esse filtro.
3. **Linha de "Ciente" escrita no próprio corpo.** Não pede nenhum campo novo, mas a linha fica dentro do texto justificado e não sai alinhada como uma linha de assinatura.

## Comportamento
- **Finalidade:** o modal ganha o campo obrigatório "Finalidade", que abre sem nenhuma opção marcada (decisão do dono).
  - **Opções:** Trabalhistas, Escolares e Outra.
  - **Outra:** mostra um campo de texto que completa a frase "para …", por exemplo "fins de concurso público".
  - **Sem escolha:** a validação bloqueia a emissão com "Escolha a finalidade.". Se escolher Outra e deixar o texto vazio, a mensagem é "Descreva a finalidade.".
  - **Sem opção genérica (decisão minha):** não existe opção "para os devidos fins". Quem quiser essa frase pode editar o texto antes de imprimir.
- **Texto:** "Atesto, para fins trabalhistas, que …" e "Declaro, para fins escolares, que …". A finalidade substitui "para os devidos fins" nos 4 textos.
- **Linha de "Ciente":** a caixa "Incluir linha de Ciente" vem marcada por padrão. A linha sai abaixo da assinatura do dentista, alinhada à esquerda: `Ciente: ____________`, com um rótulo embaixo.
  - **Rótulo:** "Paciente ou responsável", que cobre menores. Na declaração de acompanhante, o rótulo é "Acompanhante".
- **Gravação:** o `header` passa a guardar `ciente: string | null`, com o rótulo ou null. Os documentos antigos não têm esse campo e são reimpressos sem a linha.

## O que fica com quem implementar
- O layout exato do campo no modal e o espaçamento na folha, mantendo a página A4 única.
- O tipo `Cabecalho` ganha `ciente?: string | null`. `DadosDocumento` ganha `finalidade: string`, o complemento já pronto, por exemplo "fins escolares", nos 4 tipos.
- Atualizar os testes de `textos.ts` e a ajuda (`src/content/ajuda/pacientes.md`).
