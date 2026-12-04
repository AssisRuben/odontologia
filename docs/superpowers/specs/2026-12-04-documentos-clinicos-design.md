# Atestados, declarações e receituário (design)

Data: 2026-12-04. Branch sugerida: `feat/documentos-clinicos` (a partir da `main`).

## Intenção

Hoje o sistema não gera nenhum documento clínico. A aba **Documentos** do paciente só recebe arquivos enviados (radiografia, foto, PDF). O Codental, de onde vêm as clínicas que estamos importando, e outros sistemas (Clínica nas Nuvens etc.) geram receita, atestado e comprovante de comparecimento direto do prontuário.

**Por que (palavras do dono):** foi notado que falta em relação ao Codental e a outros sistemas. O receituário entra junto com os atestados.

**Como as clínicas fazem hoje (palavras do dono):** imprimem e assinam à mão. Não usam receita digital assinada.

## Objetivos

1. O dentista emite, a partir da ficha do paciente:
   - **Atestado de afastamento**: dispensa por N dias a partir de uma data. CID opcional.
   - **Atestado de período**: esteve em atendimento das HH:MM às HH:MM e precisa de repouso no restante do turno/dia.
   - **Declaração de comparecimento**: esteve na clínica na data X, das HH:MM às HH:MM. Sem diagnóstico e sem afastamento.
   - **Declaração de acompanhante**: fulano acompanhou o paciente (menor ou dependente) na data X, das HH:MM às HH:MM.
   - **Receituário simples**: uma ou mais prescrições, com uso (interno/externo), medicamento, quantidade e posologia.
2. Os dados já vêm preenchidos do sistema: paciente (nome, CPF), dentista (nome, CRO), clínica (nome, endereço, telefone) e, quando houver consulta no dia, os horários de início e fim.
3. O texto final pode ser editado antes de imprimir.
4. A impressão sai numa página A4 limpa: cabeçalho da clínica, título, corpo, local e data, e linha de assinatura com nome e CRO.
5. Cada documento emitido fica registrado no histórico do paciente e pode ser reimpresso igual.
6. O receituário traz **modelos de prescrições comuns na odontologia** para inserir com um clique.

## Fora do escopo (desta etapa)

- **Integração com a Memed** (prescrição digital). É a fase 2 e depende de parceria comercial com a Memed (credenciais, contrato, homologação). Esta etapa não pode impedir isso: o receituário via Memed vai entrar como uma segunda opção dentro do mesmo receituário.
- Assinatura digital ICP-Brasil e geração de PDF pelo servidor.
- Envio por WhatsApp ou e-mail.
- Modelos personalizados criados pela clínica. Os modelos ficam no código nesta etapa. A clínica edita o texto em cada emissão, mas ainda não salva os próprios modelos.
- Receita de controle especial (Portaria 344: notificação azul/amarela, receita de controle especial em 2 vias com campos de comprador/fornecedor). Só receita simples.
- Laudos, pedidos de exame, termos de consentimento e contratos.
- Emissão pelo comando de voz "Ok Dental" ou pela IA do WhatsApp.

## O que não pode acontecer (antiobjetivos)

- **Modelo de receita com dose errada.** Os modelos de prescrição são conteúdo clínico. Precisam ser revisados e aprovados por um cirurgião-dentista antes de ir para produção (ver "Modelos de receita").
- CID sair no atestado sem o dentista marcar que o paciente autorizou. É dado de saúde e de privacidade do paciente.
- O documento reimpresso sair diferente do que foi entregue ao paciente. O registro guarda o texto final, não refaz a partir dos dados atuais.
- Uma clínica ver documento de outra (RLS por `clinic_id`, como nas demais tabelas).
- O documento sair sem nome ou CRO do dentista sem aviso nenhum.

## Abordagens consideradas

- **A) Página de impressão em HTML + registro no banco: ESCOLHIDA pelo dono.** Uma página A4 formatada é impressa com `window.print()`, no mesmo padrão do extrato de comissão ([ModalExtratoComissao.tsx](../../../src/components/financeiro/ModalExtratoComissao.tsx)) e da lista de compras do estoque. Pelo diálogo de impressão o usuário também pode "Salvar como PDF". Cada emissão grava o texto final numa tabela nova.
  - A favor: quebra de linha e acentos sem esforço, visual no padrão do sistema, mais rápido de construir.
  - Contra: não gera arquivo pronto para enviar. Se isso for necessário um dia, o PDF pode ser gerado a partir do mesmo registro.
