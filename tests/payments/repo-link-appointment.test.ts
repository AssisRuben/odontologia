import { describe, expect, it } from 'vitest'
import { createActionDeps } from '@/lib/payments/repo'
import { fakeAdmin, type Query } from '../fakeSupabase'

type Row = Record<string, unknown>

/** Banco em memória mínimo: aplica eq/is dos filtros no update. */
function setup(payments: Row[], appointments: Row[]) {
  const tables: Record<string, Row[]> = { payments, appointments }
  const matches = (q: Query) => (r: Row) =>
    q.calls.every(([m, col, val]) => (m === 'eq' || m === 'is' ? r[col as string] === val : true))
  return fakeAdmin((q) => {
    const rows = tables[q.table].filter(matches(q))
    const update = q.calls.find((c) => c[0] === 'update')
    if (update) {
      rows.forEach((r) => Object.assign(r, update[1]))
      return { data: rows, error: null }
    }
    return { data: rows[0] ?? null, error: null }
  })
}

describe('linkAppointmentIfEmpty', () => {
  const apts = [
    { id: 'apt-1', clinic_id: 'c1', patient_id: 'p1' },
    { id: 'apt-2', clinic_id: 'c1', patient_id: 'p2' },
  ]

  it('liga quando o pagamento ainda não tem consulta', async () => {
    const pay = { id: 'pay1', clinic_id: 'c1', patient_id: 'p1', appointment_id: null }
    const { admin } = setup([pay], apts)
    await createActionDeps(admin).linkAppointmentIfEmpty('c1', 'pay1', 'apt-1')
    expect(pay.appointment_id).toBe('apt-1')
  })

  it('filtra por appointment_id IS NULL: pagamento já ligado continua igual', async () => {
    const pay = { id: 'pay1', clinic_id: 'c1', patient_id: 'p1', appointment_id: 'apt-0' }
    const { admin, queries } = setup([pay], apts)
    await createActionDeps(admin).linkAppointmentIfEmpty('c1', 'pay1', 'apt-1')
    expect(pay.appointment_id).toBe('apt-0')
    const upd = queries.find((q) => q.calls.some((c) => c[0] === 'update'))!
    expect(upd.calls).toContainEqual(['is', 'appointment_id', null])
  })

  it('não liga consulta de outro paciente', async () => {
    const pay = { id: 'pay1', clinic_id: 'c1', patient_id: 'p1', appointment_id: null }
    const { admin, queries } = setup([pay], apts)
    await createActionDeps(admin).linkAppointmentIfEmpty('c1', 'pay1', 'apt-2')
    expect(pay.appointment_id).toBeNull()
    expect(queries.some((q) => q.calls.some((c) => c[0] === 'update'))).toBe(false)
  })
})
