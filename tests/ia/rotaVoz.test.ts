import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

let acessoAtual: Acesso
const setVozComando = vi.fn()

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/ia/repo', () => ({ createAiDeps: () => ({}) }))
vi.mock('@/lib/ia/conexao', () => ({
  setVozComando: (...a: unknown[]) => setVozComando(...a),
}))

import { PUT } from '@/app/api/ia/voz/route'

const req = (body: unknown) => new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }) as never
const [dentista] = CARGOS_PRONTOS

beforeEach(() => {
  acessoAtual = acessoFalso()
  setVozComando.mockReset().mockResolvedValue({ ok: true })
})

describe('/api/ia/voz — acesso', () => {
  it('Dentista (sem configurações) → 403', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Dentista', permissoes: { ...dentista.permissoes } })
    expect((await PUT(req({ ativo: true }))).status).toBe(403)
    expect(setVozComando).not.toHaveBeenCalled()
  })
  it('Dono liga → 200', async () => {
    const r = await PUT(req({ ativo: true }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true })
    expect(setVozComando).toHaveBeenCalledWith(expect.any(String), true, expect.anything())
  })
  it('erro da regra vira status/erro', async () => {
    setVozComando.mockResolvedValue({ ok: false, status: 409, error: 'x' })
    const r = await PUT(req({ ativo: true }))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'x' })
  })
})
