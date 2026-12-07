# Portal do paciente — design

Data: 2026-12-04 · Branch: `feat/portal-paciente` (worktree `../odontologia-portal`, criada de `origin/main` 35560f5)

## 1. Intenção

Uma página do paciente, aberta por link no WhatsApp, onde ele vê e mexe no que hoje vira ligação ou mensagem para a recepção: próximas consultas (confirmar, remarcar, desmarcar, marcar), plano de tratamento, parcelas, documentos e cuidados pós-procedimento.

**Por quê (palavras do dono):** diferencial para vender e menos trabalho da recepção.

Pesquisa de mercado (2026-12-04): o Simples Dental tem o app "Meu Doutor" (precisa instalar e entrar com código: confirma/cancela consulta, vê faturas); o Codental tem só site de agendamento; não achamos portal da Clinicorp. Lá fora (CareStack, Dentally, Open Dental) é comum agendamento + plano + pagamento. Nenhum nacional encontrado faz tudo por link, sem instalar — é o diferencial.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- O paciente resolve sozinho: confirmar, remarcar, desmarcar e (onde a clínica liberar) marcar consulta.
- Ver tratamento ("Feito" / "Falta fazer"), parcelas com botão de pagar, documentos emitidos e cuidados recebidos.
- Ficar bonito na demonstração de venda (cara de app, marca Dental).

**Não-objetivos (agora)**
- App de loja, notificações push, chat dentro do portal (conversa continua no WhatsApp).
- Paciente editar cadastro, preencher anamnese, pagar com cartão dentro do portal (só o link do Asaas).
- Conta de família (um login vendo vários pacientes). Cada paciente tem o seu link, mesmo que vá para o mesmo celular.

**Anti-objetivos (seria fracasso mesmo funcionando)**
- O paciente ter de instalar algo ou criar senha.
- Alguém ver dados de outro paciente (link encaminhado, chute de endereço, erro de filtro).
- Marcações que quebram a agenda (tipo errado, horário fora do expediente, encaixe em cima de outro) e geram retrabalho para a recepção.

## 3. Abordagens consideradas

1. **Páginas públicas no próprio app, padrão do orçamento (escolhida).** `/p/<código>` no mesmo Next.js, leituras só pelo servidor com o cliente admin, filtradas por paciente+clínica; código por paciente + data de nascimento + cookie assinado de 30 dias; instalável na tela inicial (PWA). Contra: a proteção está no código do servidor, não na RLS — compensado com testes de isolamento.
2. **Login de paciente no Supabase Auth (código por WhatsApp) + RLS por paciente.** Proteção mais forte, mas reescreve a RLS de ~10 tabelas para um novo tipo de usuário, mistura pacientes com equipe nos logins e exige código a cada acesso. Peso demais.
3. **App separado de loja.** Cara de produto e push, mas exige instalar (fraqueza do concorrente) e é outro projeto para manter.

O dono escolheu a 1.

## 4. Decisões do dono

- Acesso por link no WhatsApp; tela inicial **"atalhos com abas"** (mockup `portal-marca-v2.html`, ver §11).
- **Agenda A + C:** confirmar, remarcar e desmarcar sempre liberados (com o portal ligado); **marcar nova** só para os tipos de consulta que a clínica escolher, com liga/desliga por clínica.
- **Planos:** portal em todos os planos, cadastrado como módulo opcional (§6.4.1).
- **Logo do sistema (Dental)** no portal: grande na tela de acesso; pequena no topo ("Portal do paciente · Dental") e no rodapé das demais. A clínica continua em destaque.
- **Orientações = cuidados pós-procedimento** (extração, implante, clareamento…). Envio **B por padrão** (ao concluir o tratamento, aviso "Enviar cuidados de X para Fulano?") com **opção da clínica de ligar o envio automático (A)**; botão "Enviar cuidados" no prontuário.
- Entrega em três partes (§9).

## 5. Restrições

