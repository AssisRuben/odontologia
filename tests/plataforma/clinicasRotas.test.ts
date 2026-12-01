import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextResponse } from 'next/server'
import { fakeAdmin, type Query } from '../fakeSupabase'

const estado = vi.hoisted(() => ({ admin: null as unknown }))
vi.mock('@/lib/plataforma/admin', async (orig) => ({
  ...(await orig<typeof import('@/lib/plataforma/admin')>()),
  withPlatformAdmin: async (_l: string, run: (c: unknown) => Promise<{ status: number; body: unknown }>) => {
    try {
      const r = await run({ userId: 'adm-1', nome: 'Ana Admin', admin: estado.admin })
      return NextResponse.json(r.body, { status: r.status })
    } catch {
      return NextResponse.json({ error: 'Erro interno.' }, { status: 500 })
    }
  },
}))

import { GET as LISTA } from '@/app/api/admin/clinicas/route'
import { GET as DETALHE, PATCH } from '@/app/api/admin/clinicas/[id]/route'
import { POST as ENTRAR } from '@/app/api/admin/clinicas/[id]/entrar/route'
import { POST as SAIR } from '@/app/api/admin/suporte/sair/route'

const CID = '22222222-2222-4222-8222-222222222222'
const PID = '11111111-1111-4111-8111-111111111111'
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never
const req = (url: string, body?: unknown) =>
  new Request(url, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) }) as never

const fn = (q: Query | undefined, op: string) => q?.calls.find((c) => c[0] === op)?.[1] as Record<string, unknown> | undefined
const grava = (qs: Query[], tabela: string, op: string) => qs.filter((q) => q.table === tabela && q.calls.some((c) => c[0] === op))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z')) // 12:00 em São Paulo
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => vi.useRealTimers())

describe('GET /api/admin/clinicas', () => {
  const linhas = [
    { id: CID, name: 'Clínica Sol', created_at: '2026-11-01T10:00:00Z', status: 'em_teste', trial_ends_at: '2026-11-20', delete_after: null, plan_id: PID, plans: { id: PID, name: 'Básico', max_professionals: 2 } },
    { id: 'c2', name: 'Clínica Lua', created_at: '2026-10-01T10:00:00Z', status: 'ativa', trial_ends_at: null, delete_after: '2027-01-01', plan_id: null, plans: null },
  ]
  const monta = () => fakeAdmin((q) => (q.table === 'clinics' ? { data: linhas, error: null } : { data: [{ clinic_id: CID }, { clinic_id: CID }, { clinic_id: 'c2' }], error: null }))

  it('devolve itens com plano, bloqueio, profissionais e deleteAfter', async () => {
    const f = monta()
    estado.admin = f.admin
    const r = await LISTA(req('http://x/api/admin/clinicas'))
    expect(await r.json()).toEqual({
      clinicas: [
        { id: CID, nome: 'Clínica Sol', plano: { id: PID, nome: 'Básico' }, situacao: 'em_teste', bloqueada: true, trialEndsAt: '2026-11-20', profissionais: 2, maxProfissionais: 2, criadaEm: '2026-11-01T10:00:00Z', deleteAfter: null },
        { id: 'c2', nome: 'Clínica Lua', plano: null, situacao: 'ativa', bloqueada: false, trialEndsAt: null, profissionais: 1, maxProfissionais: null, criadaEm: '2026-10-01T10:00:00Z', deleteAfter: '2027-01-01' },
      ],
    })
    expect(f.queries[0].calls).toContainEqual(['order', 'created_at', { ascending: false }])
  })
  it('aplica filtros de situação, plano e busca', async () => {
    const f = monta()
    estado.admin = f.admin
    await LISTA(req(`http://x/api/admin/clinicas?situacao=ativa&plano=${PID}&busca=Sol`))
    const calls = f.queries[0].calls
    expect(calls).toContainEqual(['eq', 'status', 'ativa'])
    expect(calls).toContainEqual(['eq', 'plan_id', PID])
    expect(calls).toContainEqual(['ilike', 'name', '%Sol%'])
  })
  it('422 com situação ou plano inválidos', async () => {
    estado.admin = monta().admin
    expect((await LISTA(req('http://x/api/admin/clinicas?situacao=zzz'))).status).toBe(422)
    expect((await LISTA(req('http://x/api/admin/clinicas?plano=zzz'))).status).toBe(422)
  })
})

