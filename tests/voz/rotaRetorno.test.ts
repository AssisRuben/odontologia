import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

let acessoAtual: Acesso
const rpc = vi.fn()
const admin = { rpc: (...a: unknown[]) => rpc(...a) }

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))

import { POST } from '@/app/api/voz/retorno/route'

const P = '11111111-1111-4111-8111-111111111111'
const D = '22222222-2222-4222-8222-222222222222'
const valido = { patientId: P, professionalId: D, start: '2027-06-03T12:00:00.000Z', end: '2027-06-03T12:30:00.000Z', motivo: 'limpeza' }
const req = (body: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) as never
const [dentista] = CARGOS_PRONTOS

beforeEach(() => {
  acessoAtual = acessoFalso()
  rpc.mockReset().mockResolvedValue({ data: 'appt-1', error: null })
})

describe('/api/voz/retorno', () => {
  it('feliz → 200 e RPC com notes do motivo', async () => {
    const r = await POST(req(valido))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ id: 'appt-1' })
    expect(rpc).toHaveBeenCalledWith('book_voice_appointment', expect.objectContaining({ p_notes: 'Retorno: limpeza', p_patient_id: P, p_professional_id: D }))
  })
  it('motivo null → notes "Retorno"', async () => {
    await POST(req({ ...valido, motivo: null }))
    expect(rpc.mock.calls[0][1].p_notes).toBe('Retorno')
  })
  it('HORARIO_OCUPADO → 409 com codigo', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'HORARIO_OCUPADO' } })
    const r = await POST(req(valido))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Esse horário acabou de ser ocupado.', codigo: 'HORARIO_OCUPADO' })
  })
  it('CONSULTA_INVALIDA → 422', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'CONSULTA_INVALIDA' } })
    expect((await POST(req(valido))).status).toBe(422)
  })
  it('entradas inválidas → 422 sem chamar o RPC', async () => {
    for (const b of [
      { ...valido, patientId: 'x' },
      { ...valido, end: valido.start },
      { ...valido, start: 'ontem' },
      { ...valido, motivo: 'a'.repeat(201) },
      { ...valido, motivo: 5 },
    ]) expect((await POST(req(b))).status).toBe(422)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('sem agenda write → 403', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Dentista', permissoes: { ...dentista.permissoes, agenda: 'read' } })
    expect((await POST(req(valido))).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
  })
})
