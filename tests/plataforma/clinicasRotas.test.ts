import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextResponse } from 'next/server'
import { fakeAdmin, type Query } from '../fakeSupabase'

const estado = vi.hoisted(() => ({ admin: null as unknown, asaas: null as unknown, ordem: [] as string[] }))
vi.mock('@/lib/assinatura/asaas', async (orig) => ({
  ...(await orig<typeof import('@/lib/assinatura/asaas')>()),
  getAsaasAssinatura: () => estado.asaas,
}))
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
import { AsaasAssinaturaError } from '@/lib/assinatura/asaas'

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
  const pendentes = [{ clinic_id: CID, due_date: '2027-01-10' }, { clinic_id: CID, due_date: '2026-12-10' }]
  const monta = () => fakeAdmin((q) => {
    if (q.table === 'clinics') return { data: linhas, error: null }
    if (q.table === 'subscription_payments') return { data: pendentes, error: null }
    return { data: [{ clinic_id: CID }, { clinic_id: CID }, { clinic_id: 'c2' }], error: null }
  })

  it('devolve itens com plano, bloqueio, profissionais, deleteAfter e próxima cobrança', async () => {
    const f = monta()
    estado.admin = f.admin
    const r = await LISTA(req('http://x/api/admin/clinicas'))
    expect(await r.json()).toEqual({
      clinicas: [
        { id: CID, nome: 'Clínica Sol', plano: { id: PID, nome: 'Básico' }, situacao: 'em_teste', bloqueada: true, trialEndsAt: '2026-11-20', profissionais: 2, maxProfissionais: 2, criadaEm: '2026-11-01T10:00:00Z', deleteAfter: null, proximaCobranca: '2026-12-10' },
        { id: 'c2', nome: 'Clínica Lua', plano: null, situacao: 'ativa', bloqueada: false, trialEndsAt: null, profissionais: 1, maxProfissionais: null, criadaEm: '2026-10-01T10:00:00Z', deleteAfter: '2027-01-01', proximaCobranca: null },
      ],
    })
    expect(f.queries[0].calls).toContainEqual(['order', 'created_at', { ascending: false }])
    // próxima cobrança: só PENDING não excluída
    const sp = f.queries.find((q) => q.table === 'subscription_payments')!
    expect(sp.calls).toContainEqual(['eq', 'status', 'PENDING'])
    expect(sp.calls).toContainEqual(['eq', 'deleted', false])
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
  const clinica = { id: CID, name: 'Clínica Sol', cnpj: '00', phone: '1', address: 'Rua', status: 'cancelada', trial_ends_at: null, manual_suspension: false, cancelled_at: '2026-10-01T00:00:00Z', delete_after: '2026-11-30', created_at: '2026-09-01T00:00:00Z', plan_id: PID, plans: { id: PID, name: 'Básico', max_professionals: null }, billing_document: '529.982.247-25', billing_email: 'cobranca@exemplo.com', billing_method: 'cartao', asaas_subscription_id: 'sub_1', cancel_at: null }
  it('monta a ficha: usuários com e-mail, eventos e aApagar', async () => {
    const f = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: clinica, error: null }
      if (q.table === 'clinic_users') return { data: [{ user_id: 'u1', name: 'Dra. Ana', active: true, clinic_roles: { name: 'Dono' } }], error: null }
      if (q.table === 'clinic_events') return { data: [{ created_at: '2026-11-01T00:00:00Z', tipo: 'situacao', quem_nome: 'Ana Admin', detalhe: { de: 'ativa', para: 'cancelada' } }], error: null }
      if (q.table === 'subscription_payments') return { data: [
        { due_date: '2026-12-10', value_cents: 9990, status: 'PENDING', invoice_url: 'https://www.asaas.com/i/abc' },
        { due_date: '2026-11-10', value_cents: 9990, status: 'RECEIVED', invoice_url: 'javascript:alert(1)' },
      ], error: null }
      return { data: null, error: null }
    })
    ;(f.admin as unknown as { auth: unknown }).auth = { admin: { getUserById: async () => ({ data: { user: { email: 'ana@exemplo.com' } }, error: null }) } }
    estado.admin = f.admin
    const r = await DETALHE(req('http://x'), ctx(CID))
    const texto = await r.text()
    const j = JSON.parse(texto)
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
  it('ficha traz a cobrança: só os 4 últimos dígitos do documento e as 12 faturas vivas mais recentes', async () => {
    const f = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: clinica, error: null }
      if (q.table === 'subscription_payments') return { data: [
        { due_date: '2026-12-10', value_cents: 9990, status: 'PENDING', invoice_url: 'https://www.asaas.com/i/abc' },
        { due_date: '2026-11-10', value_cents: 9990, status: 'RECEIVED', invoice_url: 'javascript:alert(1)' },
      ], error: null }
      return { data: [], error: null }
    })
    estado.admin = f.admin
    const texto = await (await DETALHE(req('http://x'), ctx(CID))).text()
    expect(texto).not.toContain('529.982.247-25')
    expect(texto).not.toContain('52998224725')
    expect(JSON.parse(texto).cobranca).toEqual({
      forma: 'cartao',
      emailCobranca: 'cobranca@exemplo.com',
      documentoFinal: '4725',
      temAssinatura: true,
      cancelaEm: null,
      cobrancas: [
        { vencimento: '2026-12-10', valorCentavos: 9990, status: 'PENDING', link: 'https://www.asaas.com/i/abc' },
        { vencimento: '2026-11-10', valorCentavos: 9990, status: 'RECEIVED', link: null },
      ],
    })
    const sp = f.queries.find((q) => q.table === 'subscription_payments')!
    expect(sp.calls).toContainEqual(['eq', 'clinic_id', CID])
    expect(sp.calls).toContainEqual(['eq', 'deleted', false])
    expect(sp.calls).toContainEqual(['order', 'due_date', { ascending: false }])
    expect(sp.calls).toContainEqual(['limit', 12])
  })
  it('ficha sem documento nem assinatura', async () => {
    estado.admin = fakeAdmin((q) => {
      if (q.table === 'clinics') return { data: { ...clinica, billing_document: null, billing_email: null, billing_method: null, asaas_subscription_id: null, cancel_at: '2026-12-20' }, error: null }
      return { data: [], error: null }
    }).admin
    const j = await (await DETALHE(req('http://x'), ctx(CID))).json()
    expect(j.cobranca).toEqual({ forma: null, emailCobranca: null, documentoFinal: null, temAssinatura: false, cancelaEm: '2026-12-20', cobrancas: [] })
  })
  it('404 e 422', async () => {
    estado.admin = fakeAdmin(() => ({ data: null, error: null })).admin
    expect((await DETALHE(req('http://x'), ctx(CID))).status).toBe(404)
    expect((await DETALHE(req('http://x'), ctx('x'))).status).toBe(404)
  })
})

