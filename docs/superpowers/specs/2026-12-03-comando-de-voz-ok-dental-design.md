# Comando de voz "Ok Dental" — design

Data: 2026-12-03 · Status: aguardando aprovação (revisado após leitura de builder)

## Intenção e porquê

O dentista, **de luvas, durante o atendimento**, não pode tocar em mouse, teclado ou tela sem quebrar a assepsia. Hoje a voz já existe no sistema (ditado na anamnese e na evolução), mas para começar a falar é preciso **clicar** no botão do microfone e navegar até o paciente. A ideia é operar essas telas **sem as mãos**: dizer "Ok Dental", dar um comando ("vamos preencher a anamnese da Maria Silva") e o sistema abrir o paciente, ouvir as respostas e salvar quando mandado.

Ambiente confirmado: **computador com Chrome** no consultório, dentista **próximo** do computador.

## Objetivos

- Ativar por palavra de ativação ("Ok Dental"), sem tocar em nada.
- Comandos da primeira versão: **abrir paciente**, **preencher anamnese**, **registrar evolução**, **agendar retorno**, **salvar**, **cancelar**, **parar de ouvir**; e, dentro da anamnese, **trocar o modelo** ("usar modelo infantil").
- Fluxo inteiro executável por voz, inclusive confirmar paciente e escolher entre homônimos.
- Clínica decide se o recurso existe (liga/desliga), e cada computador decide se escuta.

## Não-objetivos (primeira versão)

- Navegar pelo resto do sistema por voz (agenda em geral, financeiro, orçamentos, odontograma). Da agenda, só **agendar retorno** entra.
- Remarcar ou desmarcar consultas por voz; marcar consultas que não sejam retorno.
- Baixa de material por voz.
- Resposta falada do sistema (voz sintetizada). O retorno é bip + texto grande na tela.
- Funcionar em Safari, Firefox, tablet ou celular. Nesses, o recurso simplesmente não aparece.
- Detector de palavra de ativação local (Picovoice/openWakeWord). Fica como evolução futura se a privacidade virar exigência.

## Anti-objetivos (seria fracasso mesmo funcionando)

- **Salvar algo sem o "salvar" falado** (ou clicado). Nunca.
- Abrir/gravar no **paciente errado** sem o dentista ter visto e confirmado quem é.
- Ficar escutando **sem que isso esteja visível** na tela.
- Gerar custo de IA contínuo enquanto ninguém fala com o sistema (a IA só pode ser chamada depois do "Ok Dental").
- Guardar áudio ou texto falado no banco (o `ai_usage` continua sem texto/dado de paciente).

## Restrições

- Next.js 16 do projeto (ler `node_modules/next/dist/docs/` antes de escrever rotas/páginas).
- Escuta via **Web Speech API do Chrome** (`webkitSpeechRecognition`, `pt-BR`), já usada em `src/components/ia/fala.ts` / `BarraVoz.tsx`. Na maior parte dos casos o Chrome envia o áudio para o serviço de voz do Google: **o consultório inteiro passa por lá enquanto a escuta estiver ligada**. Isso foi aceito pelo dono, com aviso explícito à clínica ao ligar.
- O Chrome encerra a escuta contínua de tempos em tempos e em erros (`no-speech`, `network`, `aborted`): é preciso reiniciar sozinho, com proteção contra laço (já existe lógica parecida em `BarraVoz`, `deveReiniciar`).
- Escuta só funciona com a aba aberta; se a aba for para segundo plano ou o computador bloquear, pode parar. O indicador deve refletir o estado real.
- Requer **IA conectada** (chave OpenAI da clínica em `ai_connections`) para interpretar comandos e organizar respostas. Sem IA conectada o recurso não pode ser ligado.
- Permissões: comandos que abrem paciente exigem acesso de leitura ao prontuário; preencher anamnese/evolução exigem `{ modulo: 'prontuario', nivel: 'write' }`, como as rotas atuais (`withClinic`); agendar retorno exige escrita na agenda (mesma exigência da criação de consulta hoje).

