import { describe, it, expect } from 'vitest'
import { waMe } from '@/lib/portal/whatsapp'

describe('waMe', () => {
  it('celular com máscara ganha o 55', () => {
    expect(waMe('(11) 99999-0000')).toBe('https://wa.me/5511999990000')
  })
  it('fixo (10 dígitos) continua válido e ganha o 55', () => {
    expect(waMe('(11) 3333-4444')).toBe('https://wa.me/551133334444')
  })
  it('já com 55 (12 ou 13 dígitos) fica como está', () => {
    expect(waMe('+55 11 99999-0000')).toBe('https://wa.me/5511999990000')
    expect(waMe('55 11 3333-4444')).toBe('https://wa.me/551133334444')
  })
  it('DDD 55 com 11 dígitos não é confundido com o código do país', () => {
    expect(waMe('(55) 99999-0000')).toBe('https://wa.me/5555999990000')
  })
  it('zero de operadora/tronco à esquerda é ignorado', () => {
    expect(waMe('0 11 99999-0000')).toBe('https://wa.me/5511999990000')
  })
  it('vazio, nulo ou tamanho estranho → null', () => {
    expect(waMe(null)).toBeNull()
    expect(waMe(undefined)).toBeNull()
    expect(waMe('')).toBeNull()
    expect(waMe('12345')).toBeNull()
    expect(waMe('441234567890')).toBeNull()
    expect(waMe('12345678901234')).toBeNull()
  })
})
