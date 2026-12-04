import { PALETA_ETIQUETAS, marcasDoBloco, rotuloEtiquetas, type Etiqueta } from '@/lib/agenda/etiquetas'

/** Até 3 marquinhas no canto superior direito do bloco da agenda, depois "+N". */
export function MarcasBloco({ etiquetas }: { etiquetas: Etiqueta[] }) {
  if (!etiquetas.length) return null
  const { visiveis, resto } = marcasDoBloco(etiquetas)
  return (
    <span className="ev-marcas" role="img" aria-label={rotuloEtiquetas(etiquetas)}>
      {visiveis.map((e) => (
        <span key={e.id} className="ev-marca" style={{ backgroundColor: PALETA_ETIQUETAS[e.color].hex }} />
      ))}
      {resto > 0 && <span className="ev-marcas-mais">+{resto}</span>}
    </span>
  )
}

/** Etiquetas por extenso (bolinha da cor e nome), para o card da consulta. */
export function ChipsEtiquetas({ etiquetas }: { etiquetas: Etiqueta[] }) {
  if (!etiquetas.length) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Etiquetas">
      {etiquetas.map((e) => (
        <li
          key={e.id}
          className="inline-flex items-center gap-1.5 rounded-full border border-linha bg-white px-2 py-0.5 text-xs text-tinta-2"
        >
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: PALETA_ETIQUETAS[e.color].hex }}
          />
          {e.name}
        </li>
      ))}
    </ul>
  )
}