- **B) PDF gerado no servidor com `pdf-lib`**, como o comprovante de orçamento ([comprovante.ts](../../../src/lib/orcamentos/comprovante.ts)), salvo na aba Documentos. Descartada agora: no `pdf-lib` o layout de texto longo é manual (o projeto já precisou de [texto.ts](../../../src/lib/pdf/texto.ts) só para isso), e o documento é impresso e assinado à mão de qualquer forma.
- **C) Modelos em Word/arquivo editável.** Descartada: não preenche dados do sistema e não há nada parecido no projeto.

## Como funciona

### Onde fica

Na ficha do paciente, aba **Documentos**:
- Um botão **"Emitir documento"** abre um menu com os 5 tipos.
- Acima dos arquivos enviados aparece uma seção **"Documentos emitidos"**: lista com tipo, data, dentista e um botão **Reimprimir**.

```
Documentos
┌──────────────────────────────────────────────────────────┐
│ Documentos emitidos                  [+ Emitir documento ▾]│
│  Atestado de afastamento · 04/12/2026 · Dra. Ana   [🖨]   │
│  Receituário · 04/12/2026 · Dra. Ana               [🖨]   │
├──────────────────────────────────────────────────────────┤
│ Arquivos  (radiografias, fotos… — como hoje)              │
└──────────────────────────────────────────────────────────┘
```

### Emitir (modal)

1. Escolhe o tipo.
2. Formulário curto com os campos daquele tipo:
   - **Todos:** dentista (padrão: o profissional ligado ao usuário logado, senão o da consulta do dia, senão o primeiro da lista), data do documento (padrão: hoje).
   - **Afastamento:** nº de dias, data de início (padrão: hoje), CID (opcional) e a caixa "Paciente autorizou incluir o CID". O CID só entra no texto com a caixa marcada.
   - **Período / comparecimento:** data e horário de início e fim. Se o paciente tem consulta nessa data, vem preenchido com o `start_time`/`end_time` dela. Senão fica em branco e é obrigatório.
   - **Acompanhante:** nome e CPF (opcional) do acompanhante, mais data e horários como acima.
   - **Receituário:** lista de itens (uso interno/externo, medicamento, quantidade, posologia), com o botão "Inserir modelo" que abre os modelos de prescrição. A opção "Imprimir em 2 vias" vem marcada por padrão quando algum item é antibiótico (a farmácia retém uma via, conforme a RDC 20/2011 da Anvisa).
3. Abaixo, uma **prévia editável** do texto, montada a partir do modelo. Mexer nos campos atualiza a prévia até o usuário editar a prévia à mão. A partir daí o texto fica como ele deixou, e um botão "Refazer a partir do modelo" volta ao automático.
4. **"Emitir e imprimir"** grava o registro e abre a impressão.

Se o dentista escolhido não tem CRO cadastrado, aparece um aviso no modal ("Sem CRO: o documento sai só com o nome") com um link para o cadastro do profissional. O aviso não bloqueia a emissão.

### Página impressa (A4)

```
          CLÍNICA SORRISO
   Rua X, 123 — Centro · (11) 9999-9999
──────────────────────────────────────────
              ATESTADO

Atesto, para os devidos fins, que
MARIA DA SILVA, CPF 123.456.789-00,
esteve sob meus cuidados profissionais
nesta data e necessita de 2 (dois) dias
de afastamento de suas atividades, a
partir de 04/12/2026.

              São Paulo, 4 de dezembro de 2026

           ____________________________
              Dra. Ana Souza
              CRO-SP 12345
```

No receituário, os itens são numerados e agrupados em "Uso interno" e "Uso externo". Com 2 vias, a página se repete, com "1ª via" e "2ª via" no rodapé.

### Os textos dos modelos

Base: o Manual do Prontuário do CFO (2026), Anexo 6 "Atestados e Declarações", e a Resolução CFO 87/2009 (o atestado odontológico goza de presunção de veracidade). Os textos ficam num módulo puro em `src/lib/documentos/` (sem React), com marcadores (`{paciente}`, `{cpf}`, `{dias}`, `{dias_extenso}`, `{data_inicio}`, `{hora_inicio}`, `{hora_fim}`, `{cid}`, `{acompanhante}`…) e testes unitários de montagem. O construtor deve conferir a redação com o Anexo 6 do manual do CFO e, se houver modelo oficial, seguir esse.

### Modelos de receita

Lista inicial a ser **aprovada por um cirurgião-dentista antes do lançamento** (o construtor monta a lista e deixa essa revisão como tarefa explícita do plano). Proposta: analgésico (dipirona; paracetamol), anti-inflamatório (ibuprofeno; nimesulida), antibiótico (amoxicilina; amoxicilina + clavulanato; clindamicina ou azitromicina para alérgicos à penicilina), bochecho de clorexidina 0,12% e anestésico tópico/pomada para afta. Cada modelo preenche uso, medicamento, quantidade e posologia, e tudo pode ser editado depois de inserido.

