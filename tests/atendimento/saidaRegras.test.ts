import { describe, it, expect } from 'vitest'
import {
  procedimentosParaCobrar,
  tratamentosConvenio,
  parcelasDaSaida,
  totalJaCobradoCents,
  dadosFaltando,
  marcaPagamento,
  type TratamentoHoje,
} from '@/lib/atendimento/saidaRegras'
import type { Payment } from '@/types'

const trat = (o: Partial<TratamentoHoje>): TratamentoHoje => ({
  id: 't1', procedure: 'Limpeza', value: 100, insurance_plan_id: undefined,
  status: 'completed', completed_at: '2026-12-03T10:00:00Z', ...o,
} as TratamentoHoje)

const pg = (o: Partial<Payment>): Payment => ({
  id: 'p', clinic_id: 'c', patient_id: 'x', amount: 100, status: 'pending',
  charge_kind: 'manual', created_at: '2026-12-01', ...o,
} as Payment)

const HOJE = '2026-12-03'

describe('procedimentosParaCobrar', () => {
  const hoje = [
    trat({ id: 'a', value: 150.5 }),
    trat({ id: 'b', insurance_plan_id: 'conv' }),
  ]
  it('marca particulares e deixa convênio fora', () => {
    const r = procedimentosParaCobrar(hoje, false, false)
    expect(r).toEqual([{ id: 'a', procedure: 'Limpeza', valueCents: 15050, marcado: true }])
  })
  it('desmarca com orçamento aprovado', () => {
    expect(procedimentosParaCobrar(hoje, true, false)[0].marcado).toBe(false)
  })
  it('desmarca se já cobrado', () => {
    expect(procedimentosParaCobrar(hoje, false, true)[0].marcado).toBe(false)
  })
})

describe('tratamentosConvenio', () => {
  it('só convênio', () => {
    expect(tratamentosConvenio([trat({ id: 'a' }), trat({ id: 'b', insurance_plan_id: 'c' })]).map(t => t.id)).toEqual(['b'])
  })
})

describe('parcelasDaSaida', () => {
  it('inclui atrasada e de hoje, exclui amanhã, pagas e sem vencimento', () => {
    const r = parcelasDaSaida([
      pg({ id: 'hoje', due_date: '2026-12-03' }),
      pg({ id: 'atras', status: 'overdue', due_date: '2026-11-01' }),
      pg({ id: 'amanha', due_date: '2026-12-04' }),
      pg({ id: 'paga', status: 'paid', due_date: '2026-11-01' }),
      pg({ id: 'sem' }),
    ], HOJE)
    expect(r.map(p => p.id)).toEqual(['atras', 'hoje'])
  })
})

describe('totalJaCobradoCents', () => {
  it('ignora cancelados e estornados', () => {
    expect(totalJaCobradoCents([
      pg({ amount: 10.5 }), pg({ status: 'paid', amount: 20 }),
      pg({ status: 'cancelled', amount: 99 }), pg({ status: 'refunded', amount: 99 }),
    ])).toBe(3050)
  })
})

describe('dadosFaltando', () => {
  it('sem telefone e cpf', () => {
    expect(dadosFaltando({ phone: '', whatsapp: undefined, cpf: undefined })).toEqual(['telefone', 'cpf'])
  })
  it('completo', () => {
    expect(dadosFaltando({ phone: '1', whatsapp: undefined, cpf: '2' })).toEqual([])
    expect(dadosFaltando({ phone: '', whatsapp: '9', cpf: '2' })).toEqual([])
  })
})

describe('marcaPagamento', () => {
  it('vazio', () => expect(marcaPagamento([], HOJE)).toBeNull())
  it('carnê com 1ª paga e 2ª futura', () => {
    expect(marcaPagamento([
      pg({ status: 'paid', due_date: '2026-12-03' }), pg({ due_date: '2027-01-03' }),
    ], HOJE)).toBe('pago')
  })
  it('vencida pendente', () => {
    expect(marcaPagamento([pg({ due_date: '2026-12-01' })], HOJE)).toBe('a_receber')
  })
  it('só canceladas', () => {
    expect(marcaPagamento([pg({ status: 'cancelled' })], HOJE)).toBeNull()
  })
})
