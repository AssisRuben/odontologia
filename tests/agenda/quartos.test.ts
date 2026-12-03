import { describe, it, expect } from 'vitest'
import { quartoNaLinha, quartosDaHora, recortarFaixa } from '@/lib/agenda/quartos'

describe('quartoNaLinha', () => {
  const linha8 = { top: 0, height: 48, inicio: '08:00:00' }

  it('metade de cima da linha das 8h é 08:00', () => {
    expect(quartoNaLinha(10, linha8)).toEqual({ hora: '08:00', top: 0, height: 24 })
  })

  it('metade de baixo da linha das 8h é 08:15', () => {
    expect(quartoNaLinha(30, linha8)).toEqual({ hora: '08:15', top: 24, height: 24 })
  })

  it('metade de baixo da linha das 8h30 é 08:45', () => {
    expect(quartoNaLinha(80, { top: 48, height: 48, inicio: '08:30:00' })).toEqual({ hora: '08:45', top: 72, height: 24 })
  })

  it('posição além do fim da linha fica no último quarto; antes do início, no primeiro', () => {
    expect(quartoNaLinha(60, linha8).hora).toBe('08:15')
    expect(quartoNaLinha(-5, linha8).hora).toBe('08:00')
  })
})

describe('quartosDaHora', () => {
  it('devolve os quatro quartos da hora', () => {
    expect(quartosDaHora('08:20')).toEqual(['08:00', '08:15', '08:30', '08:45'])
  })

  it('funciona na última hora do dia', () => {
    expect(quartosDaHora('23:45')).toEqual(['23:00', '23:15', '23:30', '23:45'])
  })
})

describe('recortarFaixa', () => {
  it('faixa toda visível fica igual', () => {
    expect(recortarFaixa({ top: 100, height: 24 }, { top: 50, bottom: 400 })).toEqual({ top: 100, height: 24 })
  })

  it('faixa meio escondida em cima é cortada na borda da área visível', () => {
    expect(recortarFaixa({ top: 40, height: 24 }, { top: 50, bottom: 400 })).toEqual({ top: 50, height: 14 })
  })

  it('faixa meio escondida embaixo é cortada', () => {
    expect(recortarFaixa({ top: 390, height: 24 }, { top: 50, bottom: 400 })).toEqual({ top: 390, height: 10 })
  })

  it('faixa toda fora da área visível some', () => {
    expect(recortarFaixa({ top: 10, height: 24 }, { top: 50, bottom: 400 })).toBeNull()
  })
})
