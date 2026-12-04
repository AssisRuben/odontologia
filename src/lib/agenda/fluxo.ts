// Regras puras do fluxo de atendimento: chegada, atendimento e saída.
import type { Appointment } from '@/types'
import { rotuloSituacao } from '@/lib/agenda/situacao'

export type AcaoFluxo = 'confirmar' | 'chegou' | 'iniciar' | 'finalizar' | 'saida'

/** Finalizada pelo fluxo (tem finished_at) e a saída ainda não foi concluída. Concluída antiga/à mão não conta. */
export function naSaida(apt: Pick<Appointment, 'status' | 'finished_at' | 'checked_out_at'>): boolean {
  return apt.status === 'completed' && !!apt.finished_at && !apt.checked_out_at
}

export function rotuloEtapa(apt: Pick<Appointment, 'status' | 'cancelled_by' | 'finished_at' | 'checked_out_at'>): string {
  return naSaida(apt) ? 'Na saída' : rotuloSituacao(apt.status, apt.cancelled_by)
}

/** A ação principal (botão grande) e as demais (menu) para a etapa atual. */
export function acoesDaConsulta(
  apt: Pick<Appointment, 'status' | 'finished_at' | 'checked_out_at'>,
): { principal: AcaoFluxo | null; outras: AcaoFluxo[] } {
  switch (apt.status) {
    case 'scheduled': return { principal: 'confirmar', outras: ['chegou', 'iniciar'] }
    case 'confirmed': return { principal: 'chegou', outras: ['iniciar'] }
    case 'waiting': return { principal: 'iniciar', outras: [] }
    case 'in_progress': return { principal: 'finalizar', outras: [] }
    case 'completed': return naSaida(apt) ? { principal: 'saida', outras: [] } : { principal: null, outras: [] }
    default: return { principal: null, outras: [] }
  }
}

/** O que gravar ao executar a ação. arrived_at/started_at são carimbados pelo banco (trigger). */
export function patchDaAcao(acao: AcaoFluxo, agora: Date): Partial<Pick<Appointment, 'status' | 'finished_at' | 'checked_out_at'>> {
  switch (acao) {
    case 'confirmar': return { status: 'confirmed' }
    case 'chegou': return { status: 'waiting' }
    case 'iniciar': return { status: 'in_progress' }
    case 'finalizar': return { status: 'completed', finished_at: agora.toISOString() }
    case 'saida': return { checked_out_at: agora.toISOString() }
  }
}

/** O que gravar para desfazer a ação: volta a situação e só limpa o carimbo que a ação criou (era nulo antes). */
export function patchDesfazer(acao: AcaoFluxo, antes: Appointment): Partial<Appointment> {
  if (acao === 'saida') return antes.checked_out_at == null ? { checked_out_at: null } : {}
  const patch: Partial<Appointment> = { status: antes.status }
  if (acao === 'chegou' && antes.arrived_at == null) patch.arrived_at = null
  if (acao === 'iniciar' && antes.started_at == null) patch.started_at = null
  if (acao === 'finalizar' && antes.finished_at == null) patch.finished_at = null
  return patch
}

/** Minutos inteiros (para baixo) desde o instante; null se não houver. */
export function minutosDesde(iso: string | null | undefined, agora: Date): number | null {
  if (!iso) return null
  return Math.max(0, Math.floor((agora.getTime() - new Date(iso).getTime()) / 60000))
}

export function corEspera(min: number | null): 'neutro' | 'atencao' | 'alerta' {
  if (min == null || min <= 15) return 'neutro'
  return min <= 30 ? 'atencao' : 'alerta'
}

/** "há 12 min", "há 1 h 5 min"; "—" quando não há horário. */
export function textoHa(min: number | null): string {
  if (min == null) return '—'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `há ${h} h` : `há ${h} h ${m} min`
}

/** O que gravar ao Finalizar: se já tem finished_at (finalizada antes), não carimba de novo; null = nada a gravar. */
export function patchAoFinalizar(
  apt: Pick<Appointment, 'status' | 'finished_at'>,
  agora: Date,
): Partial<Pick<Appointment, 'status' | 'finished_at'>> | null {
  if (!apt.finished_at) return patchDaAcao('finalizar', agora)
  return apt.status === 'completed' ? null : { status: 'completed' }
}

export type PassoAoFinalizar = 'perguntar_evolucao' | 'abrir_saida' | 'recarregar'

/** Depois de finalizar: pergunta a evolução (se cabe), depois abre a saída para quem vê o Financeiro. Chamar de novo com temEvolucao=true após a pergunta. */
export function proximoPassoAoFinalizar(o: { temEvolucao: boolean; podeProntuario: boolean; podeFinanceiro: boolean }): PassoAoFinalizar {
  if (o.podeProntuario && !o.temEvolucao) return 'perguntar_evolucao'
  return o.podeFinanceiro ? 'abrir_saida' : 'recarregar'
}

/** Link "?finalizar=<id>" (vindo do prontuário): só finaliza consulta em atendimento; na saída, abre a saída; senão nada. */
export function acaoDoParametroFinalizar(
  apt: Pick<Appointment, 'status' | 'finished_at' | 'checked_out_at'>,
): 'finalizar' | 'saida' | null {
  if (acoesDaConsulta(apt).principal === 'finalizar') return 'finalizar'
  return naSaida(apt) ? 'saida' : null
}

/** "2026-12-10" → data local à meia-noite (para abrir a Nova consulta no dia do retorno). */
export function dataDoRetorno(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** "2026-12-10" → "10/12". */
export function diaMesDoRetorno(ymd: string): string {
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`
}
