import { describe, it, expect } from 'vitest'
import { fakeAdmin } from '../fakeSupabase'
import { carregarSaida } from '@/lib/atendimento/saida'
import type { Appointment } from '@/types'

const apt = { id: 'a1', clinic_id: 'c', patient_id: 'p1', professional_id: 'pr' } as Appointment
const HOJE = '2026-12-03'
const futuro = new Date(Date.now() + 86400000).toISOString()
const passado = new Date(Date.now() - 86400000).toISOString()

function montar(extra: Record<string, unknown> = {}) {
  return fakeAdmin(q => {
    switch (q.table) {
      case 'patients': return { data: { id: 'p1', name: 'Ana' }, error: null }
      case 'treatments': return { data: extra.treatments ?? [], error: null }
      case 'evolutions': return { data: extra.evolutions ?? [], error: null }
      case 'budgets': return { data: extra.budgets ?? [], error: null }
      case 'appointments': return { data: extra.appointments ?? [], error: null }
      case 'payments': return { data: extra.payments ?? [], error: null }
      default: return { data: [], error: null }
    }
  })
}

describe('carregarSaida', () => {
  it('com financeiro:false não consulta payments', async () => {
    const { admin, queries } = montar()
    const r = await carregarSaida(admin, apt, HOJE, { financeiro: false })
    expect(queries.some(q => q.table === 'payments')).toBe(false)
    expect(r.parcelas).toEqual([])
    expect(r.ligados).toEqual([])
  })

  it('deixa de fora tratamentos de outro dia', async () => {
    const { admin, queries } = montar({
      treatments: [
        { id: 't1', procedure: 'A', value: 10, status: 'completed', completed_at: HOJE },
        { id: 't2', procedure: 'B', value: 10, status: 'completed', completed_at: '2026-12-02' },
      ],
    })
    const r = await carregarSaida(admin, apt, HOJE, { financeiro: false })
    expect(r.tratamentosHoje.map(t => t.id)).toEqual(['t1'])
    const q = queries.find(x => x.table === 'treatments')!
    expect(q.calls).toContainEqual(['eq', 'completed_at', HOJE])
  })

  it('próxima ignora canceladas e passadas', async () => {
    const { admin } = montar({
      appointments: [
        { id: 'x1', status: 'cancelled', start_time: futuro },
        { id: 'x2', status: 'scheduled', start_time: passado },
        { id: 'x3', status: 'confirmed', start_time: futuro },
      ],
    })
    const r = await carregarSaida(admin, apt, HOJE, { financeiro: false })
    expect(r.proxima?.id).toBe('x3')
  })

  it('separa parcelas em aberto e pagamentos ligados à consulta', async () => {
    const { admin } = montar({
      payments: [
        { id: 'p1', amount: 50, status: 'pending', due_date: '2026-12-01', appointment_id: null },
        { id: 'p2', amount: 80, status: 'paid', due_date: '2026-12-03', appointment_id: 'a1' },
      ],
    })
    const r = await carregarSaida(admin, apt, HOJE, { financeiro: true })
    expect(r.parcelas.map(p => p.id)).toEqual(['p1'])
    expect(r.ligados.map(p => p.id)).toEqual(['p2'])
  })

  it('reporta orçamento aprovado e evolução mais recente', async () => {
    const { admin } = montar({ budgets: [{ id: 'b' }], evolutions: [{ description: 'Resina no 16' }] })
    const r = await carregarSaida(admin, apt, HOJE, { financeiro: false })
    expect(r.temOrcamentoAprovado).toBe(true)
    expect(r.evolucao).toBe('Resina no 16')
    expect(r.paciente.name).toBe('Ana')
  })
})