describe('PATCH /api/admin/clinicas/[id]', () => {
  function monta(clinica: Record<string, unknown> | null, plano?: Record<string, unknown> | null, pagamentos: Record<string, unknown>[] = []) {
    const base = clinica && { id: CID, status: 'ativa', trial_ends_at: null, plan_id: null, plans: null, ...clinica }
    estado.ordem = []
    const f = fakeAdmin((q) => {
      const op = q.calls.find((c) => ['update', 'insert', 'upsert'].includes(c[0]))?.[0]
      if (op) estado.ordem.push(`${q.table}.${op}`)
      // update com select (gravações condicionais da cobrança) devolve a linha gravada
      if (q.table === 'clinics') return { data: op === 'update' ? [{ id: CID }] : base, error: null }
      if (q.table === 'plans') return { data: plano ?? null, error: null }
      if (q.table === 'subscription_payments' && q.calls[0]?.[0] === 'select') return { data: pagamentos, error: null }
      return { data: null, error: null }
    })
    estado.admin = f.admin
    return f
  }
  /** Asaas falso: registra cada chamada em `estado.ordem`; `falha` faz o método lançar. */
  function asaas(falha: Record<string, Error> = {}, cobrancas: unknown[] = []) {
    const chamadas: [string, ...unknown[]][] = []
    const metodo = (nome: string, volta: unknown = undefined) => async (...args: unknown[]) => {
      estado.ordem.push(`asaas.${nome}`)
      chamadas.push([nome, ...args])
      if (falha[nome]) throw falha[nome]
      return volta
    }
    estado.asaas = {
      clientePorReferencia: metodo('clientePorReferencia', { id: 'cus_1' }),
      criarCliente: metodo('criarCliente', { id: 'cus_1' }),
      assinaturaAtivaDoCliente: metodo('assinaturaAtivaDoCliente', null),
      criarAssinatura: metodo('criarAssinatura', { id: 'sub_novo' }),
      atualizarAssinatura: metodo('atualizarAssinatura'),
      removerAssinatura: metodo('removerAssinatura'),
      atualizarVencimentoCobranca: metodo('atualizarVencimentoCobranca'),
      atualizarValorCobranca: metodo('atualizarValorCobranca'),
      cobrancasDaAssinatura: metodo('cobrancasDaAssinatura', cobrancas),
    }
    return chamadas
  }
  const updates = (f: ReturnType<typeof monta>) => grava(f.queries, 'clinics', 'update').map((q) => fn(q, 'update'))
  const acoes = (f: ReturnType<typeof monta>) => grava(f.queries, 'admin_audit_log', 'insert').map((q) => fn(q, 'insert')?.action)
  const indisponivel = () => new AsaasAssinaturaError('unavailable', 'fora do ar')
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
      expect(update(f)).toEqual({ status: 'ativa', manual_suspension: false, cancelled_at: null, delete_after: null, cancel_at: null })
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

  describe('ligadas ao Asaas', () => {
    const comAssinatura = { asaas_subscription_id: 'sub_1', plans: { id: 'antigo', name: 'Antigo', price_cents: 9990 } }

    it('plano com assinatura: troca o valor no Asaas antes de gravar o plano', async () => {
      const f = monta(comAssinatura, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      const chamadas = asaas()
      expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(200)
      expect(chamadas).toEqual([['atualizarAssinatura', 'sub_1', { valorCentavos: 19990 }], ['cobrancasDaAssinatura', 'sub_1']])
      expect(estado.ordem.indexOf('asaas.atualizarAssinatura')).toBeLessThan(estado.ordem.indexOf('clinics.update'))
      expect(updates(f)).toEqual([{ plan_id: PID }])
    })
    it('plano em teste com a 1ª fatura já gerada: a fatura passa ao preço novo no Asaas e no banco antes do plano', async () => {
      const f = monta({ ...comAssinatura, status: 'em_teste' }, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      const chamadas = asaas({}, [{
        asaasId: 'pay_1', vencimento: '2026-12-05', valorCentavos: 9990, status: 'PENDING', link: null, pagaEm: null, excluida: false,
      }])
      expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(200)
      expect(chamadas).toContainEqual(['atualizarValorCobranca', 'pay_1', 19990])
      const up = grava(f.queries, 'subscription_payments', 'upsert')
      expect(fn(up[0], 'upsert')).toEqual([expect.objectContaining({ asaas_payment_id: 'pay_1', value_cents: 19990 })])
      expect(estado.ordem.indexOf('subscription_payments.upsert')).toBeLessThan(estado.ordem.indexOf('clinics.update'))
      expect(updates(f)).toEqual([{ plan_id: PID }])
    })
    it('plano: erro do Asaas → 502 e o plano não muda', async () => {
      const f = monta(comAssinatura, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      asaas({ atualizarAssinatura: indisponivel() })
      const r = await patch({ acao: 'plano', planoId: PID })
      expect(r.status).toBe(502)
      expect(await r.json()).toEqual({ error: 'Asaas: fora do ar' })
      expect(updates(f)).toEqual([])
      expect(acoes(f)).toEqual([])
    })
    it('plano sem assinatura não fala com o Asaas', async () => {
      const f = monta({}, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      const chamadas = asaas()
      expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(200)
      expect(chamadas).toEqual([])
      expect(updates(f)).toEqual([{ plan_id: PID }])
    })
    it('plano gratuito com assinatura: remove no Asaas, grava o plano e libera a clínica em teste', async () => {
      const f = monta({ ...comAssinatura, status: 'em_teste' }, { id: PID, name: 'Grátis', active: true, price_cents: 0 })
      const chamadas = asaas()
      expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(200)
      expect(chamadas).toEqual([['removerAssinatura', 'sub_1']])
      expect(updates(f)).toEqual([{ asaas_subscription_id: null }, { plan_id: PID }, { status: 'ativa' }])
      expect(acoes(f)).toEqual(['clinica.plano', 'clinica.situacao'])
    })
    it('plano gratuito: atrasada e suspensa pela cobrança viram ativa; suspensa manual e ativa não mudam', async () => {
      for (const [clinica, esperado] of [
        [{ status: 'atrasada' }, [{ plan_id: PID }, { status: 'ativa' }]],
        [{ status: 'suspensa', manual_suspension: false }, [{ plan_id: PID }, { status: 'ativa' }]],
        [{ status: 'suspensa', manual_suspension: true }, [{ plan_id: PID }]],
        [{ status: 'ativa' }, [{ plan_id: PID }]],
        [{ status: 'cancelada' }, [{ plan_id: PID }]],
      ] as const) {
        const f = monta(clinica, { id: PID, name: 'Grátis', active: true, price_cents: 0 })
        asaas()
        expect((await patch({ acao: 'plano', planoId: PID })).status).toBe(200)
        expect(updates(f)).toEqual(esperado)
      }
    })

    it('teste com assinatura: muda o vencimento no Asaas antes de gravar o fim do teste', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-12-05', asaas_subscription_id: 'sub_1' })
      const chamadas = asaas()
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(200)
      expect(chamadas).toEqual([['atualizarAssinatura', 'sub_1', { proximoVencimento: '2026-12-20' }], ['cobrancasDaAssinatura', 'sub_1']])
      expect(estado.ordem.indexOf('asaas.atualizarAssinatura')).toBeLessThan(estado.ordem.indexOf('clinics.update'))
      expect(updates(f)).toEqual([{ trial_ends_at: '2026-12-20' }])
    })
    const fatura = (over: Record<string, unknown> = {}) => ({
      asaasId: 'pay_1', vencimento: '2026-12-05', valorCentavos: 9990, status: 'PENDING', link: null, pagaEm: null, excluida: false, ...over,
    })
    it('teste com a 1ª fatura já gerada: move a fatura no Asaas e grava o vencimento novo antes do fim do teste', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-12-05', asaas_subscription_id: 'sub_1' })
      const chamadas = asaas({}, [fatura()])
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(200)
      expect(chamadas).toContainEqual(['atualizarVencimentoCobranca', 'pay_1', '2026-12-20'])
      const up = grava(f.queries, 'subscription_payments', 'upsert')
      expect(fn(up[0], 'upsert')).toEqual([expect.objectContaining({ asaas_payment_id: 'pay_1', due_date: '2026-12-20', status: 'PENDING' })])
      expect(estado.ordem.indexOf('asaas.atualizarVencimentoCobranca')).toBeLessThan(estado.ordem.indexOf('subscription_payments.upsert'))
      expect(estado.ordem.indexOf('subscription_payments.upsert')).toBeLessThan(estado.ordem.indexOf('clinics.update'))
      expect(updates(f)).toEqual([{ trial_ends_at: '2026-12-20' }])
    })
    it('teste: erro do Asaas ao mover a fatura → 502 sem gravar', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-12-05', asaas_subscription_id: 'sub_1' })
      asaas({ atualizarVencimentoCobranca: indisponivel() }, [fatura()])
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(502)
      expect(updates(f)).toEqual([])
      expect(grava(f.queries, 'subscription_payments', 'upsert')).toEqual([])
      expect(acoes(f)).toEqual([])
    })
    it('teste numa suspensa pela cobrança sem nenhum pagamento: move a fatura vencida e volta a em_teste', async () => {
      const f = monta({ status: 'suspensa', manual_suspension: false, trial_ends_at: '2026-11-20', asaas_subscription_id: 'sub_1' })
      const chamadas = asaas({}, [fatura({ vencimento: '2026-11-20', status: 'OVERDUE' })])
      const r = await patch({ acao: 'teste', ate: '2026-12-20' })
      expect(r.status).toBe(200)
      expect(chamadas).toContainEqual(['atualizarVencimentoCobranca', 'pay_1', '2026-12-20'])
      expect(updates(f)).toEqual([{ trial_ends_at: '2026-12-20', status: 'em_teste' }])
      expect(evento(f)).toMatchObject({ tipo: 'teste', detalhe: { de: '2026-11-20', para: '2026-12-20', situacao: { de: 'suspensa', para: 'em_teste' } } })
      expect(auditoria(f)).toMatchObject({ action: 'clinica.teste' })
    })
    it('teste numa suspensa sem assinatura (e sem suspensão manual): volta a em_teste sem falar com o Asaas', async () => {
      const f = monta({ status: 'suspensa', manual_suspension: false, trial_ends_at: '2026-11-20' })
      const chamadas = asaas()
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(200)
      expect(chamadas).toEqual([])
      expect(updates(f)).toEqual([{ trial_ends_at: '2026-12-20', status: 'em_teste' }])
    })
    it('teste: 409 em suspensa manual ou suspensa que já pagou, sem falar com o Asaas', async () => {
      let f = monta({ status: 'suspensa', manual_suspension: true, asaas_subscription_id: 'sub_1' })
      let chamadas = asaas()
      let r = await patch({ acao: 'teste', ate: '2026-12-20' })
      expect(r.status).toBe(409)
      expect(await r.json()).toEqual({ error: 'A clínica não está em teste.' })
      expect(chamadas).toEqual([])
      expect(updates(f)).toEqual([])
      f = monta({ status: 'suspensa', manual_suspension: false, asaas_subscription_id: 'sub_1' }, null, [
        { asaas_payment_id: 'pay_0', due_date: '2026-09-10', value_cents: 9990, status: 'RECEIVED', invoice_url: null, paid_at: '2026-09-10', deleted: false },
      ])
      chamadas = asaas()
      r = await patch({ acao: 'teste', ate: '2026-12-20' })
      expect(r.status).toBe(409)
      expect((await r.json()).error).toContain('já pagou')
      expect(chamadas).toEqual([])
      expect(updates(f)).toEqual([])
      // pagamento de uma assinatura anterior também conta: a checagem lê todas as faturas da clínica
      const leituras = f.queries.filter((q) => q.table === 'subscription_payments' && q.calls.some((c) => c[0] === 'select'))
      expect(leituras.length).toBeGreaterThan(0)
      expect(leituras.every((q) => !q.calls.some((c) => c[0] === 'eq' && c[1] === 'asaas_subscription_id'))).toBe(true)
    })
    it('teste: erro do Asaas → 502 sem gravar', async () => {
      const f = monta({ status: 'em_teste', trial_ends_at: '2026-12-05', asaas_subscription_id: 'sub_1' })
      asaas({ atualizarAssinatura: indisponivel() })
      expect((await patch({ acao: 'teste', ate: '2026-12-20' })).status).toBe(502)
      expect(updates(f)).toEqual([])
    })

    it('cancelar com assinatura: remove no Asaas antes e limpa a assinatura junto', async () => {
      const f = monta({ status: 'ativa', asaas_subscription_id: 'sub_1' })
      const chamadas = asaas()
      expect((await patch({ acao: 'cancelar' })).status).toBe(200)
      expect(chamadas).toEqual([['removerAssinatura', 'sub_1']])
      expect(estado.ordem[0]).toBe('asaas.removerAssinatura')
      expect(updates(f)).toEqual([{ status: 'cancelada', cancelled_at: '2026-12-01T15:00:00.000Z', delete_after: '2027-03-01', asaas_subscription_id: null }])
      // as em aberto da assinatura removida ficam excluídas (as pagas nunca)
      const sp = grava(f.queries, 'subscription_payments', 'update')
      expect(sp).toHaveLength(1)
      expect(sp[0].calls).toContainEqual(['eq', 'asaas_subscription_id', 'sub_1'])
    })
    it('cancelar: assinatura já removida no Asaas (404) é aceita', async () => {
      const f = monta({ status: 'ativa', asaas_subscription_id: 'sub_1' })
      asaas({ removerAssinatura: new AsaasAssinaturaError('not_found') })
      expect((await patch({ acao: 'cancelar' })).status).toBe(200)
      expect(updates(f)[0]).toMatchObject({ status: 'cancelada', asaas_subscription_id: null })
    })
    it('cancelar: outro erro do Asaas → 502 sem gravar', async () => {
      const f = monta({ status: 'ativa', asaas_subscription_id: 'sub_1' })
      asaas({ removerAssinatura: new AsaasAssinaturaError('timeout') })
      const r = await patch({ acao: 'cancelar' })
      expect(r.status).toBe(502)
      expect(await r.json()).toEqual({ error: 'Não foi possível falar com o Asaas. Tente de novo.' })
      expect(updates(f)).toEqual([])
      expect(acoes(f)).toEqual([])
    })

    it('reativar: 409 quando a situação segue a cobrança (assinatura e atrasada ou suspensa sem suspensão manual)', async () => {
      for (const clinica of [
        { status: 'atrasada', asaas_subscription_id: 'sub_1' },
        { status: 'suspensa', manual_suspension: false, asaas_subscription_id: 'sub_1' },
      ]) {
        const f = monta(clinica)
        const r = await patch({ acao: 'reativar' })
        expect(r.status).toBe(409)
        expect(await r.json()).toEqual({ error: 'A situação desta clínica segue a cobrança: use "Estender teste" ou aguarde o pagamento.' })
        expect(updates(f)).toEqual([])
      }
    })
    it('reativar: suspensão manual com assinatura continua liberada', async () => {
      const f = monta({ status: 'suspensa', manual_suspension: true, asaas_subscription_id: 'sub_1' })
      expect((await patch({ acao: 'reativar' })).status).toBe(200)
      expect(updates(f)).toEqual([{ status: 'ativa', manual_suspension: false, cancelled_at: null, delete_after: null }])
    })

    it('plano pago numa clínica sem assinatura e fora do teste: grava e avisa para gerar a assinatura', async () => {
      const f = monta({ status: 'ativa', plans: { name: 'Grátis' } }, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      asaas()
      const r = await patch({ acao: 'plano', planoId: PID })
      expect(r.status).toBe(200)
      expect(await r.json()).toEqual({ ok: true, aviso: 'Plano trocado. A clínica está sem assinatura: use "Gerar assinatura".' })
      expect(updates(f)).toEqual([{ plan_id: PID }])
    })
    it('plano pago sem assinatura em teste (a rotina liga a cobrança) ou com assinatura: sem aviso', async () => {
      monta({ status: 'em_teste' }, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      asaas()
      expect(await (await patch({ acao: 'plano', planoId: PID })).json()).toEqual({ ok: true })
      monta(comAssinatura, { id: PID, name: 'Pro', active: true, price_cents: 19990 })
      asaas()
      expect(await (await patch({ acao: 'plano', planoId: PID })).json()).toEqual({ ok: true })
    })

    it('reativar uma suspensa não mexe no cancelamento agendado pela clínica (só a cancelada o perde)', async () => {
      const f = monta({ status: 'suspensa', cancel_at: '2026-12-20' })
      expect((await patch({ acao: 'reativar' })).status).toBe(200)
      expect(updates(f)).toEqual([{ status: 'ativa', manual_suspension: false, cancelled_at: null, delete_after: null }])
    })

    describe('assinatura', () => {
      const pronta = {
        status: 'ativa', name: 'Clínica Sol', phone: null, cancel_at: null, grace_days: 10, manual_suspension: false, signup_pending: false,
        billing_document: '52998224725', billing_email: 'cobranca@exemplo.com', billing_method: 'pix_boleto',
        asaas_customer_id: null, asaas_subscription_id: null, plans: { id: PID, name: 'Pro', price_cents: 9990 },
      }
      it('gera a assinatura com o vencimento escolhido e audita', async () => {
        const f = monta(pronta)
        const chamadas = asaas()
        const r = await patch({ acao: 'assinatura', vencimento: '2026-12-10' })
        expect(r.status).toBe(200)
        expect(await r.json()).toEqual({ ok: true })
        expect(chamadas.find((c) => c[0] === 'criarAssinatura')?.[1]).toMatchObject({ clienteId: 'cus_1', valorCentavos: 9990, proximoVencimento: '2026-12-10', forma: 'pix_boleto' })
        expect(acoes(f)).toContain('cobranca.assinatura')
        const aud = grava(f.queries, 'admin_audit_log', 'insert').map((q) => fn(q, 'insert')).find((a) => a?.action === 'cobranca.assinatura')
        expect(aud).toMatchObject({ admin_user_id: 'adm-1', clinic_id: CID, details: { vencimento: '2026-12-10' } })
      })
      it('422 com data passada ou inválida, sem falar com o Asaas', async () => {
        const f = monta(pronta)
        const chamadas = asaas()
        const r = await patch({ acao: 'assinatura', vencimento: '2026-11-30' })
        expect(r.status).toBe(422)
        expect(await r.json()).toEqual({ error: 'A data não pode ser anterior a hoje.' })
        expect((await patch({ acao: 'assinatura', vencimento: '2026-02-30' })).status).toBe(422)
        expect((await patch({ acao: 'assinatura' })).status).toBe(422)
        expect(chamadas).toEqual([])
        expect(updates(f)).toEqual([])
      })
      it('repassa o erro do serviço (já tem assinatura → 409; Asaas → 502)', async () => {
        monta({ ...pronta, asaas_subscription_id: 'sub_1' })
        asaas()
        const r = await patch({ acao: 'assinatura', vencimento: '2026-12-10' })
        expect(r.status).toBe(409)
        expect(await r.json()).toEqual({ error: 'A clínica já tem assinatura.' })
        const f = monta(pronta)
        asaas({ clientePorReferencia: indisponivel() })
        expect((await patch({ acao: 'assinatura', vencimento: '2026-12-10' })).status).toBe(502)
        expect(acoes(f)).toEqual([])
      })
    })

    describe('atualizar', () => {
      it('lê as cobranças no Asaas e audita', async () => {
        const f = monta({ status: 'ativa', asaas_subscription_id: 'sub_1', grace_days: 10, manual_suspension: false })
        const chamadas = asaas()
        expect((await patch({ acao: 'atualizar' })).status).toBe(200)
        expect(chamadas).toEqual([['cobrancasDaAssinatura', 'sub_1']])
        expect(acoes(f)).toEqual(['cobranca.atualizar'])
      })
      it('erro do Asaas → 502 sem auditar', async () => {
        const f = monta({ status: 'ativa', asaas_subscription_id: 'sub_1' })
        asaas({ cobrancasDaAssinatura: indisponivel() })
        const r = await patch({ acao: 'atualizar' })
        expect(r.status).toBe(502)
        expect(await r.json()).toEqual({ error: 'Asaas: fora do ar' })
        expect(acoes(f)).toEqual([])
      })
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
