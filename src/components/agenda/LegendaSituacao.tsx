import type { CSSProperties } from 'react'
import { APPOINTMENT_STATUS_LABELS, APPOINTMENT_STATUS_SOFT, type AppointmentStatus } from '@/types'

const ORDEM: AppointmentStatus[] = ['scheduled', 'confirmed', 'waiting', 'in_progress', 'completed', 'no_show', 'cancelled']

/** Amostra igual ao bloco da agenda: mesma cor e o mesmo contorno/hachurado. */
function amostra(s: AppointmentStatus): CSSProperties {
  const base: CSSProperties = { backgroundColor: APPOINTMENT_STATUS_SOFT[s].bg, boxShadow: 'inset 0 0 0 1px rgba(0, 0, 0, 0.18)' }
  if (s === 'scheduled') return { ...base, boxShadow: 'none', outline: '1.5px dashed #8A5A00', outlineOffset: -1.5 }
  if (s === 'in_progress') return { ...base, boxShadow: 'inset 0 0 0 1.5px #1E7A47' }
  if (s === 'cancelled') {
    return {
      ...base,
      backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 2px, rgba(198, 40, 40, 0.35) 2px 4px)',
      boxShadow: 'inset 0 0 0 1.5px #C62828',
    }
  }
  return base
}

/** O que cada cor dos blocos da agenda quer dizer. */
export function LegendaSituacao() {
  return (
    <ul aria-label="Cores das situações" className="flex flex-wrap gap-x-3.5 gap-y-1 px-3 md:px-4 py-2 border-b border-linha text-xs text-tinta-2">
      {ORDEM.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="w-4 h-3 rounded-[3px]" style={amostra(s)} />
          {APPOINTMENT_STATUS_LABELS[s]}
        </li>
      ))}
    </ul>
  )
}
