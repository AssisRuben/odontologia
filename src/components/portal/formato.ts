const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const moeda = (v: number) => BRL.format(v)

/** "2026-12-15" -> "15/12" */
export function diaMes(iso: string | null): string {
  if (!iso) return ''
  const [, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}`
}

/** "2026-12-15" -> "15/12/2026" */
export function dataCompleta(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Instante -> "qui., 10 de dez. · 14:30" no fuso da clínica. */
export function dataHora(iso: string, tz: string): string {
  const d = new Date(iso)
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d)
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(d)
  return `${dia} · ${hora}`
}

export function soDigitos(s: string | null): string {
  return (s ?? '').replace(/\D/g, '')
}