- Next.js desta versão tem mudanças: ler `node_modules/next/dist/docs/` antes de escrever rotas/páginas (AGENTS.md).
- Dados de saúde (LGPD): páginas `noindex`, `Cache-Control: no-store`, nada do paciente em URL além do código opaco, nada em log.
- SQL rodado à mão em cada banco antes do merge (homologação → produção); cada SQL entra nos testes de RLS (`tests/integracao/rls/run.mjs`).
- Cargos (etapas 1–3) já estão na produção: ações da equipe respeitam módulo/nível (`nivel_efetivo`).
- Fluxo de branches: tarefa → PR para `develop` (homolog) → `develop` → `main`.

## 6. Como funciona (parte 1 — portal base)

### 6.1 Link e acesso

- **Tabela `patient_portal_links`**: `id, clinic_id, patient_id, token (UNIQUE, 43 chars base64url — reaproveitar newToken/TOKEN_RE de src/lib/orcamentos/links.ts), session_version INT, failed_attempts, locked_until, blocked_at (trava manual ou por excesso), revoked_at, last_access_at, created_at`. Um link ativo por paciente (índice único parcial, como `budget_links`). RLS ligada sem policies (só service role); a equipe mexe pelas rotas da API.
- **Link fixo por paciente**, criado sob demanda na primeira vez que for necessário (mensagem com {portal} ou botão "Enviar link"). "Gerar novo link" revoga o antigo.
- **Entrada:** `/p/<token>` → se não houver cookie válido, tela de acesso (data de nascimento, mockup). Conferência contra `patients.birthdate` no servidor.
- **Errou:** 5 erros → espera 15 min; 10 erros acumulados sem acerto → `blocked_at` (trava até a recepção destravar no prontuário). Acerto zera o contador. *(Calibragem: decisão minha.)*
- **Sessão:** cookie `HttpOnly; Secure; SameSite=Lax; Path=/p/<token>` com `{link_id, session_version, exp}` assinado por HMAC-SHA256 com nova variável `PORTAL_SECRET`; validade 30 dias. A cada requisição: assinatura, validade, link não revogado/travado, `session_version` igual (gerar novo link ou "desconectar aparelhos" incrementa), portal da clínica ligado, clínica não bloqueada para o paciente (ver 6.8).
- **Paciente sem data de nascimento:** o botão "Enviar link" pede para cadastrar a data antes; mensagens automáticas com {portal} omitem a linha do link para esse paciente. *(Decisão minha — sem 2º fator não abrimos.)*

### 6.2 Telas (mockup aprovado)

Celular primeiro; abas inferiores **Início · Consultas · Tratamento · Pagar · Docs e cuidados**. Topo petróleo com marca Dental pequena + nome da clínica + "Olá, <primeiro nome>". Usar os tokens de cor do sistema (`globals.css`), nada de hex solto.

- **Início:** cartão "Próxima consulta" (data, hora, dentista, tipo) com Confirmar / Remarcar / Desmarcar; cartão rosa da parcela mais próxima a vencer (ou atrasada) com "Pagar"; atalhos para Marcar consulta (se liberado), Meu tratamento (x de y feitos), Pagamentos (n em aberto), Documentos (novos); cartão "Você tem um orçamento para aprovar" se houver `budget_links` ativo do paciente (abre `/orcamento/<token>`).
- **Consultas:** próximas (scheduled/confirmed) e histórico recente (últimos 12 meses, sem evolução clínica).
- **Tratamento:** procedimentos `planned`/`in_progress` em "Falta fazer", `completed` em "Feito" (com data de execução), `cancelled` ocultos. **Sem valores.**
- **Pagar:** parcelas com situação exibida por `statusExibido` (pendente vencida = atrasada), valor, vencimento, nº da parcela (`installment_number/installment_count`); pendentes/atrasadas com `invoice_url` mostram "Pagar (Pix/boleto)" (abre o link do Asaas); sem `invoice_url` mostram "Falar com a clínica" (link `wa.me` para o WhatsApp da clínica). Canceladas/estornadas ocultas.
- **Docs e cuidados:** na parte 1 a aba aparece com estado vazio amigável; conteúdo nas partes 2 e 3.
- **PWA:** manifest com nome "<Clínica> · Dental", ícone Dental, `start_url` = `/p/<token>`, para "Adicionar à tela inicial".