## Abordagens consideradas

- **A) Reconhecimento de fala do Chrome ligado o tempo todo** — **escolhida pelo dono.** Grátis, rápida de construir, reaproveita o ditado existente. Contra: áudio contínuo passa pelo Google (LGPD), escuta cai sozinha e precisa religar.
- **B) Detector local de "Ok Dental" (Picovoice ou openWakeWord) + transcrição só do comando.** Melhor privacidade (nada sai do computador antes do "Ok Dental"). Contra: Picovoice é pago para uso comercial; openWakeWord exige treinar o modelo da frase. Fica como evolução futura; o design deve isolar o "detector" atrás de uma interface para permitir trocar A por B sem mexer no resto.
- **C) OpenAI Realtime (áudio contínuo para a OpenAI)** — descartada: caro por hora de consultório, cobrado na chave da clínica, e mesmo problema de privacidade de A.

## Decisões do dono

1. Abordagem **A**, com **liga/desliga na configuração**.
2. **Dois níveis**: a clínica liga em *Configurações → IA* (só quem administra; **vem desligado**; ao ligar, aviso de que o Chrome escuta o consultório e o áudio passa pelo serviço de voz do Google). Com a clínica ligada, **cada computador** ativa o "Ok Dental" por conta própria.
3. **Indicador sempre visível** enquanto escuta, com botão de pausar.
4. **Nada é salvo sem "salvar"**.
5. Paciente encontrado aparece **em letras grandes** e só abre após **"confirma"**; homônimos aparecem como **lista numerada** e o dentista diz o número.
6. Comandos v1: abrir paciente, preencher anamnese, registrar evolução, salvar, cancelar, parar de ouvir.
7. Anamnese usa o **modelo padrão da clínica**; o dentista pode trocar falando ("usar modelo infantil").
8. **Pendências depois de salvar evolução por voz** (baixa de material, agendar retorno sugerido): no fluxo por voz essas janelas **não abrem**; fica um aviso na tela ("2 pendências: baixa de material, agendar retorno") para resolver por clique depois. A pendência de retorno também pode ser resolvida por voz ("Ok Dental, agendar retorno"), já com a data sugerida pela IA.
9. **Dentista da evolução por voz**: se o usuário logado é dentista, registra ele; senão, o sistema pergunta na tela "Qual dentista? Diga o número". A evolução se liga à **consulta de hoje** desse paciente, se existir (como no fluxo da agenda); senão, fica avulsa (como no prontuário).
10. **Agendar retorno por voz entra na primeira versão** ("Ok Dental, agendar retorno da Ana Clara para daqui a 6 meses"). Fluxo abaixo.
11. Fala → texto pelo Chrome (sem custo); IA da clínica só para **entender o comando** e **encaixar as respostas** (o que já acontece hoje).

## Fluxo

```
[escutando, ocioso] --"Ok Dental"--> bip + "Ouvindo comando…"
   --frase--> IA interpreta → ação
      abrir/anamnese/evolução + nome → busca paciente
         1 resultado  → "Maria Silva, 34 anos. Diga 'confirma'"
         N resultados → lista numerada → "dois" → confirma
         0 resultados → "Não encontrei 'Maria Silva'" → volta a ouvir comando
      confirma → abre a tela (ficha do paciente / aba Anamneses / ModalEvolucao)
   [modo ditado na tela aberta]: tudo que é falado vira texto do ditado
      "Ok Dental, salvar"   → organiza (se ainda não) e grava
      "Ok Dental, cancelar" → descarta e fecha
      "Ok Dental, usar modelo X" → troca o modelo da anamnese
   "Ok Dental, parar de ouvir" → escuta desligada até reativar

"Ok Dental, agendar retorno da Ana Clara para daqui a 6 meses [de manhã]"
   → confirma paciente (como acima; sem nome = paciente aberto na tela)
   → até 3 horários livres numerados perto da data, com o dentista padrão
      "Retorno de Ana Clara com Dr. Paulo, perto de 03/06/2027:
       1. ter 01/06, 9h   2. qua 02/06, 14h30   3. qui 03/06, 10h  — Diga o número"
   → "dois" → "Marcar qua 02/06 às 14h30? Diga 'confirma'" → marcado
   → horário ocupado nesse meio-tempo → avisa e oferece de novo
```

