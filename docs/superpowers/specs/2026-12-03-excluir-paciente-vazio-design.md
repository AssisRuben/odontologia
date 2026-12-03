# Excluir paciente sem histórico — desenho

## Por quê
Dentista e recepção às vezes cadastram a mesma pessoa duas vezes. Hoje não há como remover o cadastro repetido. Na clínica, a duplicidade costuma ser percebida logo, com o cadastro ainda vazio.

## Objetivo
- Permitir excluir um paciente **somente quando ele não tem nada registrado**: nenhuma consulta, evolução, orçamento, pagamento, anamnese, documento, guia, prótese, conversa/mensagem, vínculo de importação etc.
- Só quem tem permissão de **escrever em Pacientes**.

## Fora do escopo
- Unificar cadastros (levar o histórico de um para o outro).
- Inativar/arquivar paciente.

## Não pode acontecer
- Apagar histórico clínico ou financeiro em cascata. O banco apaga em cascata consultas, evoluções, pagamentos etc. quando o paciente some; por isso a checagem não pode depender do que o usuário enxerga (quem não tem acesso ao financeiro não vê os pagamentos e acharia o cadastro vazio).

## Caminhos considerados
1. **Excluir só cadastro vazio** — escolhido. Simples e seguro; cobre o caso real (duplicado percebido logo).
2. Unificar cadastros — resolve também duplicados com histórico, mas é bem mais trabalho e um erro mistura prontuários.
3. Inativar — nada se perde, mas o duplicado continua existindo e aparecendo em relatórios/importações.

## Como funciona
- **No banco:** uma função `excluir_paciente(p_id uuid)` (arquivo novo em `supabase/`), que:
  - confere que o usuário pode escrever em Pacientes na clínica do paciente (mesma regra das permissões de hoje, módulo `pacientes`);
  - procura registros ligados ao paciente em **todas** as tabelas que apontam para `patients` (lista lida do próprio banco, para que tabelas futuras também contem), ignorando o que o usuário consegue ver;
  - se houver qualquer registro, não apaga e devolve o motivo (ex.: "tem 1 consulta"); se não houver, apaga.
  - A checagem e a exclusão acontecem juntas, sem brecha entre elas.
- **Na tela:** no rodapé da janela **Editar paciente**, à esquerda, um link "Excluir paciente" (só com permissão). Ao clicar, pede confirmação ("Excluir Fulano? Isso não pode ser desfeito."). Excluído → volta para a lista de Pacientes. Bloqueado → mensagem explicando o que impede, sugerindo usar o cadastro que já tem o histórico.
- **Ajuda:** seção de Pacientes explica quando dá para excluir e por quê.

## Para o construtor decidir
- Texto exato das mensagens, desde que diga o que impede a exclusão.
- Como contar/descrever os registros encontrados (pode ser pelo nome da tabela traduzido ou genérico "tem histórico registrado").

## Atenção na entrega
- A função precisa ser aplicada no banco (SQL em `supabase/`) antes de o botão funcionar em produção.