### 6.3 Agenda pelo portal

Reaproveita o motor do agente do WhatsApp (`src/lib/agente/agendamento/`):
- **Horários livres:** `calcularHorarios` (puro) com `createAgendaDeps(admin).carregar`; regras `agent_config.agendamento` (antecedência, dias à frente, intervalo) e horário da clínica `agent_config.hours`; expediente `professionals.working_hours`; profissionais com `whatsapp_booking = true`. O rótulo desse campo passa a ser "Aceita marcação online (WhatsApp e portal)". *(Decisão minha: uma chave só para os dois canais.)*
- **Tipos:** catálogo `agent_config.tipos` (nome, duração, profissionais). `portal_config.tipos_liberados` = ids que o paciente pode **marcar novo**.
- **Gravação:** a função `book_whatsapp_appointment` hoje grava `source='whatsapp'` fixo. Criar parâmetro `p_source` com default `'whatsapp'` (ou função gêmea) e gravar `source='portal'`; mantém trava por profissional, HORARIO_OCUPADO, e na remarcação cancela a antiga com `cancelled_by='patient'`.
- **Marcar novo:** escolhe tipo liberado → dentista (ou "qualquer um") → dia → horário → confirma. Exibir os horários do dia escolhido (não só 5 ofertas como no WhatsApp).
- **Remarcar:** mantém **duração e dentista** da consulta original e o `procedure` original. Trocar de dentista fica com a recepção. *(Decisão minha.)* Como remarcar é "sempre liberado", **ignora `whatsapp_booking`** (o dentista já atende esse paciente) e não consulta o catálogo de tipos. Horários: expediente do dentista (`working_hours`), cortado pelo horário da clínica (`agent_config.hours`) **só se a clínica tiver preenchido**; regras de antecedência/dias à frente/intervalo pelos padrões de `normalizeRegras` quando a clínica não configurou. Se o dentista não tiver expediente cadastrado, "Remarcar" vira "Falar com a clínica". A página de Configurações do portal avisa quais dentistas estão sem expediente. *(Decisão minha, vinda da revisão.)*
- **Origem na remarcação:** a nova linha **herda o `source` da consulta original** (uma consulta marcada pela recepção continua sendo da recepção). A remarcação pelo paciente fica registrada pela antiga (`cancelled_by='patient'`) e em `portal_events` (`remarcou`). A agenda mostra a marca "Portal" só para `source='portal'` (marcação nova pelo paciente). A função de marcação ganha `p_source` (usado só em marcação nova); com `p_replace_id`, copia o `source` da antiga. *(Decisão minha.)*
- **Desmarcar:** `status='cancelled', cancelled_by='patient'` (mesma regra de `desmarcar`: só scheduled/confirmed).
- **Confirmar:** scheduled → confirmed (mesma escrita do `setAppointmentStatus` das respostas do WhatsApp).
- **Prazo mínimo:** remarcar/desmarcar até `portal_config.horas_minimas_alterar` antes (padrão 24 h); dentro do prazo, botão vira "Falar com a clínica". Consultas com status `waiting`/`in_progress` em diante não aparecem como alteráveis.
- **Limite:** no máximo 1 consulta futura com `source='portal'` (scheduled/confirmed) por paciente, para evitar marcações em série. Remarcações não contam, porque herdam a origem. *(Decisão minha.)*
- **Marcar novo** segue todas as regras do agente: só profissionais com `whatsapp_booking`, horário da clínica obrigatório (sem `agent_config.hours` o atalho "Marcar consulta" não aparece e a Configuração avisa).
- **Na agenda da equipe:** consultas com `source='portal'` ganham marca visível ("Portal") no bloco/popover, como já se faz para WhatsApp, para a recepção saber a origem.

### 6.4 Configuração da clínica

- Coluna `clinics.portal_config JSONB` = `{enabled:false, booking_enabled:false, tipos_liberados:[], horas_minimas_alterar:24}` (normalize/validate no estilo de `agente/config.ts`); entra em `COLUNAS_CLINICA_EDITAVEIS` se for editada pela mesma rota de clínica, ou rota própria `/api/portal/config`.
- Página **Configurações → Portal do paciente** (novo cartão no grid): liga/desliga, liga/desliga "marcar consulta nova", escolher tipos liberados, prazo mínimo, link para os profissionais que aceitam marcação online, prévia ("ver como paciente" abrindo o portal de um paciente de exemplo é opcional).

