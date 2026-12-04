import type { AgentConfig, DayKey } from '@/lib/agente/config'
import type { WorkingHours } from '@/lib/agente/agendamento/config'
import { calcularHorarios, type Candidato, type Ocupado, type ProfissionalAgenda } from '@/lib/agente/agendamento/horarios'
import { escolherOfertas } from '@/lib/agente/agendamento/preferencia'
import { zonedDateTime } from '@/lib/messaging/time'

export const HORARIO_PADRAO: WorkingHours = {
  '1': [['08:00', '18:00']],
  '2': [['08:00', '18:00']],
  '3': [['08:00', '18:00']],
  '4': [['08:00', '18:00']],
  '5': [['08:00', '18:00']],
}

export const DURACAO_RETORNO_MIN = 30
/** O retorno oferece 3 horários (o limite geral do agente é maior). */
export const MAX_HORARIOS_RETORNO = 3

/** Profissional sem horário próprio usa o da clínica; clínica sem horário usa seg–sex 8–18. */
export function agendaDoProfissional(p: ProfissionalAgenda, clinicHours: AgentConfig['hours']): ProfissionalAgenda {
  if (Object.keys(p.workingHours).length > 0) return p
  const doDia: WorkingHours = {}
  for (const [dia, faixa] of Object.entries(clinicHours)) {
    if (faixa) doDia[dia as DayKey] = [[faixa[0], faixa[1]]]
  }
  return { ...p, workingHours: Object.keys(doDia).length > 0 ? doDia : HORARIO_PADRAO }
}

export type ArgsRetorno = {
  profissional: ProfissionalAgenda
  ocupados: Ocupado[]
  clinicHours: AgentConfig['hours']
  intervaloMin: number
  dataAlvo: string
  periodo: 'manha' | 'tarde' | null
  now: Date
  timezone: string
}

/** Primeiro instante da janela de busca: início do dia (dataAlvo − 3 dias) no fuso. */
export function inicioJanela(dataAlvo: string, timezone: string): Date {
  const [y, m, d] = dataAlvo.split('-').map(Number)
  const ymd = new Date(Date.UTC(y, m - 1, d - 3)).toISOString().slice(0, 10)
  return zonedDateTime(ymd, '00:00', timezone)
}

export function buscarRetorno(args: ArgsRetorno): { escolhidos: Candidato[]; relaxou: boolean } {
  const { profissional, ocupados, clinicHours, intervaloMin, dataAlvo, periodo, now, timezone } = args
  const desde = new Date(Math.max(now.getTime(), inicioJanela(dataAlvo, timezone).getTime()))
  const agenda = agendaDoProfissional(profissional, clinicHours)
  // Se a clínica não tem horário, o padrão vale também como horário da clínica.
  const horasClinica: AgentConfig['hours'] =
    Object.keys(clinicHours).length > 0
      ? clinicHours
      : { '1': ['08:00', '18:00'], '2': ['08:00', '18:00'], '3': ['08:00', '18:00'], '4': ['08:00', '18:00'], '5': ['08:00', '18:00'] }

  const candidatos = calcularHorarios({
    profissionais: [agenda],
    ocupados,
    clinicHours: horasClinica,
    regras: { antecedencia_h: 0, dias_a_frente: 17, intervalo_min: intervaloMin as 15 | 30 | 60 },
    duracaoMin: DURACAO_RETORNO_MIN,
    now: desde,
    timezone,
  })
  const alvo = zonedDateTime(dataAlvo, '12:00', timezone).getTime()
  const porProximidade = [...candidatos].sort(
    (a, b) => Math.abs(new Date(a.start).getTime() - alvo) - Math.abs(new Date(b.start).getTime() - alvo),
  )
  const { escolhidos, relaxou } = escolherOfertas(
    porProximidade,
    { periodo, dias_semana: null, a_partir_de: null, profissional: null },
    timezone,
  )
  return { escolhidos: escolhidos.slice(0, MAX_HORARIOS_RETORNO).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)), relaxou }
}


export function horariosRetorno(args: ArgsRetorno): Candidato[] {
  return buscarRetorno(args).escolhidos
}
