import type { AgentConfig, DayKey } from '@/lib/agente/config'
import type { RegrasAgendamento, TipoConsulta } from '@/lib/agente/agendamento/config'
import { calcularHorarios, type Candidato, type Ocupado, type ProfissionalAgenda } from '@/lib/agente/agendamento/horarios'
import { todayYmd } from '@/lib/messaging/time'
import { nomeExibicao } from '@/lib/agenda/nome'
import { isUuid } from '@/lib/ia/uuid'
import type { SessaoPortal } from './contexto'
import type { ConsultaPortal, EventoPortal, PortalAgendaDeps } from './repo'

export type { PortalAgendaDeps }

export const ERRO_MUDOU = 'Esta consulta mudou. Atualize a página.'
export const ERRO_PRAZO = 'Faltam menos de {h} horas. Fale com a clínica.'
export const ERRO_OCUPADO = 'Esse horário acabou de ser ocupado. Escolha outro.'
export const ERRO_LIMITE = 'Você já tem uma consulta marcada pelo portal. Para marcar outra, fale com a clínica.'
export const ERRO_TIPO = 'Este tipo de consulta não pode ser marcado pelo portal.'
export const ERRO_BLOQUEADA = 'A clínica está com o sistema bloqueado. Fale com a clínica.'
export const ERRO_PEDIDO = 'Pedido inválido.'
export const ERRO_NAO_MARCOU = 'Não foi possível marcar. Atualize a página.'
export const AVISO_SEM_EXPEDIENTE = 'Para remarcar, fale com a clínica.'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const DIAS: DayKey[] = ['0', '1', '2', '3', '4', '5', '6']

/** Dia inteiro em todos os dias: usado na remarcação quando a clínica não preencheu `agent_config.hours`. */
export const HORAS_LIVRES: AgentConfig['hours'] = Object.fromEntries(DIAS.map((d) => [d, ['00:00', '23:59']]))

type Horas = AgentConfig['hours'] | null
const vazio = (h: Horas): boolean => !h || Object.keys(h).length === 0

export type Resposta = { status: number; body: Record<string, unknown> }
const erro = (status: number, error: string): Resposta => ({ status, body: { error } })
const prazo = (h: number) => erro(409, ERRO_PRAZO.replace('{h}', String(h)))

const ativa = (status: string) => status === 'scheduled' || status === 'confirmed'

export function podeAlterar(c: ConsultaPortal, agora: Date, horasMinimas: number): boolean {
  return ativa(c.status) && new Date(c.start_time).getTime() - agora.getTime() >= horasMinimas * HOUR_MS
}

const doDia = (cs: Candidato[], dia: string, tz: string) => cs.filter((c) => todayYmd(new Date(c.start), tz) === dia)

type ArgsRemarcar = {
  consulta: ConsultaPortal
  profissional: ProfissionalAgenda | undefined
  ocupados: Ocupado[]
  clinicHours: Horas
  regras: RegrasAgendamento
  agora: Date
  tz: string
}

export function horariosRemarcar(args: ArgsRemarcar & { dia: string }): Candidato[] | 'sem_expediente' {
  const r = janelaRemarcar(args)
  return r === 'sem_expediente' ? r : doDia(r, args.dia, args.tz)
}

/** Dentista ausente ou sem expediente cadastrado: o paciente não remarca pelo portal. */
export function semExpediente(profissional: ProfissionalAgenda | undefined): boolean {
  return !profissional || Object.keys(profissional.workingHours).length === 0
}

/** Candidatos da remarcação em toda a janela (`dias_a_frente`). */
function janelaRemarcar(args: ArgsRemarcar): Candidato[] | 'sem_expediente' {
  const { consulta, profissional } = args
  if (!profissional || semExpediente(profissional)) return 'sem_expediente'
  const ini = new Date(consulta.start_time).getTime()
  const fim = new Date(consulta.end_time).getTime()
  // A própria consulta não ocupa o horário (remove só uma ocorrência).
  let tirou = false
  const ocupados = args.ocupados.filter((o) => {
    if (!tirou && o.professional_id === consulta.professional_id && new Date(o.start).getTime() === ini && new Date(o.end).getTime() === fim) {
      tirou = true
      return false
    }
    return true
  })
  return calcularHorarios({
    profissionais: [{ id: profissional.id, nome: profissional.nome, workingHours: profissional.workingHours }],
    ocupados,
    clinicHours: vazio(args.clinicHours) ? HORAS_LIVRES : args.clinicHours!,
    regras: args.regras,
    duracaoMin: Math.round((fim - ini) / 60_000),
    now: args.agora,
    timezone: args.tz,
  })
}

type ArgsMarcar = {
  tipo: TipoConsulta
  profissionais: (ProfissionalAgenda & { whatsappBooking: boolean })[]
  profissionalId: string | null
  ocupados: Ocupado[]
  clinicHours: Horas
  regras: RegrasAgendamento
  agora: Date
  tz: string
}