### 6.4.1 Planos (decisão do dono)

O portal entra **em todos os planos**, mas fica cadastrado como **módulo opcional** (`portal_paciente`, rótulo "Portal do paciente") para o Admin poder tirá-lo de um plano no futuro sem programar. O SQL da parte 1 inclui o módulo em `plans.modules` de **todos os planos existentes**, e o formulário de plano novo do Admin já vem com ele marcado. O portal só abre se `modulo_no_plano(clinic, 'portal_paciente')`. Hoje `MODULOS` serve também às permissões de cargo. As ações da equipe no portal seguem **Pacientes** (enviar link, destravar) e **Configurações** (configurar). O construtor decide como o módulo novo aparece, ou não, na tela de cargos, sem criar uma permissão que ninguém usa. `modulos_essenciais()`/`MODULOS_ESSENCIAIS` não mudam.

### 6.5 Prontuário (equipe)

No cabeçalho/menu do paciente: **Enviar link do portal** (mensagem manual pelo WhatsApp da clínica com o link), **Copiar link**, **Destravar acesso** (quando travado), **Gerar novo link** (revoga o anterior e desconecta aparelhos), e linha "Último acesso ao portal: …". Permissão: escrita no módulo Pacientes. Só aparece com o portal ligado.

### 6.6 Mensagens

- Nova variável **{portal}** em `TEMPLATE_VARIABLES` / `buildContext` (`src/lib/messaging/templates.ts`), resolvida para o link do paciente (criado sob demanda); vazia se o portal estiver desligado ou o paciente sem data de nascimento — e a linha que a contém é removida inteira para não sobrar "Veja aqui: ".
- Os textos padrão (`DEFAULT_TEMPLATES`) de lembrete e confirmação ganham a linha "Veja, confirme ou remarque: {portal}". Textos já salvos pelas clínicas **não** são alterados; a tela de Mensagens mostra a variável nova e, ao ligar o portal, sugere incluí-la no lembrete (botão "Incluir link do portal").
- Notificações continuam sendo as do WhatsApp; o portal não tem push.

### 6.7 Registro (auditoria)

Tabela `portal_events` (`clinic_id, patient_id, link_id, kind, appointment_id?, created_at`, kinds: acesso_ok, acesso_erro, travado, confirmou, remarcou, desmarcou, marcou, abriu_pagamento). Sem IP completo (guardar só se a LGPD do projeto já fizer assim no orçamento — `clientIp`). Serve para suporte ("o paciente diz que remarcou") e LGPD. Visível para a equipe como lista simples no prontuário é opcional na parte 1.

### 6.8 Situações da clínica

Clínica suspensa/cancelada (etapa 2): portal mostra só leitura (sem marcar/remarcar/desmarcar/confirmar), coerente com "suspensa continua com leitura". Portal desligado pela clínica: link mostra "Portal indisponível. Fale com a clínica."

## 7. Parte 2 — cuidados pós-procedimento

