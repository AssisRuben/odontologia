import { describe, expect, it } from 'vitest'
import { filtrarClinicas, formatarCentavos, rotuloLimite, reaisParaCentavos } from '@/lib/plataforma/formatoAdmin'

const base = { trialEndsAt: null, profissionais: 1, maxProfissionais: null, criadaEm: '2026-01-01', deleteAfter: null, bloqueada: false }
const lista = [
  { id: '1', nome: 'Clínica Sorriso', plano: { id: 'p1', nome: 'Pro' }, situacao: 'ativa' as const, ...base },
  { id: '2', nome: 'Odonto Água Viva', plano: null, situacao: 'em_teste' as const, ...base },
  { id: '3', nome: 'Dental Norte', plano: { id: 'p2', nome: 'Basico' }, situacao: 'ativa' as const, ...base },
]

describe('formatarCentavos', () => {
  it('formata em reais', () => {
    expect(formatarCentavos(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
    expect(formatarCentavos(0).replace(/\s/g, ' ')).toBe('R$ 0,00')
  })
})

describe('rotuloLimite', () => {
  it('nulo é sem limite', () => {
    expect(rotuloLimite(null)).toBe('Sem limite')
    expect(rotuloLimite(5)).toBe('5')
  })
})

describe('reaisParaCentavos', () => {
  it('aceita vírgula e ponto', () => {
    expect(reaisParaCentavos('99,90')).toBe(9990)
    expect(reaisParaCentavos('99.9')).toBe(9990)
    expect(reaisParaCentavos('1.234,56')).toBe(123456)
    expect(reaisParaCentavos('0')).toBe(0)
  })
  it('rejeita inválidos', () => {
    expect(reaisParaCentavos('')).toBeNull()
    expect(reaisParaCentavos('abc')).toBeNull()
    expect(reaisParaCentavos('-1')).toBeNull()
  })
})

describe('filtrarClinicas', () => {
  it('busca sem acento nem caixa', () => {
    expect(filtrarClinicas(lista, { busca: 'clinica', situacao: '', plano: '' }).map((c) => c.id)).toEqual(['1'])
    expect(filtrarClinicas(lista, { busca: 'AGUA', situacao: '', plano: '' }).map((c) => c.id)).toEqual(['2'])
  })
  it('vazios não filtram', () => {
    expect(filtrarClinicas(lista, { busca: '', situacao: '', plano: '' })).toHaveLength(3)
  })
  it('situação e plano', () => {
    expect(filtrarClinicas(lista, { busca: '', situacao: 'ativa', plano: '' })).toHaveLength(2)
    expect(filtrarClinicas(lista, { busca: '', situacao: 'ativa', plano: 'p2' }).map((c) => c.id)).toEqual(['3'])
  })
})

import { formatarData } from '@/lib/plataforma/formatoAdmin'
describe('formatarData', () => {
  it('formata dia e vazio', () => {
    expect(formatarData('2026-12-01')).toBe('01/12/2026')
    expect(formatarData(null)).toBe('—')
  })
})
