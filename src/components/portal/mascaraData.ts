/**
 * Máscara dd/mm/aaaa da tela de acesso. Só dígitos formatam sozinhos
 * ("05031990" → "05/03/1990"); uma barra digitada fecha o dia ou o mês e
 * completa com zero quando ele tem um dígito ("5/3/1990" → "05/03/1990").
 * Barra sobrando (ou outro caractere) é ignorada.
 */
export function mascaraData(v: string): string {
  const partes: string[] = []
  let atual = ''
  for (const ch of v) {
    if (ch >= '0' && ch <= '9') {
      if (partes.length < 2 && atual.length === 2) {
        partes.push(atual)
        atual = ch
      } else if (partes.length < 2 || atual.length < 4) {
        atual += ch
      }
    } else if (ch === '/' && partes.length < 2 && atual.length > 0) {
      partes.push(atual.padStart(2, '0'))
      atual = ''
    }
  }
  return partes.length ? `${partes.join('/')}/${atual}` : atual
}

/** A data está inteira (dd/mm/aaaa) e pode ser enviada. */
export function dataCompleta(v: string): boolean {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(v)
}
