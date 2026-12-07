import { describe, it, expect } from 'vitest'
import { montarInicio, separarTratamento, listarParcelas, podeMarcarPortal } from '@/lib/portal/visao'
import type { ConsultaPortal, ParcelaPortal, TratamentoPortal } from '@/lib/portal/repo'
import { PORTAL_CONFIG_PADRAO } from '@/lib/portal/config'

const AGORA = new Date('2026-12-07T15:00:00Z')
const TZ = 'America/Sao_Paulo'
const config = { ...PORTAL_CONFIG_PADRAO, enabled: true }

function consulta(id: string, start: string, status: string): ConsultaPortal {
  return { id, start_time: start, end_time: start, status, procedure: null, professional_id: 'p', professional_name: 'Anne', source: null }
}
function parcela(id: string, due: string | null, status: string, over: Partial<ParcelaPortal> = {}): ParcelaPortal {
  return { id, amount: 100, due_date: due, status, installment_number: null, installment_count: null, description: null, invoice_url: 'https://pagar.exemplo/x', ...over } as ParcelaPortal
}
function trat(id: string, status: TratamentoPortal['status'], executado_em: string | null = null): TratamentoPortal {
  return { id, procedure: `Proc ${id}`, status, executado_em }
}
const base = { consultas: [], parcelas: [], tratamentos: [], orcamento: null, agora: AGORA, config, tz: TZ, somenteLeitura: false, idsTiposAtivos: new Set(['t']) }

describe('montarInicio', () => {
  it('proxima ignora canceladas e passadas', () => {
    const r = montarInicio({
      ...base,
      consultas: [
        consulta('passada', '2026-12-01T13:00:00Z', 'scheduled'),
        consulta('cancelada', '2026-12-08T13:00:00Z', 'cancelled'),
        consulta('ok', '2026-12-10T17:30:00Z', 'confirmed'),
        consulta('depois', '2026-12-20T17:30:00Z', 'scheduled'),
      ],
    })
    expect(r.proxima?.id).toBe('ok')
  })
  it('proxima nula sem consulta futura valida', () => {
    expect(montarInicio({ ...base, consultas: [consulta('c', '2026-12-08T13:00:00Z', 'completed')] }).proxima).toBeNull()
  })
  it('parcelaDestaque prefere a atrasada mais antiga', () => {
    const r = montarInicio({
      ...base,
      parcelas: [parcela('futura', '2026-12-15', 'pending'), parcela('atrasada', '2026-12-01', 'pending'), parcela('velha', '2026-11-20', 'overdue')],
    })
    expect(r.parcelaDestaque?.id).toBe('velha')
    expect(r.emAberto).toBe(3)
  })
  it('sem atrasada usa a pendente de vencimento mais proximo; sem abertas, null', () => {
    const r = montarInicio({ ...base, parcelas: [parcela('b', '2026-12-30', 'pending'), parcela('a', '2026-12-10', 'pending'), parcela('p', '2026-11-01', 'paid')] })
    expect(r.parcelaDestaque?.id).toBe('a')
    expect(montarInicio({ ...base, parcelas: [parcela('p', '2026-11-01', 'paid')] }).parcelaDestaque).toBeNull()
  })
  it('vencimento de hoje nao e atraso (data no fuso da clinica)', () => {
    const r = montarInicio({ ...base, agora: new Date('2026-12-08T01:00:00Z'), parcelas: [parcela('hoje', '2026-12-07', 'pending'), parcela('ontem', '2026-12-06', 'pending')] })
    expect(r.parcelaDestaque?.id).toBe('ontem')
  })
  it('tratamento conta feitos sobre total sem cancelados', () => {
    const r = montarInicio({ ...base, tratamentos: [trat('1', 'completed'), trat('2', 'in_progress'), trat('3', 'planned'), trat('4', 'cancelled')] })
    expect(r.tratamento).toEqual({ feitos: 1, total: 3 })
  })
  it('podeMarcar exige booking_enabled e tipos liberados', () => {
    expect(montarInicio({ ...base, config: { ...config, booking_enabled: true, tipos_liberados: [] } }).podeMarcar).toBe(false)
    expect(montarInicio({ ...base, config: { ...config, booking_enabled: false, tipos_liberados: ['t'] } }).podeMarcar).toBe(false)
    expect(montarInicio({ ...base, config: { ...config, booking_enabled: true, tipos_liberados: ['t'] } }).podeMarcar).toBe(true)
  })
  it('podeMarcar é false em sessão somente leitura', () => {
    const cfg = { ...config, booking_enabled: true, tipos_liberados: ['t'] }
    expect(montarInicio({ ...base, config: cfg, somenteLeitura: true }).podeMarcar).toBe(false)
  })
  it('podeMarcar ignora tipos liberados que não estão mais ativos', () => {
    const cfg = { ...config, booking_enabled: true, tipos_liberados: ['velho'] }
    expect(montarInicio({ ...base, config: cfg }).podeMarcar).toBe(false)
    expect(montarInicio({ ...base, config: { ...cfg, tipos_liberados: ['velho', 't'] } }).podeMarcar).toBe(true)
  })
  it('podeMarcarPortal é a mesma regra usada em Consultas', () => {
    const cfg = { ...config, booking_enabled: true, tipos_liberados: ['t'] }
    expect(podeMarcarPortal(cfg, false, new Set(['t']))).toBe(true)
    expect(podeMarcarPortal(cfg, true, new Set(['t']))).toBe(false)
    expect(podeMarcarPortal(cfg, false, new Set())).toBe(false)
  })
  it('orcamentoToken vem do orcamento', () => {
    expect(montarInicio({ ...base, orcamento: { token: 'tok' } }).orcamentoToken).toBe('tok')
    expect(montarInicio(base).orcamentoToken).toBeNull()
  })
})

