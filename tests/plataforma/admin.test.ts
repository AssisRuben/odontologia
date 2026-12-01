import { describe, it, expect, vi, beforeEach } from 'vitest'

const estado = vi.hoisted(() => ({
  user: null as { id: string } | null,
  linha: null as { name: string } | null,
  erro: null as { message: string } | null,
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: estado.user } }) } }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: estado.linha, error: estado.erro }) }) }),
    }),
  }),
}))

import { withPlatformAdmin, registrarAuditoria, decidirAdmin } from '@/lib/plataforma/admin'

beforeEach(() => {
  estado.user = null
  estado.linha = null
  estado.erro = null
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('withPlatformAdmin', () => {
  it('401 sem usuário', async () => {
    const run = vi.fn()
    const r = await withPlatformAdmin('t', run)
    expect(r.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })
  it('401 para usuário fora de platform_admins', async () => {
    estado.user = { id: 'u1' }
    const run = vi.fn()
    const r = await withPlatformAdmin('t', run)
    expect(r.status).toBe(401)
    expect(run).not.toHaveBeenCalled()
  })
  it('chama run para o admin', async () => {
    estado.user = { id: 'u1' }
    estado.linha = { name: 'Ana Admin' }
    const run = vi.fn(async () => ({ status: 200, body: { ok: true } }))
    const r = await withPlatformAdmin('t', run)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true })
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1', nome: 'Ana Admin' }))
  })
  it('500 quando run lança', async () => {
    estado.user = { id: 'u1' }
    estado.linha = { name: 'Ana Admin' }
    const r = await withPlatformAdmin('t', async () => { throw new Error('x') })
    expect(r.status).toBe(500)
    expect(await r.json()).toEqual({ error: 'Erro interno. Tente novamente.' })
  })
  it('500 quando a consulta de admin falha', async () => {
    estado.user = { id: 'u1' }
    estado.erro = { message: 'boom' }
    const r = await withPlatformAdmin('t', vi.fn())
    expect(r.status).toBe(500)
  })
})

describe('decidirAdmin', () => {
  it('/admin* sem admin vai para /agenda', () => {
    expect(decidirAdmin('/admin/planos', false)).toEqual({ redirect: '/agenda' })
    expect(decidirAdmin('/admin', false)).toEqual({ redirect: '/agenda' })
  })
  it('admin segue; outras rotas seguem', () => {
    expect(decidirAdmin('/admin', true)).toBe('seguir')
    expect(decidirAdmin('/agenda', false)).toBe('seguir')
    expect(decidirAdmin('/administrativo', false)).toBe('seguir')
  })
})

describe('registrarAuditoria', () => {
  it('grava com as colunas do banco', async () => {
    const insert = vi.fn(async () => ({ error: null }))
    const admin = { from: vi.fn(() => ({ insert })) }
    await registrarAuditoria(admin as never, { adminUserId: 'u1', clinicId: 'c1', acao: 'x', detalhes: { a: 1 } })
    expect(admin.from).toHaveBeenCalledWith('admin_audit_log')
    expect(insert).toHaveBeenCalledWith({ admin_user_id: 'u1', clinic_id: 'c1', action: 'x', details: { a: 1 } })
  })
  it('detalhes padrão é {} e lança em erro', async () => {
    const insert = vi.fn(async () => ({ error: { message: 'falhou' } }))
    const admin = { from: () => ({ insert }) }
    await expect(registrarAuditoria(admin as never, { adminUserId: 'u1', clinicId: null, acao: 'x' })).rejects.toThrow('falhou')
    expect(insert).toHaveBeenCalledWith({ admin_user_id: 'u1', clinic_id: null, action: 'x', details: {} })
  })
})