### Agendar retorno

- Entende prazo relativo ("daqui a 6 meses", "em 15 dias"), data ("primeira semana de junho") e período ("de manhã", "à tarde").
- **Dentista**: por padrão o mesmo do atendimento (o da evolução/consulta de hoje, ou o usuário logado se for dentista); o dentista pode dizer outro nome ("com a Dra. Carla"). Sem como deduzir, pergunta pela lista numerada.
- **Horários**: reaproveitar o cálculo do atendente de WhatsApp (`src/lib/agente/agendamento/horarios.ts` `calcularHorarios`, ofertas numeradas de `ofertas.ts`, gravação com checagem de ocupado de `executar.ts`), respeitando horário de trabalho do dentista e consultas existentes. Se não houver horário perto da data, oferece os mais próximos (como o agente faz, `TEXTO_RELAXOU`).
- **Marca uma consulta de retorno** na agenda, no mesmo formato que a janela "agendar retorno" pós-evolução cria hoje (`ModalNovaConsulta` a partir do `retorno` sugerido): mesmo tipo/motivo, duração padrão da clínica.
- Marcar exige "confirma" no horário escolhido; nada é marcado só pelo número.

- Enquanto ocioso, o texto reconhecido é descartado no próprio navegador; **só o trecho após "Ok Dental" vai para a IA**.
- Detecção de "Ok Dental" tolerante a variações de transcrição ("ok dental", "okay dental", "oi dental"?) — lista de variantes ajustável, testada com áudio real.
- O comando termina na pausa (resultado final do reconhecedor) ou por tempo limite.
- Em modo ditado, comandos de controle (salvar/cancelar/trocar modelo/parar) **também exigem o "Ok Dental"** antes, para não confundir com respostas do paciente ("não, não salvei o remédio").

## Peças (sugestão de arquitetura)

- **Detector/escuta** (cliente): módulo que envolve o `SpeechRecognition` contínuo com reinício automático, expõe eventos `ativado(frase)` e `texto(final)`. Interface isolada para trocar por detector local (B) no futuro.
- **Assistente de voz global** (cliente): componente montado no layout do dashboard, só quando clínica ligada + computador ativado + Chrome compatível + IA conectada. Mostra o indicador fixo, o painel grande de status/confirmação e dirige a navegação.
- **Rota de interpretação** `POST /api/ia/comando` (servidor): recebe a frase, devolve a ação estruturada (zod + `organize`, mesmo padrão de `anamnese/preencher`): `{ acao: 'abrir_paciente'|'preencher_anamnese'|'registrar_evolucao'|'agendar_retorno'|'salvar'|'cancelar'|'parar'|'trocar_modelo'|'confirmar'|'escolher'|'desconhecido', paciente?: string, numero?: number, modelo?: string }`. Registra uso em `ai_usage` com novo `kind = 'comando'` (migração ajusta o CHECK). Comandos triviais ("salvar", "cancelar", "confirma", números) podem ser reconhecidos localmente sem chamar a IA — decisão do builder, desde que não mude o comportamento.
- **Busca de paciente**: reaproveitar a busca de pacientes existente (por nome, tolerante a acento/maiúsculas); mostrar idade para distinguir homônimos.
- **Integração com as telas**: `TabAnamneses` e `ModalEvolucao` hoje recebem texto via `BarraVoz.onTexto`. O assistente precisa alimentar esse mesmo caminho (texto do ditado) e acionar "organizar/salvar" e "cancelar" por fora — por exemplo, um pequeno barramento/estado global (zustand já está no projeto) que a tela aberta assina.
- **Configuração**: flag da clínica (ex.: coluna `voice_commands_enabled` em `ai_connections` ou tabela de configurações da clínica — escolha do builder), editável em `configuracoes/ia` só por quem administra; flag do computador em `localStorage`.