- **Tabela `care_guides`**: `clinic_id, titulo, palavras_chave TEXT[], corpo TEXT (markdown simples), ativo, created_at, updated_at`. Modelos iniciais criados para cada clínica: **Extração, Implante, Clareamento** (palavras: "extração, exodontia, exo"; "implante"; "clareamento"). **Textos precisam de revisão por dentista antes do lançamento** (como os modelos de receita).
- **Tabela `patient_care_guides`** (enviados): `clinic_id, patient_id, guide_id, treatment_id?, titulo e corpo copiados no envio (o paciente vê o que recebeu, mesmo se a clínica editar depois), sent_at, sent_by, via ('aviso'|'automatico'|'manual')`.
- **Correspondência:** função pura que acha o guia pela palavra-chave no texto do procedimento (sem acento, minúsculas, palavra inteira; reaproveitar `src/lib/busca/texto.ts`). Uma lista de exclusões simples por guia (ex.: "remoção de implante" não casa com Implante) é decisão do construtor.
- **Ao concluir tratamento** (`TabTratamentos.tsx`, ramo "acabou de virar completed" em `aposSalvar` e no `handleSave` do modal): se casar com um guia e o portal estiver ligado → **padrão:** aviso "Enviar cuidados de <título> para <paciente>?" [Enviar] [Não]; **modo automático** (`portal_config.cuidados_automatico = true`): envia direto e mostra aviso "Cuidados enviados" com desfazer não é necessário. Se a baixa de material também abrir, encadear (um depois do outro), nunca dois modais ao mesmo tempo.
- **Envio:** grava `patient_care_guides` e manda WhatsApp com novo tipo de mensagem `care` em `message_settings` (CHECK atualizado), texto padrão "Olá, {paciente}! Seguem os cuidados após seu procedimento: {portal}". Sem portal/sem data de nascimento → aviso explica e oferece só copiar o texto.
- **Prontuário:** botão "Enviar cuidados" (escolhe o guia).
- **Configurações → Portal → Cuidados:** lista de guias (criar/editar/desativar), palavras-chave, chave do envio automático.
- **No portal:** aba "Docs e cuidados" lista os cuidados recebidos (mais recentes primeiro); abrir mostra o texto formatado.

## 8. Parte 3 — documentos

Depende do projeto de documentos clínicos (`feat/documentos-clinicos`, tabela `issued_documents`). Quando estiver na main: a aba lista os documentos emitidos para o paciente (atestado, declaração, receituário) com data e abre a mesma página de impressão em versão pública (rota sob `/p/<token>/doc/<id>`, conferindo que o documento é do paciente da sessão). Desenho fino fica para quando aquele projeto fechar.

## 9. Entrega

1. **Parte 1 — portal base** (§6). SQL próprio (`supabase/AAAA-MM-DD-portal-paciente.sql`): `patient_portal_links`, `portal_events`, `clinics.portal_config`, `p_source` na função de marcação.
2. **Parte 2 — cuidados** (§7). SQL: `care_guides`, `patient_care_guides`, CHECK de `message_settings`, modelos iniciais.
3. **Parte 3 — documentos** (§8), após `feat/documentos-clinicos` na main.

Cada parte: plano próprio → implementação → homologação → produção.

## 10. Testes que precisam existir

- **Isolamento (o mais importante):** com sessão do paciente A, nenhuma rota do portal devolve/altera dado do paciente B nem de outra clínica (consulta, parcela, tratamento, orçamento, cuidado, documento). Inclui trocar ids na requisição.
- Acesso: data certa/errada, espera de 15 min, trava após 10, destravar, novo link invalida cookie antigo, cookie adulterado/vencido, portal desligado.
- Agenda: só tipos liberados, só profissionais com marcação online, prazo mínimo, limite de 1 marcação pendente, corrida de dois pacientes no mesmo horário (HORARIO_OCUPADO), remarcar mantém duração/dentista, `source='portal'`.
- Mensagens: {portal} presente/ausente remove a linha.
- RLS: novas tabelas sem acesso por usuário autenticado comum (só service role) em `test:rls`.
- Parte 2: correspondência de palavras-chave (acentos, "exo 48", exclusões), aviso vs automático.

## 11. Mockups

Em `.superpowers/brainstorm/8833-1796411657/content/` (fora do git): `portal-inicio.html` (opções) e **`portal-marca-v2.html` (aprovado: acesso + início com abas e marca Dental)**; a tela de marcar consulta está em `portal-inicio.html` (tela 4).

## 12. Deixado para o construtor

- Organização de arquivos (sugestão: `src/lib/portal/*` puro + `repo.ts` com o admin; `src/app/p/[token]/...`; `src/app/api/public/portal/[token]/...`).
- Componentes visuais e animações, mantendo o mockup e os tokens de cor.
- Se `portal_config` usa a rota de clínica existente ou rota própria.
- Formato exato do cookie e rotação de `PORTAL_SECRET`.
- Lista de eventos exibida no prontuário (opcional).
