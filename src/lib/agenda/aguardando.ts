import type { Appointment } from '@/types'
import { naSaida } from '@/lib/agenda/fluxo'
import { todayYmd } from '@/lib/messaging/time'

/**
 * Pacientes na sala de espera: consultas de hoje (no fuso da clínica) com status
 * "Aguardando", do profissional selecionado (se houver), em ordem de horário.
 */
export function aguardandoHoje<T extends Pick<Appointment, 'start_time' | 'status' | 'professional_id'>>(
  apts: T[],
  hoje: string,
  tz: string,
  professionalId?: string | null,
): T[] {
  return deHoje(apts, hoje, tz, professionalId, (a) => a.status === 'waiting')
}

/** Consultas de hoje em atendimento (status "Em atendimento"), em ordem de horário. */
export function emAtendimentoHoje<T extends Pick<Appointment, 'start_time' | 'status' | 'professional_id'>>(
  apts: T[],
  hoje: string,
  tz: string,
  professionalId?: string | null,
): T[] {
  return deHoje(apts, hoje, tz, professionalId, (a) => a.status === 'in_progress')
}

/** Consultas de hoje já finalizadas cuja saída (pagamento, retorno) ainda não foi concluída, em ordem de horário. */
export function naSaidaHoje<T extends Pick<Appointment, 'start_time' | 'status' | 'professional_id' | 'finished_at' | 'checked_out_at'>>(
  apts: T[],
  hoje: string,
  tz: string,
  professionalId?: string | null,
): T[] {
  return deHoje(apts, hoje, tz, professionalId, naSaida)
}

function deHoje<T extends Pick<Appointment, 'start_time' | 'status' | 'professional_id'>>(
  apts: T[],
  hoje: string,
  tz: string,
  professionalId: string | null | undefined,
  quando: (a: T) => boolean,
): T[] {
  return apts
    .filter((a) =>
      quando(a) &&
      (!professionalId || a.professional_id === professionalId) &&
      todayYmd(new Date(a.start_time), tz) === hoje)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
}

/**
 * Consultas de hoje (no fuso da clínica) que ainda estão só "Agendadas" e não passaram:
 * quem a recepção ainda precisa confirmar. Em ordem de horário.
 */
export function aConfirmarHoje<T extends Pick<Appointment, 'start_time' | 'status' | 'professional_id'>>(
  apts: T[],
  hoje: string,
  tz: string,
  agora: Date,
  professionalId?: string | null,
): T[] {
  return apts
    .filter((a) => {
      const inicio = new Date(a.start_time)
      return a.status === 'scheduled' &&
        inicio >= agora &&
        (!professionalId || a.professional_id === professionalId) &&
        todayYmd(inicio, tz) === hoje
    })
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
}
