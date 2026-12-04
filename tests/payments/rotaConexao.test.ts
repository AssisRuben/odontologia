import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

let acessoAtual: Acesso
const connect = vi.fn()
const disconnect = vi.fn()
const updateSettings = vi.fn()

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/payments', () => ({ getProviderForClinic: async () => null }))
vi.mock('@/lib/payments/repo', () => ({
  createSupabaseConnectionDeps: () => ({}),
  getPublicConnection: async () => null,
}))
vi.mock('@/lib/payments/connection', () => ({
  buildConnectionResponse: () => ({ status: 'disconnected' }),
  connect: (...a: unknown[]) => connect(...a),
  disconnect: (...a: unknown[]) => disconnect(...a),
  updateSettings: (...a: unknown[]) => updateSettings(...a),
}))

import { GET, POST, PATCH, DELETE } from '@/app/api/payments/connection/route'

const req = (method: string, body?: unknown) =>
  new Request('http://x', { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never

const [dentista, recepcionista] = CARGOS_PRONTOS
const recep = () => acessoFalso({ isOwner: false, roleName: 'Recepcionista', permissoes: { ...recepcionista.permissoes } })

beforeEach(() => {
  acessoAtual = acessoFalso()
  connect.mockReset().mockResolvedValue({ ok: true, accountName: 'Conta' })
  disconnect.mockReset().mockResolvedValue(undefined)
  updateSettings.mockReset().mockResolvedValue({ ok: true })
})

describe('/api/payments/connection — acesso', () => {
  it('Recepcionista (financeiro write, configurações none) lê → 200', async () => {
    acessoAtual = recep()
    expect((await GET()).status).toBe(200)
  })
  it('Recepcionista não troca, ajusta nem apaga a chave → 403', async () => {
    acessoAtual = recep()
    expect((await POST(req('POST', { apiKey: 'k', environment: 'sandbox' }))).status).toBe(403)
    expect((await PATCH(req('PATCH', { fine_percent: 2 }))).status).toBe(403)
    expect((await DELETE()).status).toBe(403)
    expect(connect).not.toHaveBeenCalled()
    expect(updateSettings).not.toHaveBeenCalled()
    expect(disconnect).not.toHaveBeenCalled()
  })
  it('cargo só com configurações read lê, mas não grava', async () => {
    acessoAtual = acessoFalso({
      isOwner: false,
      permissoes: { ...dentista.permissoes, financeiro: 'none', configuracoes: 'read' },
    })
    expect((await GET()).status).toBe(200)
    expect((await POST(req('POST', { apiKey: 'k' }))).status).toBe(403)
  })
  it('sem financeiro nem configurações → 403 no GET', async () => {
    acessoAtual = acessoFalso({
      isOwner: false,
      permissoes: { ...dentista.permissoes, financeiro: 'none', configuracoes: 'none' },
    })
    expect((await GET()).status).toBe(403)
  })
  it('Dono conecta, ajusta e desconecta → 200', async () => {
    const r = await POST(req('POST', { apiKey: 'k', environment: 'sandbox' }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, accountName: 'Conta' })
    expect(connect).toHaveBeenCalledTimes(1)
    expect((await PATCH(req('PATCH', { fine_percent: 2 }))).status).toBe(200)
    expect((await DELETE()).status).toBe(200)
  })
})
