import { describe, it, expect } from 'vitest'
import { consultaDoDia } from '@/lib/documentos/formatar'
import { hojeSp, dentistaInicial, pedeDuasVias, itemVazio } from '@/lib/documentos/emissao'

describe('consultaDoDia', () => {
  it('devolve a consulta (com id) da primeira não cancelada do dia', () => {
    const c = [
      { id: 'a', start_time: '2026-12-04T19:00:00Z', status: 'scheduled' },
      { id: 'b', start_time: '2026-12-04T12:00:00Z', status: 'cancelled' },
      { id: 'c', start_time: '2026-12-04T13:00:00Z', status: 'confirmed' },
    ]
    expect(consultaDoDia(c, '2026-12-04')?.id).toBe('c')
    expect(consultaDoDia(c, '2026-12-05')).toBeNull()
  })
})

describe('hojeSp', () => {
  it('usa o dia de São Paulo', () => {
    expect(hojeSp(new Date('2026-12-05T02:30:00Z'))).toBe('2026-12-04')
    expect(hojeSp(new Date('2026-12-05T03:30:00Z'))).toBe('2026-12-05')
  })
})

describe('dentistaInicial', () => {
  const profs = [
    { id: 'p1', user_id: null },
    { id: 'p2', user_id: 'u2' },
    { id: 'p3', user_id: null },
  ]
  const consultas = [
    { id: 'x', start_time: '2026-12-04T13:00:00Z', status: 'scheduled', professional_id: 'p3' },
  ]
  it('travado vence tudo', () => {
    expect(dentistaInicial({ travado: 'p1', professionals: profs, userId: 'u2', consultas, data: '2026-12-04' })).toBe('p1')
  })
  it('depois o profissional do usuário', () => {
    expect(dentistaInicial({ travado: null, professionals: profs, userId: 'u2', consultas, data: '2026-12-04' })).toBe('p2')
  })
  it('depois o da consulta do dia', () => {
    expect(dentistaInicial({ travado: null, professionals: profs, userId: null, consultas, data: '2026-12-04' })).toBe('p3')
  })
  it('senão o primeiro da lista', () => {
    expect(dentistaInicial({ travado: null, professionals: profs, userId: null, consultas, data: '2026-12-05' })).toBe('p1')
  })
})

describe('pedeDuasVias', () => {
  it('marca com antimicrobiano', () => {
    expect(pedeDuasVias([itemVazio(), { ...itemVazio(), medicamento: 'Amoxicilina 500 mg' }])).toBe(true)
    expect(pedeDuasVias([{ ...itemVazio(), medicamento: 'Dipirona' }])).toBe(false)
    expect(pedeDuasVias([])).toBe(false)
  })
})
