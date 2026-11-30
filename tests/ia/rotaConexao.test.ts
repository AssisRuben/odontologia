import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

let acessoAtual: Acesso
const remove = vi.fn()
const saveAiConnection = vi.fn()

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/ia/repo', () => ({ createAiDeps: () => ({ remove }) }))
vi.mock('@/lib/ia/conexao', () => ({
  getAiView: async () => ({ conectado: true, last4: '1234', modelTier: 'economico', usoMes: { custo: 0 } }),
  saveAiConnection: (...a: unknown[]) => saveAiConnection(...a),
}))

import { GET, PUT, DELETE } from '@/app/api/ia/conexao/route'

const req = (body: unknown) => new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }) as never
const [dentista, recepcionista] = CARGOS_PRONTOS

beforeEach(() => {
  acessoAtual = acessoFalso()
  remove.mockReset().mockResolvedValue(undefined)
  saveAiConnection.mockReset().mockResolvedValue({ ok: true })
})

describe('/api/ia/conexao — acesso', () => {
  it('Dentista (prontuário, sem configurações) lê o status → 200 sem a chave', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Dentista', permissoes: { ...dentista.permissoes } })
    const r = await GET()
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ conectado: true, last4: '1234', modelTier: 'economico', usoMes: { custo: 0 } })
  })
  it('Dentista não troca nem apaga a chave → 403', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Dentista', permissoes: { ...dentista.permissoes } })
    expect((await PUT(req({ apiKey: 'sk-x' }))).status).toBe(403)
    expect((await DELETE()).status).toBe(403)
    expect(saveAiConnection).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })
  it('Recepcionista (sem prontuário nem configurações) → 403 no GET', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Recepcionista', permissoes: { ...recepcionista.permissoes } })
    expect((await GET()).status).toBe(403)
  })
  it('Dono grava e apaga → 200', async () => {
    expect((await PUT(req({ apiKey: 'sk-x' }))).status).toBe(200)
    expect((await DELETE()).status).toBe(200)
  })
})