export function horariosMarcar(args: ArgsMarcar & { dia: string }): Candidato[] | 'sem_horario_clinica' {
  const r = janelaMarcar(args)
  return r === 'sem_horario_clinica' ? r : doDia(r, args.dia, args.tz)
}

/** Candidatos da marcação em toda a janela (`dias_a_frente`). */
function janelaMarcar(args: ArgsMarcar): Candidato[] | 'sem_horario_clinica' {
  if (vazio(args.clinicHours)) return 'sem_horario_clinica'
  const { tipo } = args
  const elegiveis = args.profissionais
    .filter((p) => p.whatsappBooking && (tipo.profissionais === null || tipo.profissionais.includes(p.id)))
    .filter((p) => args.profissionalId === null || p.id === args.profissionalId)
    .map((p) => ({ id: p.id, nome: p.nome, workingHours: p.workingHours }))
  if (elegiveis.length === 0) return []
  return calcularHorarios({
    profissionais: elegiveis,
    ocupados: args.ocupados,
    clinicHours: args.clinicHours!,
    regras: args.regras,
    duracaoMin: tipo.duracao_min,
    now: args.agora,
    timezone: args.tz,
  })
}

/** Datas (aaaa-mm-dd) de hoje até `dias_a_frente`, no fuso da clínica. */
export function diasDisponiveis(regras: RegrasAgendamento, agora: Date, tz: string): string[] {
  const [y, m, d] = todayYmd(agora, tz).split('-').map(Number)
  return Array.from({ length: regras.dias_a_frente + 1 }, (_, i) => new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10))
}

/** Tipo ativo, liberado no portal, com marcação pelo portal ligada. */
function tipoLiberado(sessao: SessaoPortal, tipos: TipoConsulta[], tipoId: string): TipoConsulta | null {
  const cfg = sessao.clinica.portal_config
  if (!cfg.booking_enabled || !cfg.tipos_liberados.includes(tipoId)) return null
  return tipos.find((t) => t.id === tipoId && t.ativo) ?? null
}

// ── leitura de pedidos ──

export type AcaoPortal =
  | { tipo: 'confirmar'; consultaId: string }
  | { tipo: 'desmarcar'; consultaId: string }
  | { tipo: 'remarcar'; consultaId: string; inicio: string }
  | { tipo: 'marcar'; tipoId: string; profissionalId: string; inicio: string }

const instante = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v))
const tipoId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 40
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/

/** Corpo JSON de uma ação → AcaoPortal, ou null se algum campo for inválido. */
export function lerAcao(tipo: string, body: unknown): AcaoPortal | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (tipo === 'confirmar' || tipo === 'desmarcar') return isUuid(b.consultaId) ? { tipo, consultaId: b.consultaId } as AcaoPortal : null
  if (tipo === 'remarcar') return isUuid(b.consultaId) && instante(b.inicio) ? { tipo, consultaId: b.consultaId, inicio: b.inicio } : null
  if (tipo === 'marcar') {
    return tipoId(b.tipoId) && isUuid(b.profissionalId) && instante(b.inicio)
      ? { tipo, tipoId: b.tipoId, profissionalId: b.profissionalId, inicio: b.inicio }
      : null
  }
  return null
}

export type PedidoHorarios =
  | { modo: 'marcar'; tipoId: string; profissionalId: string | null; dia: string | null }
  | { modo: 'remarcar'; consultaId: string; dia: string | null }

/** Parâmetros de GET …/horarios → PedidoHorarios, ou null se inválidos. */
export function lerPedidoHorarios(q: URLSearchParams): PedidoHorarios | null {
  const diaRaw = q.get('dia')
  const dia = diaRaw && DIA_RE.test(diaRaw) ? diaRaw : null
  if (q.get('modo') === 'remarcar') {
    const consultaId = q.get('consulta')
    return isUuid(consultaId) ? { modo: 'remarcar', consultaId, dia } : null
  }
  if (q.get('modo') === 'marcar') {
    const t = q.get('tipo')
    const p = q.get('profissional') ?? 'qualquer'
    if (!tipoId(t) || (p !== 'qualquer' && !isUuid(p))) return null
    return { modo: 'marcar', tipoId: t, profissionalId: p === 'qualquer' ? null : p, dia }
  }
  return null
}

// ── execução ──

async function registrar(deps: PortalAgendaDeps, sessao: SessaoPortal, kind: EventoPortal['kind'], appointmentId: string) {
  try {
    await deps.registrarEvento({ clinic_id: sessao.clinicId, patient_id: sessao.patientId, link_id: sessao.linkId, kind, appointment_id: appointmentId })
  } catch (e) {
    // O registro é só estatística: a ação já foi feita.
    console.error('[portal/agenda] evento não registrado:', (e as Error).message)
  }
}

