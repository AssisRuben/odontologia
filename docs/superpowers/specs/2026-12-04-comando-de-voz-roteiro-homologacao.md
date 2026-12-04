# Roteiro de homologação: comando de voz "Ok Dental"

Para quem vai testar: siga na ordem e marque cada item. Se algo não bater, pare e anote o que apareceu na tela. Use só pacientes de teste. Use o **Chrome no computador**; em outro navegador o recurso não aparece, e isso é o esperado.

O arquivo de SQL é `supabase/2026-12-03-comando-de-voz.sql`. "Colar no SQL Editor e clicar em Run" quer dizer: no Supabase, abrir SQL Editor > New query, colar o arquivo inteiro e clicar em Run.

## 0. Antes de começar

- [ ] (Desenvolvedor) Na branch, rodar `npm test` no PowerShell, a partir de `C:\Workspace\odontologia` (com "C" maiúsculo). Precisa terminar sem falhas.
- [ ] Confirmar que existe um backup recente do banco da homologação.
- [ ] A clínica de teste precisa ter: a IA conectada (chave da OpenAI em Configurações › IA), um Dono, um Dentista e uma Recepção. Também precisa de dois pacientes com o mesmo primeiro nome (ex.: "Maria Teste Um" e "Maria Teste Dois") e de um paciente com consulta marcada para hoje.

## 1. Rodar o SQL

- [ ] Colar `supabase/2026-12-03-comando-de-voz.sql` no SQL Editor e clicar em Run. Deve terminar sem erro.
- [ ] Rodar o mesmo arquivo uma segunda vez. Deve terminar sem erro.
- [ ] Conferir: `select voice_commands from ai_connections;` deve mostrar `false` em todas as linhas (o recurso vem desligado).

## 2. Ligar e desligar

- [ ] Entrar como Dono e abrir Configurações › IA. Aparece a seção "Comando de voz — Ok Dental", desligada.
- [ ] Ligar. Aparece o aviso sobre o Chrome escutar o consultório; clicar em "Ativar".
- [ ] No menu do usuário (canto superior), ligar "Ok Dental neste computador". O Chrome pede permissão do microfone. No canto inferior esquerdo aparece "Ok Dental · ouvindo", com um ponto piscando.
- [ ] Entrar como Dentista no mesmo Chrome: o Ok Dental **não** deve estar ligado (a ativação vale por usuário). Ligar no menu.
- [ ] Sair do sistema e entrar de novo: o Ok Dental deve estar desligado neste computador.
- [ ] Abrir no Firefox: nada do Ok Dental aparece e não há erro.

## 3. Comandos básicos

- [ ] Dizer só "Ok Dental": toca um bip e o indicador mostra "diga o comando…". Se ninguém falar em 8 s, volta para "ouvindo".
- [ ] "Ok Dental, abrir paciente <nome de teste>": o painel central mostra o nome e a idade em letras grandes → dizer "confirma" → a ficha abre.
- [ ] Repetir com "Maria": aparece a lista numerada → dizer "dois" → aparece só a Maria escolhida → "confirma".
- [ ] Com um painel aberto, ficar 15 s calado: o painel some e nada acontece.
- [ ] Com o painel de confirmação aberto, dizer só **"sim"**: nada deve acontecer. Sem "Ok Dental" antes, só "confirma" vale.
- [ ] "Ok Dental, parar de ouvir" → "pausado — clique para retomar". Clicar → volta a "ouvindo".
- [ ] **Silêncio longo:** deixar o Ok Dental ligado por 3 minutos sem falar nada. Deve continuar "ouvindo" e depois atender a um "Ok Dental, abrir paciente…".

## 4. Anamnese por voz

