// Pendências deixadas pela evolução salva por voz (baixa de material, retorno): uma por paciente. Puro.

import type { PendenciasVoz } from '@/store/vozStore'

const vazia = (p: PendenciasVoz) => p.baixas.length === 0 && !p.retorno

/**
 * Nova pendência: substitui a do mesmo paciente (e vai para o fim, a mais recente) ou entra no fim.
 * Pendência vazia só tira a do paciente.
 */
export function comPendencias(lista: PendenciasVoz[], p: PendenciasVoz): PendenciasVoz[] {
  const outras = lista.filter((x) => x.pacienteId !== p.pacienteId)
  return vazia(p) ? outras : [...outras, p]
}

/** Dispensa as pendências de um paciente (o "x" da faixa). */
export function semPaciente(lista: PendenciasVoz[], pacienteId: string): PendenciasVoz[] {
  return lista.filter((x) => x.pacienteId !== pacienteId)
}

/** Retorno marcado para `pacienteId`: tira a pendência de retorno dele (e a linha, se nada mais restar). */
export function semRetorno(lista: PendenciasVoz[], pacienteId: string): PendenciasVoz[] {
  return lista.flatMap((x) => {
    if (x.pacienteId !== pacienteId) return [x]
    const novo = { ...x, retorno: null }
    return vazia(novo) ? [] : [novo]
  })
}

/** Baixa de material resolvida: tira o tratamento (e a linha, se nada mais restar). */
export function semBaixa(lista: PendenciasVoz[], treatmentId: string): PendenciasVoz[] {
  return lista.flatMap((x) => {
    if (!x.baixas.includes(treatmentId)) return [x]
    const novo = { ...x, baixas: x.baixas.filter((id) => id !== treatmentId) }
    return vazia(novo) ? [] : [novo]
  })
}

/**
 * Pendência de retorno que vale para a voz: a do paciente na tela, se tiver retorno; senão a mais
 * recente com retorno.
 */
export function pendenciaDeRetorno(lista: PendenciasVoz[], pacienteNaTelaId: string | null): PendenciasVoz | null {
  const comRetorno = lista.filter((x) => x.retorno)
  return comRetorno.find((x) => x.pacienteId === pacienteNaTelaId) ?? comRetorno.at(-1) ?? null
}
