import { describe, it, expect } from 'vitest'
import { somarMinutos, minutosEntre, rotuloDuracao, opcoesDuracao } from '@/lib/agenda/duracao'

describe('somarMinutos', () => {
  it('soma minutos a um horário', () => {
    expect(somarMinutos('08:15', 60)).toBe('09:15')
    expect(somarMinutos('07:00', 30)).toBe('07:30')
  })

  it('passa da meia-noite como já acontecia (23:45 + 30 → 24:15)', () => {
    expect(somarMinutos('23:45', 30)).toBe('24:15')
  })
})

describe('minutosEntre', () => {
  it('conta os minutos entre início e fim', () => {
    expect(minutosEntre('08:00', '09:10')).toBe(70)
  })

  it('fim antes ou igual ao início dá 0', () => {
    expect(minutosEntre('09:00', '08:30')).toBe(0)
    expect(minutosEntre('09:00', '09:00')).toBe(0)
  })
})

describe('rotuloDuracao', () => {
  it('escreve a duração do jeito curto', () => {
    expect(rotuloDuracao(15)).toBe('15 min')
    expect(rotuloDuracao(60)).toBe('1h')
    expect(rotuloDuracao(75)).toBe('1h15')
    expect(rotuloDuracao(70)).toBe('1h10')
    expect(rotuloDuracao(0)).toBe('—')
  })
})

describe('opcoesDuracao', () => {
  it('lista padrão sem repetir a duração atual', () => {
    expect(opcoesDuracao(30)).toEqual([15, 30, 45, 60, 75, 90, 120, 150, 180])
  })

  it('inclui a duração atual fora da lista, em ordem', () => {
    expect(opcoesDuracao(70)).toEqual([15, 30, 45, 60, 70, 75, 90, 120, 150, 180])
  })

  it('com limite, tira as durações que passariam da meia-noite (mas mantém a atual)', () => {
    expect(opcoesDuracao(30, 120)).toEqual([15, 30, 45, 60, 75, 90, 120])
    expect(opcoesDuracao(150, 90)).toEqual([15, 30, 45, 60, 75, 90, 150])
  })

  it('duração 0 não entra na lista', () => {
    expect(opcoesDuracao(0)).toEqual([15, 30, 45, 60, 75, 90, 120, 150, 180])
  })
})
