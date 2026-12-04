import type { Appointment } from '@/types'

/**
 * Consultas da agenda + `version`, usada como `key` do calendário.
 * Só muda a versão (e recria o calendário) quando muda o período/clínica carregado;
 * recarregar o mesmo período (ex.: mudar a situação no card) mantém a rolagem.
 */
export interface EstadoAgenda {
  appointments: Appointment[]
  version: number
  chave: string
}

export const ESTADO_AGENDA_INICIAL: EstadoAgenda = { appointments: [], version: 0, chave: '' }

export function aplicarCarga(prev: EstadoAgenda, lista: Appointment[], chave: string): EstadoAgenda {
  return { appointments: lista, chave, version: prev.chave === chave ? prev.version : prev.version + 1 }
}
