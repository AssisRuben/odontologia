// Pendências deixadas pela evolução salva por voz (baixa de material, retorno). Puro.

import type { PendenciasVoz } from '@/store/vozStore'

function ouNada(p: PendenciasVoz): PendenciasVoz | null {
  return p.baixas.length === 0 && !p.retorno ? null : p
}

/** Retorno marcado para `pacienteId`: tira a pendência de retorno (e a faixa, se nada mais restar). */
export function semRetorno(p: PendenciasVoz | null, pacienteId: string): PendenciasVoz | null {
  if (!p || p.pacienteId !== pacienteId) return p
  return ouNada({ ...p, retorno: null })
}

/** Baixa de material resolvida: tira o tratamento (e a faixa, se nada mais restar). */
export function semBaixa(p: PendenciasVoz | null, treatmentId: string): PendenciasVoz | null {
  if (!p) return p
  return ouNada({ ...p, baixas: p.baixas.filter((id) => id !== treatmentId) })
}
