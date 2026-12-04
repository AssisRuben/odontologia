'use client'

import { CORES_ETIQUETA, PALETA_ETIQUETAS, type CorEtiqueta } from '@/lib/agenda/etiquetas'

/** As 8 cores da paleta como bolinhas escolhíveis. */
export function SeletorCorEtiqueta({
  valor,
  onChange,
}: {
  valor: CorEtiqueta
  onChange: (cor: CorEtiqueta) => void
}) {
  return (
    <div role="group" aria-label="Cor da etiqueta" className="flex flex-wrap gap-2">
      {CORES_ETIQUETA.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={PALETA_ETIQUETAS[c].nome}
          aria-pressed={c === valor}
          onClick={() => onChange(c)}
          className={`w-7 h-7 rounded-full border-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-petroleo ${c === valor ? 'border-tinta' : 'border-white'}`}
          style={{ backgroundColor: PALETA_ETIQUETAS[c].hex }}
        />
      ))}
    </div>
  )
}