- [ ] "Ok Dental, preencher anamnese da <paciente>" → "confirma" → abre a aba Anamneses com o modelo padrão da clínica.
- [ ] Ditar respostas (ex.: "tem alergia a dipirona, toma losartana"). O texto vai aparecendo no campo de ditado.
- [ ] "Ok Dental, salvar": a IA preenche e aparece "Confira o que a IA preencheu e diga 'Ok Dental, salvar'". **Nada foi salvo ainda.**
- [ ] "Ok Dental, salvar" de novo: salva, e a anamnese aparece na lista.
- [ ] Repetir com "Ok Dental, usar modelo <outro modelo>" no meio. O ditado continua; as respostas são limpas.
- [ ] Com a anamnese aberta e com texto, dizer de novo "preencher anamnese" da mesma paciente: o texto **não** se perde.
- [ ] Com a anamnese aberta e com texto, pedir "abrir paciente" de **outra** pessoa: pede "confirma" para descartar. Sem "confirma", nada muda.
- [ ] Configurações › Modelos de anamnese: "Tornar padrão" num modelo → ele passa a ser usado no comando por voz.

## 5. Evolução por voz e pendências

- [ ] Como Dentista: "Ok Dental, registrar evolução da <paciente com consulta hoje>" → "confirma". Abre a evolução com o dentista logado, ligada à consulta de hoje.
- [ ] Ditar, depois "Ok Dental, salvar" duas vezes (a primeira organiza, a segunda salva). **Não** devem abrir as janelas de baixa de material nem de nova consulta.
- [ ] Aparece a faixa "Pendências de <paciente>: …" com baixa de material e/ou o retorno sugerido.
- [ ] Clicar em "Dar baixa": as baixas abrem uma a uma; cada baixa resolvida some da faixa.
- [ ] Clicar em "Agendar retorno": abre a ficha em Consultas com a Nova consulta preenchida. Ao salvar, a pendência some.
- [ ] Fazer evolução por voz de **dois** pacientes diferentes: as duas pendências continuam na faixa, uma linha por paciente.
- [ ] Como Recepção (sem ser dentista): "registrar evolução da <paciente>" → pergunta "Qual dentista? Diga o número".
- [ ] Com a evolução aberta, clicar em pausar no indicador: o indicador fica **por cima** da janela e a evolução **não** fecha.

## 6. Agendar retorno por voz

- [ ] "Ok Dental, agendar retorno da <paciente> para daqui a 6 meses de manhã" → aparecem até 3 horários de manhã perto da data → "dois" → aparece "Marcar …? Diga 'confirma'" → "confirma". A consulta aparece na agenda com a observação "Retorno: …".
- [ ] Com uma pendência de retorno na faixa: "Ok Dental, agendar retorno" sem dizer o nome usa a paciente e a data da pendência. Ao marcar, a pendência some.
- [ ] Ocupar pelo clique o horário oferecido antes de dizer "confirma": aparece "Esse horário acabou de ser ocupado" e novos horários são oferecidos.

## 7. Falhas e outros cuidados

- [ ] Com a rede desligada (DevTools › Network › Offline), dizer um comando: em até 20 s aparece "Não foi possível agora. Tente de novo." e o indicador volta a "ouvindo".
- [ ] Deixar a rede desligada por 1 minuto com o Ok Dental ligado: o indicador deve sair de "ouvindo" e mostrar que a escuta parou, em vez de ficar "ouvindo" para sempre. Religar a rede e clicar no indicador: volta a "ouvindo".
- [ ] Com o Ok Dental ouvindo, desligar a rede, trocar de aba e voltar: o Ok Dental continua ligado.
- [ ] Desligar o recurso em Configurações › IA, voltar para a aba onde o Ok Dental estava ouvindo e clicar nela: o indicador some.
- [ ] Depois de recarregar a página, sem clicar em nada, dizer "Ok Dental": confirmar que o bip toca. Se não tocar, anotar: o painel visual continua funcionando.
- [ ] Imprimir uma página (Ctrl+P): o indicador e o painel não aparecem.
- [ ] Em Configurações › IA, o uso do mês mostra "Comandos de voz".
