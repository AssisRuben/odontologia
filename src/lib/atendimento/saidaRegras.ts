import type { Treatment, Payment, Patient } from '@/types'
import { toCents } from '@/lib/payments/money'

export type TratamentoHoje = Pick<
  Treatment,
  'id' | 'procedure' | 'value' | 'insurance_plan_id' | 'insurance_procedure_id' | 'status' | 'completed_at'
>

const naoValido = (p: Payment) => p.status === 'cancelled' || p.status === 'refunded'
const emAberto = (p: Payment) => p.status === 'pending' || p.status === 'overdue'

/** Procedimentos particulares feitos hoje a cobrar; vêm marcados só se não há orçamento aprovado nem cobrança anterior. */
export function procedimentosParaCobrar(
  hoje: TratamentoHoje[],
  temOrcamentoAprovado: boolean,
  jaCobrado: boolean,
): { id: string; procedure: string; valueCents: number; marcado: boolean }[] {
  return hoje
    .filter(t => !t.insurance_plan_id)
    .map(t => ({
      id: t.id,
      procedure: t.procedure,
      valueCents: toCents(t.value),
      marcado: !temOrcamentoAprovado && !jaCobrado,
    }))
}

export function tratamentosConvenio(hoje: TratamentoHoje[]): TratamentoHoje[] {
  return hoje.filter(t => !!t.insurance_plan_id)
}

/** Parcelas em aberto com vencimento até hoje, por vencimento. */
export function parcelasDaSaida(payments: Payment[], hojeYmd: string): Payment[] {
  return payments
    .filter(p => emAberto(p) && !!p.due_date && p.due_date <= hojeYmd)
    .sort((a, b) => (a.due_date as string).localeCompare(b.due_date as string))
}

export function totalJaCobradoCents(linked: Payment[]): number {
  return linked.filter(p => !naoValido(p)).reduce((s, p) => s + toCents(p.amount), 0)
}

export function dadosFaltando(
  p: Pick<Patient, 'phone' | 'whatsapp' | 'cpf'>,
): ('telefone' | 'cpf')[] {
  const faltando: ('telefone' | 'cpf')[] = []
  if (!p.phone && !p.whatsapp) faltando.push('telefone')
  if (!p.cpf) faltando.push('cpf')
  return faltando
}

export function marcaPagamento(linked: Payment[], hojeYmd: string): 'pago' | 'a_receber' | null {
  const relevantes = linked.filter(
    p => !naoValido(p) && (p.status === 'paid' || (!!p.due_date && p.due_date <= hojeYmd)),
  )
  if (relevantes.some(emAberto)) return 'a_receber'
  if (relevantes.some(p => p.status === 'paid')) return 'pago'
  return null
}
