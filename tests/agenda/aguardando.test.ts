import { describe, it, expect } from 'vitest'
import { emAtendimentoHoje, naSaidaHoje } from '@/lib/agenda/aguardando'

const tz = 'America/Sao_Paulo'
const base = { professional_id: 'p1' }

describe('naSaidaHoje', () => {
  it('só as de hoje no fuso da clínica, com finished_at, em ordem de horário', () => {
    const apts = [
      // 23:30 em São Paulo do dia 3 = 02:30Z do dia 4
      { ...base, id: 'b', start_time: '2026-12-04T02:30:00Z', status: 'completed', finished_at: '2026-12-04T03:00:00Z', checked_out_at: null },
      { ...base, id: 'a', start_time: '2026-12-03T13:00:00Z', status: 'completed', finished_at: '2026-12-03T14:00:00Z', checked_out_at: null },
      { ...base, id: 'sem', start_time: '2026-12-03T14:00:00Z', status: 'completed', finished_at: null, checked_out_at: null },
      { ...base, id: 'feita', start_time: '2026-12-03T15:00:00Z', status: 'completed', finished_at: '2026-12-03T16:00:00Z', checked_out_at: '2026-12-03T16:10:00Z' },
      { ...base, id: 'ontem', start_time: '2026-12-02T13:00:00Z', status: 'completed', finished_at: '2026-12-02T14:00:00Z', checked_out_at: null },
    ] as never[]
    expect(naSaidaHoje(apts, '2026-12-03', tz).map((a: { id: string }) => a.id)).toEqual(['a', 'b'])
  })
})

describe('emAtendimentoHoje', () => {
  it('filtra in_progress de hoje e do profissional', () => {
    const apts = [
      { ...base, id: 'x', start_time: '2026-12-03T13:00:00Z', status: 'in_progress' },
      { ...base, id: 'w', start_time: '2026-12-03T13:00:00Z', status: 'waiting' },
      { professional_id: 'p2', id: 'y', start_time: '2026-12-03T13:00:00Z', status: 'in_progress' },
      { ...base, id: 'z', start_time: '2026-12-02T13:00:00Z', status: 'in_progress' },
    ] as never[]
    expect(emAtendimentoHoje(apts, '2026-12-03', tz).map((a: { id: string }) => a.id)).toEqual(['x', 'y'])
    expect(emAtendimentoHoje(apts, '2026-12-03', tz, 'p1').map((a: { id: string }) => a.id)).toEqual(['x'])
  })
})
