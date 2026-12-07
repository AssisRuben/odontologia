import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'
import { fakeAdmin, type Query } from '../fakeSupabase'
import { validarPlano, planoVazio } from '@/lib/plataforma/planos'

const estado = vi.hoisted(() => ({ admin: null as unknown }))
vi.mock('@/lib/plataforma/admin', async (orig) => ({
  ...(await orig<typeof import('@/lib/plataforma/admin')>()),
  withPlatformAdmin: async (_l: string, run: (c: unknown) => Promise<{ status: number; body: unknown }>) => {
    const r = await run({ userId: 'adm-1', nome: 'Ana Admin', admin: estado.admin })
    return NextResponse.json(r.body, { status: r.status })
  },
}))

import { GET, POST } from '@/app/api/admin/planos/route'
import { PATCH } from '@/app/api/admin/planos/[id]/route'

const PID = '11111111-1111-4111-8111-111111111111'
const base = { nome: 'Básico', precoCentavos: 9900 }

describe('validarPlano', () => {
  it('completo: aplica padrões', () => {
    expect(validarPlano(base, {})).toEqual({
      ok: true,
      input: { nome: 'Básico', precoCentavos: 9900, descricao: '', maxProfissionais: null, diasTeste: 14, modulos: [], publico: false, ativo: true, ordem: 0 },
    })
  })
  it('aceita portal_paciente como módulo de plano', () => {
    const r = validarPlano({ ...base, modulos: ['portal_paciente'] }, {})
    expect(r.ok && r.input.modulos).toEqual(['portal_paciente'])
  })
  it('plano novo vem com portal_paciente marcado', () => {
    expect(planoVazio().modulos).toContain('portal_paciente')
  })
  it('descarta essenciais e repetidos, rejeita desconhecidos', () => {
    const r = validarPlano({ ...base, modulos: ['agenda', 'estoque', 'estoque', 'financeiro'] }, {})
    expect(r.ok && r.input.modulos).toEqual(['estoque'])
    expect(validarPlano({ ...base, modulos: ['xyz'] }, {}).ok).toBe(false)
  })
  it.each([
    [{ ...base, nome: '  ' }],
    [{ ...base, nome: 'x'.repeat(61) }],
    [{ ...base, precoCentavos: -1 }],
    [{ ...base, precoCentavos: 10.5 }],
    [{ ...base, maxProfissionais: 0 }],
    [{ ...base, maxProfissionais: 1000 }],
    [{ ...base, diasTeste: 91 }],
    [{ ...base, diasTeste: -1 }],
    [{ ...base, ordem: 1.5 }],
    [null],
  ])('rejeita %j', (raw) => {
    expect(validarPlano(raw, {}).ok).toBe(false)
  })
  it('aceita limites', () => {
    expect(validarPlano({ ...base, maxProfissionais: 999, diasTeste: 90, nome: 'x'.repeat(60) }, {}).ok).toBe(true)
    expect(validarPlano({ ...base, maxProfissionais: null, diasTeste: 0, precoCentavos: 0 }, {}).ok).toBe(true)
  })
  it('parcial: só os campos presentes', () => {
    expect(validarPlano({ ativo: false }, { parcial: true })).toEqual({ ok: true, input: { ativo: false } })
    expect(validarPlano({ diasTeste: 200 }, { parcial: true }).ok).toBe(false)
  })
})

function req(body: unknown) {
  return new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) }) as never
}
const insertDe = (qs: Query[], tabela: string) => qs.find((q) => q.table === tabela && q.calls.some((c) => c[0] === 'insert'))
const corpo = (q: Query | undefined, op: string) => q?.calls.find((c) => c[0] === op)?.[1] as Record<string, unknown>

describe('GET /api/admin/planos', () => {
  it('lista com contagem de clínicas', async () => {
    const { admin } = fakeAdmin((q) => {
      if (q.table === 'plans') return { data: [{ id: PID, name: 'Básico', description: null, price_cents: 9900, max_professionals: null, trial_days: 14, modules: ['estoque'], public: true, active: true, sort_order: 1 }], error: null }
      return { data: [{ plan_id: PID }, { plan_id: PID }, { plan_id: null }], error: null }
    })
    estado.admin = admin
    const r = await GET()
    expect(await r.json()).toEqual({ planos: [{ id: PID, nome: 'Básico', descricao: '', precoCentavos: 9900, maxProfissionais: null, diasTeste: 14, modulos: ['estoque'], publico: true, ativo: true, ordem: 1, clinicas: 2 }] })
  })
})

describe('POST /api/admin/planos', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  it('cria, audita plano.criar e devolve 201', async () => {
    const f = fakeAdmin((q) => (q.table === 'plans' ? { data: { id: PID }, error: null } : { data: null, error: null }))
    estado.admin = f.admin
    const r = await POST(req({ ...base, modulos: ['estoque', 'agenda'] }))
    expect(r.status).toBe(201)
    expect(await r.json()).toEqual({ id: PID })
    expect(corpo(insertDe(f.queries, 'plans'), 'insert')).toMatchObject({ name: 'Básico', price_cents: 9900, modules: ['estoque'] })
    expect(corpo(insertDe(f.queries, 'admin_audit_log'), 'insert')).toMatchObject({ admin_user_id: 'adm-1', clinic_id: null, action: 'plano.criar' })
  })
  it('422 para dados inválidos, sem gravar', async () => {
    const f = fakeAdmin()
    estado.admin = f.admin
    const r = await POST(req({ nome: '' }))
    expect(r.status).toBe(422)
    expect(f.queries).toHaveLength(0)
  })
  it('409 com nome repetido', async () => {
    const f = fakeAdmin(() => ({ data: null, error: { code: '23505', message: 'dup' } }))
    estado.admin = f.admin
    const r = await POST(req(base))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Já existe um plano com esse nome.' })
  })
})

describe('PATCH /api/admin/planos/[id]', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never
  it('parcial: grava só o enviado e audita plano.editar', async () => {
    const f = fakeAdmin((q) => (q.table === 'plans' ? { data: [{ id: PID }], error: null } : { data: null, error: null }))
    estado.admin = f.admin
    const r = await PATCH(req({ ativo: false }), ctx(PID))
    expect(r.status).toBe(200)
    const up = f.queries.find((q) => q.table === 'plans')
    expect(corpo(up, 'update')).toEqual({ active: false })
    expect(corpo(insertDe(f.queries, 'admin_audit_log'), 'insert')).toMatchObject({ action: 'plano.editar' })
  })
  it('404 se o plano não existe', async () => {
    const f = fakeAdmin(() => ({ data: [], error: null }))
    estado.admin = f.admin
    expect((await PATCH(req({ ativo: false }), ctx(PID))).status).toBe(404)
    expect(insertDe(f.queries, 'admin_audit_log')).toBeUndefined()
  })
  it('422 com id inválido ou corpo vazio; 409 com nome repetido', async () => {
    estado.admin = fakeAdmin().admin
    expect((await PATCH(req({ ativo: false }), ctx('x'))).status).toBe(422)
    expect((await PATCH(req({}), ctx(PID))).status).toBe(422)
    estado.admin = fakeAdmin(() => ({ data: null, error: { code: '23505', message: 'dup' } })).admin
    expect((await PATCH(req({ nome: 'Outro' }), ctx(PID))).status).toBe(409)
  })
})
