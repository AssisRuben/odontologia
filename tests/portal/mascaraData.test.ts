import { describe, it, expect } from 'vitest'
import { mascaraData, dataCompleta } from '@/components/portal/mascaraData'

/** Simula a digitação caractere a caractere, aplicando a máscara a cada tecla. */
function digitar(texto: string): string {
  let v = ''
  for (const ch of texto) v = mascaraData(v + ch)
  return v
}

describe('mascaraData', () => {
  it.each([
    ['5/3/1990', '05/03/1990'],
    ['05/03/1990', '05/03/1990'],
    ['05031990', '05/03/1990'],
    ['5/03/1990', '05/03/1990'],
    ['05/3/1990', '05/03/1990'],
  ])('colado "%s" → "%s"', (entrada, saida) => {
    expect(mascaraData(entrada)).toBe(saida)
    expect(dataCompleta(mascaraData(entrada))).toBe(true)
  })

  it.each([
    ['5/3/1990', '05/03/1990'],
    ['05031990', '05/03/1990'],
    ['5/03/1990', '05/03/1990'],
    ['05/03/1990', '05/03/1990'],
  ])('digitado "%s" → "%s"', (entrada, saida) => {
    expect(digitar(entrada)).toBe(saida)
  })

  it('formata só dígitos enquanto digita', () => {
    expect(mascaraData('0')).toBe('0')
    expect(mascaraData('05')).toBe('05')
    expect(mascaraData('050')).toBe('05/0')
    expect(mascaraData('05031')).toBe('05/03/1')
  })

  it('apagar (strings mais curtas) não trava nem reinsere a barra', () => {
    expect(mascaraData('05/03/199')).toBe('05/03/199')
    expect(mascaraData('05/03/')).toBe('05/03/')
    expect(mascaraData('05/03')).toBe('05/03')
    expect(mascaraData('05/0')).toBe('05/0')
    expect(mascaraData('05/')).toBe('05/')
    expect(mascaraData('05')).toBe('05')
    expect(mascaraData('0')).toBe('0')
    expect(mascaraData('')).toBe('')
  })

  it('ignora barra repetida, barra inicial, letras e dígitos além do ano', () => {
    expect(mascaraData('05//03')).toBe('05/03')
    expect(mascaraData('/5')).toBe('5')
    expect(mascaraData('05a03b1990')).toBe('05/03/1990')
    expect(mascaraData('05/03/19901')).toBe('05/03/1990')
    expect(mascaraData('05/03/1990/')).toBe('05/03/1990')
  })

  it('dataCompleta só aceita dd/mm/aaaa inteiro', () => {
    expect(dataCompleta('05/03/1990')).toBe(true)
    expect(dataCompleta('05/03/199')).toBe(false)
    expect(dataCompleta('5/3/1990')).toBe(false)
  })
})