describe('GET /api/admin/clinicas/[id]', () => {
  const clinica = { id: CID, name: 'Clínica Sol', cnpj: '00', phone: '1', address: 'Rua', status: 'cancelada', trial_ends_at: null, manual_suspension: false, cancelled_at: '2026-10-01T00:00:00Z', delete_after: '2026-11-30', created_at: '2026-09-01T00:00:00Z', plan_id: PID, plans: { id: PID, name: 'Básico', max_professionals: null } }
  it('monta a ficha: usuários com e-mail, eventos e aApagar', async () => {
    const f = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: clinica, error: null }
      if (q.table === 'clinic_users') return { data: [{ user_id: 'u1', name: 'Dra. Ana', active: true, clinic_roles: { name: 'Dono' } }], error: null }
      if (q.table === 'clinic_events') return { data: [{ created_at: '2026-11-01T00:00:00Z', tipo: 'situacao', quem_nome: 'Ana Admin', detalhe: { de: 'ativa', para: 'cancelada' } }], error: null }
      return { data: null, error: null }
    })
    ;(f.admin as unknown as { auth: unknown }).auth = { admin: { getUserById: async () => ({ data: { user: { email: 'ana@exemplo.com' } }, error: null }) } }
    estado.admin = f.admin
    const r = await DETALHE(req('http://x'), ctx(CID))
    const j = await r.json()
    expect(j.clinica).toMatchObject({ id: CID, nome: 'Clínica Sol', cnpj: '00', plano: { id: PID, nome: 'Básico' }, situacao: 'cancelada', bloqueada: true, deleteAfter: '2026-11-30', manualSuspension: false })
    expect(j.usuarios).toEqual([{ nome: 'Dra. Ana', email: 'ana@exemplo.com', cargo: 'Dono', ativo: true }])
    expect(j.eventos).toEqual([{ quando: '2026-11-01T00:00:00Z', tipo: 'situacao', quemNome: 'Ana Admin', detalhe: { de: 'ativa', para: 'cancelada' } }])
    expect(j.aApagar).toBe(true)
    const ev = f.queries.find((q) => q.table === 'clinic_events')!
    expect(ev.calls).toContainEqual(['limit', 50])
    expect(f.queries.some((q) => q.table === 'patients')).toBe(false)
    // clinic_users tem duas FKs para clinic_roles: sem nomear a do cargo, o PostgREST recusa o embed.
    const us = f.queries.find((q) => q.table === 'clinic_users')!
    expect(us.calls.find((c) => c[0] === 'select')?.[1]).toContain('clinic_roles!clinic_users_role_id_fkey(name)')
  })
  it('404 e 422', async () => {
    estado.admin = fakeAdmin(() => ({ data: null, error: null })).admin
    expect((await DETALHE(req('http://x'), ctx(CID))).status).toBe(404)
    expect((await DETALHE(req('http://x'), ctx('x'))).status).toBe(404)
  })
})

