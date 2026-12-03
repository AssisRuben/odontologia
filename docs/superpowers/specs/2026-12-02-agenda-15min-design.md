# Marcar consulta em horários de 15 em 15 minutos — design curto

**Por quê.** A dentista vem do Codental, onde passar o mouse sobre a hora da agenda mostra retângulos de 15 min. Ela quer escolher horários como 08:15 e 08:45 já ao marcar na agenda. Hoje cada quadrado vale 30 min e o clique sempre abre a Nova consulta na hora cheia ou na meia hora; o resto exige abrir o relógio.

**Objetivo.** Começar uma consulta em qualquer quarto de hora com um clique (computador) ou dois toques (celular).

## Abordagens consideradas
1. Retângulo de 15 min ao passar o mouse, só no computador; celular igual a hoje. Não resolve o celular.
2. **Retângulo no computador + atalhos de 15 min na Nova consulta. Escolhida pelo usuário.**
3. Agenda inteira em linhas de 15 min: dobra as linhas, agenda mais comprida ou apertada.

## Decidido
- **Agenda (computador, com mouse):** passando o mouse por um horário livre, aparece um retângulo da largura do dia e da altura de 15 min, com o horário escrito (ex.: "08:15"), que pula de 15 em 15 conforme o mouse. Clicar abre a Nova consulta com esse início.
- O retângulo não aparece sobre uma consulta, fora da grade, nem para quem não pode editar a agenda.
- O clique da agenda passa a respeitar 15 min também no celular (o calendário divide o clique em quartos); no celular não há retângulo, pois não há "passar o mouse".
- **Nova consulta:** abaixo de Data/Início/Fim, uma linha com quatro botões dos quartos da hora do início (ex.: início 08:00 → 08:00, 08:15, 08:30, 08:45). O botão do início atual fica destacado. Tocar num botão muda o início e põe o fim 30 min depois (mesma regra do relógio hoje). Se o relógio mudar a hora, os botões passam a mostrar a nova hora.
- A grade da agenda continua com quadrados de 30 min (visual igual).
- Ajuda da agenda atualizada.

## Decisões minhas
- Branch própria a partir da develop, separada do ajuste de cores (PR separado, como no ajuste do horário da agenda).
- O retângulo usa as cores do sistema (tom petróleo claro, horário em petróleo), discreto para não competir com as consultas.

## Fora do escopo
- Arrastar para escolher início e fim na agenda.
- Mudar a duração padrão de 30 min.
