import { describe, it, expect } from 'vitest'
import { fakeAdmin, type Query } from '../fakeSupabase'
import { createPortalDeps } from '@/lib/portal/repo'
import { resolverPagamento } from '@/lib/portal/pagamento'
import { assinarSessao } from '@/lib/portal/sessao'
import { depsFalsas, linkFalso, SEGREDO, TOKEN } from './fakeDeps'

type Linha = Record<string, unknown>

// Semeia duas clínicas: A e B são pacientes da clínica c1; C é da clínica c2.
const T = '2026-12-10T17:00:00Z'
const dados: Record<string, Linha[]> = {
  appointments: ['A', 'B', 'C'].map((p) => ({
    id: `ap-${p}`, clinic_id: p === 'C' ? 'c2' : 'c1', patient_id: p, professional_id: 'pr', start_time: T, end_time: T,
    status: 'scheduled', procedure: 'x', source: null, professionals: { name: 'Anne' },
  })),
  treatments: ['A', 'B', 'C'].map((p) => ({
    id: `tr-${p}`, clinic_id: p === 'C' ? 'c2' : 'c1', patient_id: p, procedure: 'x', status: 'completed', completed_at: '2026-01-01', date: '2026-01-01',
  })),
  payments: ['A', 'B', 'C'].map((p) => ({
    id: `pg-${p}`, clinic_id: p === 'C' ? 'c2' : 'c1', patient_id: p, amount: 10, due_date: '2026-12-20', status: 'pending',
    installment_number: null, installment_count: null, description: null, invoice_url: `https://pagar/${p}`,
  })),
  budgets: ['A', 'B', 'C'].map((p) => ({ id: `bu-${p}`, clinic_id: p === 'C' ? 'c2' : 'c1', patient_id: p, status: 'sent', created_at: T })),
  budget_links: ['A', 'B', 'C'].map((p) => ({ id: `bl-${p}`, budget_id: `bu-${p}`, clinic_id: p === 'C' ? 'c2' : 'c1', token: `tok-${p}`, revoked_at: null })),
}

/** Aplica eq/in/is do encadeamento sobre as linhas semeadas (o resto — select, order, gte — não filtra). */
function resolve(q: Query) {
  let rows = dados[q.table] ?? []
  for (const [op, col, val] of q.calls) {
    if (op === 'eq') rows = rows.filter((r) => r[col as string] === val)
    if (op === 'in') rows = rows.filter((r) => (val as unknown[]).includes(r[col as string]))
    if (op === 'is') rows = rows.filter((r) => (r[col as string] ?? null) === val)
  }
  return { data: rows, error: null }
}

function deps() {
  const { admin, queries } = fakeAdmin(resolve)
  return { deps: createPortalDeps(admin), queries }
}

describe('isolamento das leituras do portal', () => {
  it('consultas devolve só as do paciente A', async () => {
    const r = await deps().deps.consultas('c1', 'A', new Date('2025-12-01T00:00:00Z'))
    expect(r.map((c) => c.id)).toEqual(['ap-A'])
    expect(r[0].professional_name).toBe('Anne')
    dados.appointments[0].professionals = { name: 'ANNE SILVA' }
    expect((await deps().deps.consultas('c1', 'A', new Date()))[0].professional_name).toBe('Anne Silva')
    expect(r[0]).not.toHaveProperty('notes')
  })
  it('tratamentos devolve só os de A, sem valor', async () => {
    const r = await deps().deps.tratamentos('c1', 'A')
    expect(r.map((t) => t.id)).toEqual(['tr-A'])
    expect(r[0]).not.toHaveProperty('value')
    expect(r[0].executado_em).toBe('2026-01-01')
  })
  it('parcelas devolve só as de A', async () => {
    const r = await deps().deps.parcelas('c1', 'A')
    expect(r.map((p) => p.id)).toEqual(['pg-A'])
  })
  it('orcamentoPendente devolve só o link de A', async () => {
    expect(await deps().deps.orcamentoPendente('c1', 'A')).toEqual({ token: 'tok-A' })
    expect(await deps().deps.orcamentoPendente('c2', 'A')).toBeNull()
  })
  it('toda consulta ao banco filtra por clinic_id e patient_id', async () => {
    const { deps: d, queries } = deps()
    await d.consultas('c1', 'A', new Date())
    await d.tratamentos('c1', 'A')
    await d.parcelas('c1', 'A')
    await d.orcamentoPendente('c1', 'A')
    for (const q of queries) {
      const cols = q.calls.filter((c) => c[0] === 'eq').map((c) => c[1])
      expect(cols, q.table).toContain('clinic_id')
      if (q.table !== 'budget_links') expect(cols, q.table).toContain('patient_id')
    }
  })
})

describe('resolverPagamento', () => {
  const agora = new Date('2026-12-07T15:00:00Z')
  function cenario() {
    const { deps: leituras } = deps()
    const { deps: base, eventos } = depsFalsas(linkFalso({ clinic_id: 'c1', patient_id: 'A' }))
    const d = { ...base, parcelas: leituras.parcelas }
    const cookie = assinarSessao({ l: 'link-1', v: 1, e: agora.getTime() + 1e9 }, SEGREDO)
    return { d, cookie, eventos }
  }
  it('parcela de A com sessão de A: 302 para a fatura e registra evento', async () => {
    const { d, cookie, eventos } = cenario()
    const r = await resolverPagamento(TOKEN, 'pg-A', cookie, agora, d, SEGREDO)
    expect(r).toEqual({ status: 302, url: 'https://pagar/A' })
    expect(eventos.map((e) => e.kind)).toEqual(['abriu_pagamento'])
  })
  it('parcela de B com sessão de A: 404 e sem evento', async () => {
    const { d, cookie, eventos } = cenario()
    expect(await resolverPagamento(TOKEN, 'pg-B', cookie, agora, d, SEGREDO)).toEqual({ status: 404 })
    expect(await resolverPagamento(TOKEN, 'pg-C', cookie, agora, d, SEGREDO)).toEqual({ status: 404 })
    expect(eventos).toEqual([])
  })
  it('parcela cancelada ou estornada com fatura: 404 e sem evento', async () => {
    for (const status of ['cancelled', 'refunded', 'paid']) {
      dados.payments.push({ id: `x-${status}`, clinic_id: 'c1', patient_id: 'A', amount: 1, due_date: '2026-12-20', status, invoice_url: 'https://pagar/x' })
      const { d, cookie, eventos } = cenario()
      expect(await resolverPagamento(TOKEN, `x-${status}`, cookie, agora, d, SEGREDO), status).toEqual({ status: 404 })
      expect(eventos).toEqual([])
    }
  })
  it('falha ao registrar o evento não impede o redirecionamento', async () => {
    const { d, cookie } = cenario()
    d.registrarEvento.mockRejectedValueOnce(new Error('banco fora'))
    expect(await resolverPagamento(TOKEN, 'pg-A', cookie, agora, d, SEGREDO)).toEqual({ status: 302, url: 'https://pagar/A' })
  })
  it('sem sessão: 404', async () => {
    const { d } = cenario()
    expect(await resolverPagamento(TOKEN, 'pg-A', undefined, agora, d, SEGREDO)).toEqual({ status: 404 })
  })
})