describe('PATCH /api/admin/clinicas/[id]', () => {
  function monta(clinica: Record<string, unknown> | null, plano?: Record<string, unknown> | null) {
    const base = clinica && { id: CID, status: 'ativa', trial_ends_at: null, plan_id: null, plans: null, ...clinica }
    const f = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: q.calls.some((c) => c[0] === 'update') ? null : base, error: null }
      if (q.table === 'plans') return { data: plano ?? null, error: null }
      return { data: null, error: null }
    })
    estado.admin = f.admin
    return f
  }
  const patch = (acao: Record<string, unknown>) => PATCH(req('http://x', acao), ctx(CID))
  const auditoria = (f: ReturnType<typeof monta>) => fn(grava(f.queries, 'admin_audit_log', 'insert')[0], 'insert')
  const evento = (f: ReturnType<typeof monta>) => fn(grava(f.queries, 'clinic_events', 'insert')[0], 'insert')
  const update = (f: ReturnType<typeof monta>) => fn(grava(f.queries, 'clinics', 'update')[0], 'update')

  it('404 sem clínica, 422 com ação desconhecida ou id inválido', async () => {
    monta(null)
    expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(404)
    monta({})
    expect((await patch({ acao: 'xyz' })).status).toBe(422)
    expect((await PATCH(req('http://x', { acao: 'suspender' }), ctx('x'))).status).toBe(404)
  })

  describe('plano', () => {
    it('troca o plano e grava evento e auditoria com de/para', async () => {
      const f = monta({ plan_id: 'antigo', plans: { name: 'Antigo' } }, { id: PID, name: 'Pro', active: true })
      const r = await patch({ acao: 'plano', planoId: PID })
      expect(r.status).toBe(200)
      expect(update(f)).toEqual({ plan_id: PID })
      expect(evento(f)).toMatchObject({ clinic_id: CID, tipo: 'plano', quem_user_id: 'adm-1', quem_nome: 'Ana Admin', detalhe: { de: 'Antigo', para: 'Pro' } })
      expect(auditoria(f)).toMatchObject({ admin_user_id: 'adm-1', clinic_id: CID, action: 'clinica.plano' })
    })
    it('422 com plano desativado ou inexistente, sem gravar', async () => {
      let f = monta({}, { id: PID, name: 'Pro', active: false })
      const r = await patch({ acao: 'plano', planoId: PID })
      expect(r.status).toBe(422)
      expect(await r.json()).toEqual({ error: 'Plano desativado.' })
      expect(update(f)).toBeUndefined()
      f = monta({}, null)
      expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(422)
      expect((await patch({ acao: 'plano', planoId: 'x' })).status).toBe(422)
    })
  })

  describe('teste', () => {
    it('estende o teste e grava evento e auditoria', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-12-05' })
      const r = await patch({ acao: 'teste', ate: '2026-12-20' })
      expect(r.status).toBe(200)
      expect(update(f)).toEqual({ trial_ends_at: '2026-12-20' })
      expect(evento(f)).toMatchObject({ tipo: 'teste', detalhe: { de: '2026-12-05', para: '2026-12-20' } })
      expect(auditoria(f)).toMatchObject({ action: 'clinica.teste' })
    })
    it('aceita hoje; 422 no passado ou data inválida; 409 fora de em_teste', async () => {
      expect((await patch({ acao: 'teste', ate: '2026-12-01' })).status).toBe(200)
      const f = monta({ status: 'em_teste' })
      expect((await patch({ acao: 'teste', ate: '2026-11-30' })).status).toBe(422)
      expect((await patch({ acao: 'teste', ate: '2026-02-30' })).status).toBe(422)
      expect((await patch({ acao: 'teste', ate: 'amanhã' })).status).toBe(422)
      expect((await patch({ acao: 'teste', ate: '2026-13-01' })).status).toBe(422)
      expect((await patch({ acao: 'teste', ate: '2026-12-99' })).status).toBe(422)
      expect(update(f)).toBeUndefined()
      monta({ status: 'ativa' })
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(409)
    })
  })

  describe('situação', () => {
    it('suspender', async () => {
      const f = monta({ status: 'ativa' })
      expect((await patch({ acao: 'suspender' })).status).toBe(200)
      expect(update(f)).toEqual({ status: 'suspensa', manual_suspension: true })
      expect(evento(f)).toMatchObject({ tipo: 'situacao', detalhe: { de: 'ativa', para: 'suspensa' } })
      expect(auditoria(f)).toMatchObject({ action: 'clinica.situacao' })
    })
    it('suspender: 409 se cancelada', async () => {
      const f = monta({ status: 'cancelada' })
      expect((await patch({ acao: 'suspender' })).status).toBe(409)
      expect(update(f)).toBeUndefined()
    })
    it('reativar limpa suspensão e cancelamento', async () => {
      const f = monta({ status: 'cancelada' })
      expect((await patch({ acao: 'reativar' })).status).toBe(200)
      expect(update(f)).toEqual({ status: 'ativa', manual_suspension: false, cancelled_at: null, delete_after: null })
      expect(evento(f)).toMatchObject({ detalhe: { de: 'cancelada', para: 'ativa' } })
    })
    it('reativar: 409 em teste (use Estender teste)', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-11-20' })
      const r = await patch({ acao: 'reativar' })
      expect(r.status).toBe(409)
      expect(await r.json()).toEqual({ error: 'Clínica em teste: use Estender teste.' })
      expect(update(f)).toBeUndefined()
    })
    it('cancelar: marca data e apagar daqui a 90 dias; 409 se já cancelada', async () => {
      const f = monta({ status: 'ativa' })
      expect((await patch({ acao: 'cancelar' })).status).toBe(200)
      expect(update(f)).toEqual({ status: 'cancelada', cancelled_at: '2026-12-01T15:00:00.000Z', delete_after: '2027-03-01' })
      expect(evento(f)).toMatchObject({ detalhe: { de: 'ativa', para: 'cancelada' } })
      monta({ status: 'cancelada' })
      expect((await patch({ acao: 'cancelar' })).status).toBe(409)
    })
    it('nenhuma ação volta a clínica para em_teste nem limpa plano ou teste', async () => {
      for (const acao of ['suspender', 'reativar', 'cancelar']) {
        const f = monta({ status: 'ativa' })
        await patch({ acao })
        const u = update(f) ?? {}
        expect(u.status).not.toBe('em_teste')
        expect(u).not.toHaveProperty('plan_id')
        expect(u).not.toHaveProperty('trial_ends_at')
      }
    })
  })

  it('falha ao auditar: 500 (a escrita já aconteceu)', async () => {
    const f = fakeAdmin((q) => {
      if (q.table === 'admin_audit_log') return { data: null, error: { message: 'x' } }
      if (q.table === 'clinics') return { data: q.calls.some((c) => c[0] === 'update') ? null : { id: CID, status: 'ativa', plans: null }, error: null }
      return { data: null, error: null }
    })
    estado.admin = f.admin
    expect((await patch({ acao: 'suspender' })).status).toBe(500)
    expect(update(f as never)).toEqual({ status: 'suspensa', manual_suspension: true })
  })
})

