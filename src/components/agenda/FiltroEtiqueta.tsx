'use client'

import { useId } from 'react'
import { List } from 'lucide-react'
import { PALETA_ETIQUETAS, type Etiqueta } from '@/lib/agenda/etiquetas'

/** Filtro de uma etiqueta por vez ("Todas" ou uma); some se a clínica não tem etiquetas. */
export function FiltroEtiqueta({ etiquetas, valor, onChange, onVerLista }: {
  etiquetas: Etiqueta[]
  valor: string | null
  onChange: (tagId: string | null) => void
  onVerLista: (botao: HTMLButtonElement) => void
}) {
  const id = useId()
  if (etiquetas.length === 0) return null
  const escolhida = etiquetas.find((e) => e.id === valor)
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <label htmlFor={id} className="text-[13px] font-medium text-tinta-3">Etiqueta</label>
      <span className="relative inline-flex items-center">
        {escolhida && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 size-2 rounded-full"
            style={{ backgroundColor: PALETA_ETIQUETAS[escolhida.color].hex }}
          />
        )}
        <select
          id={id}
          value={escolhida?.id ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
          className={
            'h-8 max-w-[11rem] rounded-full bg-white pr-3 text-[13px] font-medium text-tinta ring-1 ring-inset ring-linha ' +
            (escolhida ? 'pl-6' : 'pl-3')
          }
        >
          <option value="">Todas</option>
          {etiquetas.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
      </span>
      {escolhida && (
        <button
          type="button"
          onClick={(e) => onVerLista(e.currentTarget)}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-white text-[13px] font-semibold text-petroleo ring-1 ring-inset ring-linha hover:ring-petroleo/40 whitespace-nowrap"
        >
          <List className="w-3.5 h-3.5" aria-hidden="true" />
          Ver lista
        </button>
      )}
    </div>
  )
}