const fimJanela = (agora: Date, regras: RegrasAgendamento) => new Date(agora.getTime() + (regras.dias_a_frente + 1) * DAY_MS)
const mesmoInstante = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime()

/** Candidatos da remarcação no dia pedido. */
async function candidatosRemarcar(c: ConsultaPortal, sessao: SessaoPortal, agora: Date, deps: PortalAgendaDeps, dia: string) {
  const cfg = await deps.configAgenda(sessao.clinicId)
  const { profissionais, ocupados } = await deps.carregar(sessao.clinicId, agora, fimJanela(agora, cfg.regras))
  return horariosRemarcar({
    consulta: c,
    profissional: profissionais.find((p) => p.id === c.professional_id),
    ocupados,
    clinicHours: cfg.hours,
    regras: cfg.regras,
    agora,
    tz: sessao.clinica.timezone,
    dia,
  })
}

export async function executarAcao(acao: AcaoPortal, sessao: SessaoPortal, agora: Date, deps: PortalAgendaDeps): Promise<Resposta> {
  if (sessao.somenteLeitura) return erro(403, ERRO_BLOQUEADA)
  const { clinicId, patientId } = sessao
  const tz = sessao.clinica.timezone
  const horasMinimas = sessao.clinica.portal_config.horas_minimas_alterar

  if (acao.tipo === 'marcar') {
    const cfg = await deps.configAgenda(clinicId)
    const tipo = tipoLiberado(sessao, cfg.tipos, acao.tipoId)
    if (!tipo) return erro(422, ERRO_TIPO)
    if ((await deps.contarFuturasPortal(clinicId, patientId, agora)) >= 1) return erro(409, ERRO_LIMITE)
    const { profissionais, ocupados } = await deps.carregar(clinicId, agora, fimJanela(agora, cfg.regras))
    const candidatos = horariosMarcar({
      tipo, profissionais, profissionalId: acao.profissionalId, ocupados, clinicHours: cfg.hours, regras: cfg.regras,
      agora, tz, dia: todayYmd(new Date(acao.inicio), tz),
    })
    if (candidatos === 'sem_horario_clinica') return erro(422, ERRO_TIPO)
    // O horário vem do servidor: o do navegador só escolhe entre os candidatos recalculados.
    const escolhido = candidatos.find((c) => c.professional_id === acao.profissionalId && mesmoInstante(c.start, acao.inicio))
    if (!escolhido) return erro(409, ERRO_OCUPADO)
    const r = await deps.gravar({
      clinicId, patientId, professionalId: escolhido.professional_id, start: escolhido.start, end: escolhido.end,
      procedure: tipo.nome, replaceId: null, source: 'portal',
    })
    if (!r.ok) {
      // LIMITE_PORTAL: outra marcação do mesmo paciente gravou antes (o banco confere de forma atômica).
      if (r.erro === 'LIMITE_PORTAL') return erro(409, ERRO_LIMITE)
      return erro(409, r.erro === 'HORARIO_OCUPADO' ? ERRO_OCUPADO : ERRO_NAO_MARCOU)
    }
    await registrar(deps, sessao, 'marcou', r.id)
    return { status: 200, body: { ok: true, id: r.id } }
  }

  const c = await deps.consulta(clinicId, patientId, acao.consultaId)
  if (!c || !ativa(c.status) || new Date(c.start_time) <= agora) return erro(409, ERRO_MUDOU)

  if (acao.tipo === 'confirmar') {
    if (c.status !== 'scheduled') return erro(409, ERRO_MUDOU)
    if (!(await deps.confirmar(clinicId, patientId, c.id))) return erro(409, ERRO_MUDOU)
    await registrar(deps, sessao, 'confirmou', c.id)
    return { status: 200, body: { ok: true } }
  }

  if (!podeAlterar(c, agora, horasMinimas)) return prazo(horasMinimas)

  if (acao.tipo === 'desmarcar') {
    if (!(await deps.desmarcar(clinicId, patientId, c.id))) return erro(409, ERRO_MUDOU)
    await registrar(deps, sessao, 'desmarcou', c.id)
    return { status: 200, body: { ok: true } }
  }

  const candidatos = await candidatosRemarcar(c, sessao, agora, deps, todayYmd(new Date(acao.inicio), tz))
  if (candidatos === 'sem_expediente') return erro(409, AVISO_SEM_EXPEDIENTE)
  const escolhido = candidatos.find((x) => mesmoInstante(x.start, acao.inicio))
  if (!escolhido) return erro(409, ERRO_OCUPADO)
  const r = await deps.gravar({
    clinicId, patientId, professionalId: c.professional_id, start: escolhido.start, end: escolhido.end,
    procedure: c.procedure, replaceId: c.id,
  })
  if (!r.ok) return erro(409, r.erro === 'HORARIO_OCUPADO' ? ERRO_OCUPADO : ERRO_MUDOU)
  await registrar(deps, sessao, 'remarcou', r.id)
  return { status: 200, body: { ok: true, id: r.id } }
}