### Dados

Tabela nova `issued_documents` (o banco usa nomes em inglês: `documents`, `evolutions`, `appointment_tags`):

| coluna | tipo | nota |
|---|---|---|
| id | uuid pk | |
| clinic_id | uuid → clinics | RLS |
| patient_id | uuid → patients | `ON DELETE CASCADE` (igual a `documents`). A exclusão de paciente (`excluir_paciente`, PR #33) já recusa quem tem histórico: `issued_documents` entra nessa lista (rótulo "documentos emitidos" em `src/lib/pacientes/exclusao.ts`), então documento emitido impede excluir o paciente |
| professional_id | uuid → professionals, null | `ON DELETE SET NULL` |
| appointment_id | uuid → appointments, null | consulta usada para os horários |
| kind | text check | `atestado_afastamento`, `atestado_periodo`, `declaracao_comparecimento`, `declaracao_acompanhante`, `receituario` |
| title | text | título impresso |
| body | text | texto final, exatamente como foi impresso |
| header | jsonb | o que saiu no cabeçalho e na assinatura (nome/endereço/telefone da clínica, nome e CRO do dentista, local e data) |
| copies | smallint default 1 | 2 para receituário em 2 vias |
| created_by | uuid → auth.users | |
| created_at | timestamptz | |

- A reimpressão usa `body` e `header` do registro e não relê os cadastros.
- **Não há editar nem excluir** pela tela. Documento entregue ao paciente faz parte do prontuário. Para corrigir, emite-se um novo.
- O receituário guarda o texto final em `body`. A lista de itens estruturada não é guardada nesta etapa.
- Migração em `supabase/2026-12-XX-documentos-clinicos.sql`, refletida em `supabase/schema.sql`, com testes de RLS em `tests/supabase/` e `tests/integracao/rls/` no mesmo padrão das etiquetas.

### Quem pode

Regra por tipo (decisão do dono):

| tipo | emitir | ver na lista e reimprimir |
|---|---|---|
| atestados (afastamento, período) e receituário | escrita em `prontuario` | leitura em `prontuario` |
| declarações (comparecimento, acompanhante) | escrita em `pacientes` | leitura em `pacientes` |

- Assim a recepção (cargo pronto "Recepcionista": `pacientes: write`, `prontuario: none`) emite e reimprime as declarações, mas não vê nem emite atestados e receitas.
- A regra vale nas políticas RLS da tabela (por `kind`) e na tela: o menu "Emitir documento" e a lista mostram só os tipos permitidos.
- A aba Documentos continua ligada ao módulo `pacientes`, como hoje.

**Em nome de qual dentista (decisão do dono, opção "a"):**
- Um usuário **ligado a um profissional** (`clinic_users.professional_id` do vínculo do usuário) que não é o dono da clínica só emite em nome desse profissional. No modal, o campo dentista vem travado nele.
- O **dono da clínica** e os usuários **sem profissional ligado** (por exemplo, a recepção) escolhem qualquer dentista da clínica. A recepção prepara o documento e o dentista assina.
- A regra também é conferida no banco (no `WITH CHECK` do insert ou numa função), não só na tela.

### Ajuda

Atualizar o manual em `src/content/ajuda/pacientes.md` com uma seção "Emitir atestados, declarações e receitas".

### CRO impresso

`professionals.cro` é texto livre, sem UF. Imprime-se o que está cadastrado. Se o texto não começar com "CRO", põe-se "CRO " na frente. Não haverá campo novo de UF nesta etapa (decisão do construtor do design).

### Lançamento sem a revisão dos modelos de receita

Os modelos de prescrição são uma tarefa separada no plano. Se a revisão de um cirurgião-dentista não tiver terminado, o receituário vai ao ar sem o botão "Inserir modelo" (itens digitados à mão), e os modelos entram depois. Não há flag nova: a lista de modelos simplesmente fica vazia (decisão do construtor do design).

## O que fica para o construtor

- Nomes de componentes e arquivos, e a divisão entre modal e página de impressão (rota própria ou o padrão `@media print` dentro do modal).
- O texto final de cada modelo, seguindo o Anexo 6 do CFO.
- De onde vem a cidade do "local e data": `clinics.address` é texto livre. Extrair a cidade se der; senão, um campo "Cidade" no modal, lembrado por clínica no navegador.
- Formato do número por extenso ("2 (dois) dias").