describe('separarTratamento', () => {
  it('cancelados fora, in_progress em falta, feitos por data desc', () => {
    const r = separarTratamento([
      trat('a', 'completed', '2026-01-10'), trat('b', 'in_progress'), trat('c', 'cancelled'),
      trat('d', 'completed', '2026-03-10'), trat('e', 'planned'),
    ])
    expect(r.falta.map((t) => t.id)).toEqual(['b', 'e'])
    expect(r.feito.map((t) => t.id)).toEqual(['d', 'a'])
  })
})

describe('listarParcelas', () => {
  const hoje = '2026-12-07'
  it('pagavel so com invoice_url e em aberto', () => {
    const r = listarParcelas([
      parcela('sem', '2026-12-10', 'pending', { invoice_url: null }),
      parcela('com', '2026-12-11', 'pending'),
      parcela('paga', '2026-11-01', 'paid'),
    ], hoje)
    const por = Object.fromEntries(r.map((p) => [p.id, p]))
    expect(por.sem.pagavel).toBe(false)
    expect(por.com.pagavel).toBe(true)
    expect(por.paga.pagavel).toBe(false)
    expect(por.paga.situacao).toBe('paga')
  })
  it('exclui canceladas e estornadas, abertas primeiro por vencimento, depois pagas desc', () => {
    const r = listarParcelas([
      parcela('pg1', '2026-10-01', 'paid'), parcela('pg2', '2026-11-01', 'paid'),
      parcela('x', '2026-12-01', 'cancelled'), parcela('y', '2026-12-01', 'refunded'),
      parcela('b', '2026-12-20', 'pending'), parcela('a', '2026-12-01', 'pending'),
    ], hoje)
    expect(r.map((p) => p.id)).toEqual(['a', 'b', 'pg2', 'pg1'])
    expect(r[0].situacao).toBe('atrasada')
    expect(r[1].situacao).toBe('pendente')
  })
  it('rotulo usa Parcela n/m ou a descricao', () => {
    const r = listarParcelas([
      parcela('p', '2026-12-10', 'pending', { installment_number: 3, installment_count: 6 }),
      parcela('d', '2026-12-11', 'pending', { description: 'Limpeza' }),
      parcela('n', '2026-12-12', 'pending'),
    ], hoje)
    expect(r.map((p) => p.rotulo)).toEqual(['Parcela 3/6', 'Limpeza', 'Pagamento'])
  })
})