const paraHorario = (c: Candidato) => ({
  profissionalId: c.professional_id, profissional: nomeExibicao(c.professional_name), inicio: c.start, fim: c.end,
})

/** Dias e horários livres para a tela de marcar/remarcar (sempre calculados aqui, no servidor). */
export async function consultarHorarios(pedido: PedidoHorarios, sessao: SessaoPortal, agora: Date, deps: PortalAgendaDeps): Promise<Resposta> {
  if (sessao.somenteLeitura) return erro(403, ERRO_BLOQUEADA)
  const tz = sessao.clinica.timezone

  if (pedido.modo === 'remarcar') {
    const c = await deps.consulta(sessao.clinicId, sessao.patientId, pedido.consultaId)
    if (!c || !ativa(c.status) || new Date(c.start_time) <= agora) return erro(409, ERRO_MUDOU)
    const horasMinimas = sessao.clinica.portal_config.horas_minimas_alterar
    if (!podeAlterar(c, agora, horasMinimas)) return prazo(horasMinimas)
    const cfg = await deps.configAgenda(sessao.clinicId)
    const { profissionais, ocupados } = await deps.carregar(sessao.clinicId, agora, fimJanela(agora, cfg.regras))
    const todos = janelaRemarcar({
      consulta: c, profissional: profissionais.find((p) => p.id === c.professional_id), ocupados,
      clinicHours: cfg.hours, regras: cfg.regras, agora, tz,
    })
    // Sem expediente não há dia a escolher: a tela troca os dias por "Falar com a clínica".
    if (todos === 'sem_expediente') {
      return { status: 200, body: { dias: [], dia: null, horarios: [], aviso: AVISO_SEM_EXPEDIENTE, semExpediente: true } }
    }
    const r = escolherDia(pedido.dia, diasDisponiveis(cfg.regras, agora, tz), todos, tz)
    return { status: 200, body: { dias: r.dias, dia: r.dia, horarios: r.horarios.map(paraHorario) } }
  }

  const cfg = await deps.configAgenda(sessao.clinicId)
  const tipo = tipoLiberado(sessao, cfg.tipos, pedido.tipoId)
  if (!tipo) return erro(422, ERRO_TIPO)
  const { profissionais, ocupados } = await deps.carregar(sessao.clinicId, agora, fimJanela(agora, cfg.regras))
  const todos = janelaMarcar({
    tipo, profissionais, profissionalId: pedido.profissionalId, ocupados, clinicHours: cfg.hours, regras: cfg.regras, agora, tz,
  })
  if (todos === 'sem_horario_clinica') return erro(422, ERRO_TIPO)
  const r = escolherDia(pedido.dia, diasDisponiveis(cfg.regras, agora, tz), todos, tz)
  return { status: 200, body: { dias: r.dias, dia: r.dia, horarios: r.horarios.map(paraHorario) } }
}

/** Dia pedido (se estiver na janela) ou, sem pedido, o primeiro dia com horário livre. */
function escolherDia(pedido: string | null, dias: string[], todos: Candidato[], tz: string) {
  // Os candidatos já vêm calculados para a janela inteira: só agrupa por dia no fuso da clínica.
  const porDia = new Map<string, Candidato[]>()
  for (const c of todos) {
    const ymd = todayYmd(new Date(c.start), tz)
    const lista = porDia.get(ymd)
    if (lista) lista.push(c)
    else porDia.set(ymd, [c])
  }
  const dia = pedido && dias.includes(pedido) ? pedido : (dias.find((d) => porDia.has(d)) ?? dias[0])
  return { dias, dia, horarios: porDia.get(dia) ?? [] }
}

/** Tipos que o paciente pode marcar e os dentistas de cada um (para a tela de marcar). */
export function opcoesMarcar(
  sessao: SessaoPortal,
  tipos: TipoConsulta[],
  profissionais: (ProfissionalAgenda & { whatsappBooking: boolean })[],
): { id: string; nome: string; duracao: number; profissionais: { id: string; nome: string }[] }[] {
  return tipos.flatMap((t) => {
    if (!tipoLiberado(sessao, tipos, t.id)) return []
    const ps = profissionais
      .filter((p) => p.whatsappBooking && (t.profissionais === null || t.profissionais.includes(p.id)))
      .map((p) => ({ id: p.id, nome: nomeExibicao(p.nome) }))
    return ps.length ? [{ id: t.id, nome: t.nome, duracao: t.duracao_min, profissionais: ps }] : []
  })
}
