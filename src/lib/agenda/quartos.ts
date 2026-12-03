function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

/**
 * Quarto de hora sob a posição `y` numa linha de 30 min da grade da agenda
 * (`inicio` como no atributo data-time, ex.: '08:30:00'). `y` e `top` na mesma referência.
 * Devolve a hora ('HH:MM') e o topo/altura do quarto (metade da linha).
 */
export function quartoNaLinha(
  y: number,
  linha: { top: number; height: number; inicio: string },
): { hora: string; top: number; height: number } {
  const metade = linha.height / 2
  const parte = y - linha.top >= metade ? 1 : 0
  const [h, m] = linha.inicio.split(':').map(Number)
  return { hora: hhmm(h * 60 + m + parte * 15), top: linha.top + parte * metade, height: metade }
}

/** Os quatro quartos da hora de `hora` ('HH:MM'): '08:20' → 08:00, 08:15, 08:30, 08:45. */
export function quartosDaHora(hora: string): string[] {
  const h = Number(hora.split(':')[0])
  return [0, 15, 30, 45].map((m) => hhmm(h * 60 + m))
}
