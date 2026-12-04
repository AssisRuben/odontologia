// Consulta de hoje do paciente, para a evolução por voz abrir como pela agenda. Puro.

import { format, parseISO } from 'date-fns'

const FORA = new Set(['cancelled', 'no_show'])

/** Consulta do paciente na data civil local `hojeYmd`, fora canceladas/faltas; com várias, a mais próxima de agora. */
export function consultaDeHoje<T extends { patient_id: string; start_time: string; status: string }>(
  consultas: T[],
  pacienteId: string,
  hojeYmd: string,
): T | null {
  const agora = Date.now()
  let melhor: T | null = null
  let dist = Infinity
  for (const c of consultas) {
    if (c.patient_id !== pacienteId || FORA.has(c.status)) continue
    const inicio = parseISO(c.start_time)
    if (isNaN(inicio.getTime()) || format(inicio, 'yyyy-MM-dd') !== hojeYmd) continue
    const d = Math.abs(inicio.getTime() - agora)
    if (d < dist) {
      melhor = c
      dist = d
    }
  }
  return melhor
}

/** Dentista escolhido por voz (o logado ou a resposta a "Qual dentista?") prevalece sobre o da consulta, que segue vinculada. */
export function comDentista<T extends { professional_id: string }>(consulta: T | null, prof: string | null): T | null {
  return consulta && prof ? { ...consulta, professional_id: prof } : consulta
}
