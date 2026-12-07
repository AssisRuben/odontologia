import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const garantir = vi.fn()
vi.mock('@/lib/portal/links', () => ({
  garantirLinkPortal: (...a: unknown[]) => garantir(...a),
  portalUrl: (t: string) => `https://x/p/${t}`,
}))

import { carregarLinksPortal } from '@/lib/messaging/cycle'
import type { PlanInput } from '@/lib/messaging/schedule'

const patient = (id: string, birthdate: string | null = '1990-01-01') => ({
  id, name: id, phone: null, whatsapp: '11987654321', birthdate, whatsapp_opt_out: false,
})

function fakeAdmin(existentes: { patient_id: string; token: string }[], plano = true) {
  const rpc = vi.fn(async () => ({ data: plano, error: null }))
  const inSpy = vi.fn(async () => ({ data: existentes, error: null }))
  const chain = { select: () => chain, eq: () => chain, is: () => chain, in: inSpy }
  const from = vi.fn(() => chain)
  return { admin: { rpc, from } as unknown as SupabaseClient, rpc, from, inSpy }
}

function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    settings: [{ type: 'reminder', enabled: true, template: 'Oi {portal}', config: {} }],
    patients: new Map([['p1', patient('p1')], ['p2', patient('p2')], ['p3', patient('p3')], ['p4', patient('p4', null)]]),
    upcoming: [
      { id: 'a1', patient_id: 'p1', start_time: '', status: 'confirmed', professional_name: null },
      { id: 'a2', patient_id: 'p2', start_time: '', status: 'confirmed', professional_name: null },
      { id: 'a4', patient_id: 'p4', start_time: '', status: 'confirmed', professional_name: null },
    ],
    payments: [{ id: 'x', patient_id: 'p3', amount: 1, due_date: '2026-01-01', status: 'pending', invoice_url: null, provider_state: 'active' }],
    portalLinks: new Map(),
    ...over,
  } as unknown as PlanInput
}

const ON = { enabled: true }

describe('carregarLinksPortal', () => {
  beforeEach(() => { garantir.mockReset(); garantir.mockImplementation(async (_a, _c, id: string) => ({ url: `https://x/p/novo-${id}` })) })

  it('quem já tem link não chama a RPC; quem não tem recebe; só consulta próxima e com birthdate', async () => {
    const { admin } = fakeAdmin([{ patient_id: 'p1', token: 'T1' }])
    const inp = input()
    await carregarLinksPortal(admin, 'c1', ON, inp)
    expect(garantir).toHaveBeenCalledTimes(1)
    expect(garantir).toHaveBeenCalledWith(admin, 'c1', 'p2')
    expect(inp.portalLinks.get('p1')).toBe('https://x/p/T1')
    expect(inp.portalLinks.get('p2')).toBe('https://x/p/novo-p2')
    expect(inp.portalLinks.has('p3')).toBe(false) // só aparece em payments
    expect(inp.portalLinks.has('p4')).toBe(false) // sem birthdate
  })

  it('falha em um paciente não derruba os outros nem loga dados do paciente', async () => {
    const { admin } = fakeAdmin([])
    garantir.mockRejectedValueOnce(new Error('boom'))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const inp = input()
    await carregarLinksPortal(admin, 'c1', ON, inp)
    expect(inp.portalLinks.has('p1')).toBe(false)
    expect(inp.portalLinks.get('p2')).toBe('https://x/p/novo-p2')
    expect(err).toHaveBeenCalledWith('[cron] portal link', 'c1', 'boom')
    err.mockRestore()
  })

  it('portal desligado, fora do plano ou sem {portal} nos modelos: nada é consultado', async () => {
    for (const [cfg, plano, tpl] of [[{ enabled: false }, true, 'Oi {portal}'], [ON, false, 'Oi {portal}'], [ON, true, 'Oi']] as const) {
      const f = fakeAdmin([], plano)
      await carregarLinksPortal(f.admin, 'c1', cfg, input({ settings: [{ type: 'reminder', enabled: true, template: tpl, config: {} }] }))
      expect(f.from).not.toHaveBeenCalled()
    }
    expect(garantir).not.toHaveBeenCalled()
  })
})