describe('suporte (rotas)', () => {
  it('entrar: redireciona para /agenda, audita e registra evento na clínica alvo', async () => {
    const f = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: { id: CID }, error: null }
      if (q.table === 'support_sessions' && q.calls.some((c) => c[0] === 'insert')) return { data: { id: 'sess-9' }, error: null }
      if (q.table === 'support_sessions') return { data: [], error: null }
      return { data: null, error: null }
    })
    estado.admin = f.admin
    const r = await ENTRAR(req('http://x', {}), ctx(CID))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ redirect: '/agenda' })
    expect(fn(grava(f.queries, 'support_sessions', 'insert')[0], 'insert')).toMatchObject({ admin_user_id: 'adm-1', clinic_id: CID, expires_at: '2026-12-01T17:00:00.000Z' })
    expect(fn(grava(f.queries, 'admin_audit_log', 'insert')[0], 'insert')).toMatchObject({ clinic_id: CID, action: 'suporte.entrar' })
    expect(fn(grava(f.queries, 'clinic_events', 'insert')[0], 'insert')).toMatchObject({ clinic_id: CID, tipo: 'suporte_entrada', quem_nome: 'Ana Admin' })
  })
  it('entrar: 404 se a clínica não existe', async () => {
    estado.admin = fakeAdmin(() => ({ data: null, error: null })).admin
    expect((await ENTRAR(req('http://x', {}), ctx(CID))).status).toBe(404)
    expect((await ENTRAR(req('http://x', {}), ctx('x'))).status).toBe(404)
  })
  it('sair: encerra sessões abertas, audita e registra evento de cada uma', async () => {
    const f = fakeAdmin((q) => (q.table === 'support_sessions' ? { data: [{ clinic_id: 'a' }, { clinic_id: 'b' }], error: null } : { data: null, error: null }))
    estado.admin = f.admin
    const r = await SAIR()
    expect(await r.json()).toEqual({ redirect: '/admin' })
    const up = grava(f.queries, 'support_sessions', 'update')[0]
    expect(fn(up, 'update')).toEqual({ ended_at: '2026-12-01T15:00:00.000Z' })
    expect(grava(f.queries, 'admin_audit_log', 'insert').map((q) => fn(q, 'insert')?.clinic_id)).toEqual(['a', 'b'])
    expect(grava(f.queries, 'clinic_events', 'insert').map((q) => fn(q, 'insert')?.tipo)).toEqual(['suporte_saida', 'suporte_saida'])
  })
})