## Escolhas minhas (não discutidas explicitamente com o dono)

- O **modelo padrão** de anamnese não existe hoje no banco (`anamnesis_templates` não tem marcação). Proposta: adicionar marcação de padrão na tela de modelos; sem marcação, usar o primeiro modelo por nome.
- Na evolução, as **sugestões de ações** (marcar itens de orçamento/tratamentos como feitos) ficam como a tela já sugere por padrão; o "salvar" falado grava o que está marcado na tela. O dentista vê antes de falar "salvar".
- "Salvar" falado com ditado ainda não organizado pela IA: o primeiro "salvar" **organiza e mostra** o resultado preenchido; só um segundo "Ok Dental, salvar" grava. Assim nada é gravado sem o dentista ver o que a IA preencheu. (Builder pode ajustar o texto da tela, não essa regra.)
- **Confirmação e escolha de homônimo**: enquanto o painel de confirmação/lista está na tela, "confirma", "cancela" e números são aceitos **sem** "Ok Dental", mas só por uma janela curta (~15 s); passado o tempo, o painel some e nada acontece. Dizer o número **apenas seleciona** e mostra esse paciente em letras grandes; abrir continua exigindo "confirma".
- **Trabalho em andamento**: comando para outro paciente com ditado/respostas não salvos → painel "Há uma anamnese/evolução não salva de Maria Silva. Diga 'confirma' para descartar"; sem confirmação, nada muda. "Registrar evolução" / "preencher anamnese" **sem nome** usam o paciente aberto na tela; se não houver, o sistema pergunta o nome.
- **Ditado vale para a janela aberta, não importa como foi aberta**: se a anamnese/evolução foi aberta por clique com a escuta ligada, a voz alimenta ela também. Enquanto o assistente estiver escutando, os botões manuais Ditar/Gravar da `BarraVoz` ficam desabilitados com a dica "Ok Dental ativo" (o Chrome só permite um reconhecimento por vez); ao pausar o assistente, voltam.
- **Qualquer mudança depois da última organização** (mais ditado, troca de modelo) faz o próximo "salvar" **organizar de novo e mostrar**, exigindo outro "salvar". Um único "salvar" só grava quando a tela já mostra exatamente o que será gravado. Trocar o modelo mantém o ditado e limpa as respostas (como hoje).
- **Flag do computador por usuário e clínica**: chave do `localStorage` inclui `userId` + `clinicId`, e é apagada no logout. Trocar de usuário no mesmo Chrome desliga a escuta.
- Bip curto ao ativar e outro ao concluir; sem voz sintetizada.
- A rota de comando ganha a ação `agendar_retorno` com `{ paciente?, prazo_dias?, data_alvo?, periodo?: 'manha'|'tarde', dentista? }`; a conversão de "daqui a 6 meses" para data é feita no servidor a partir da data de hoje no fuso da clínica.
- Recurso some (sem mensagem de erro) em navegadores sem `SpeechRecognition`; na configuração do computador, aviso "disponível apenas no Chrome".

## O que fica com o builder

- Estrutura exata de arquivos/componentes, nomes, e onde guardar a flag da clínica.
- Lista de variantes de "Ok Dental" e tempos (limite do comando, quanto tempo o painel de confirmação espera).
- Texto exato do aviso de LGPD ao ligar (curto, claro, em português simples).
- Testes: unidades para o parser/estado do assistente (máquina de estados do fluxo acima) e para a rota de comando com cliente de IA falso, no padrão de `tests/ia/`.
