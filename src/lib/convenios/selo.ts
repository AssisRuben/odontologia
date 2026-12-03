import { naTabela } from '@/lib/convenios/guias'
import type { Treatment, InsuranceGuideItem, InsurancePlanProcedure } from '@/types'

export type Selo = 'Fora da tabela' | 'Sem guia' | 'Aguardando autorização' | 'Autorizado' | 'Negado' | 'Em lote'

export const SELO_COLORS: Record<Selo, { color: string; bg: string }> = {
  'Fora da tabela':         { color: '#5E6E75', bg: '#EEF2F2' },
  'Sem guia':               { color: '#5E6E75', bg: '#EEF2F2' },
  'Aguardando autorização': { color: '#F97316', bg: '#FFF7ED' },
  'Autorizado':             { color: '#16A34A', bg: '#F0FDF4' },
  'Negado':                 { color: '#EF4444', bg: '#FEF2F2' },
  'Em lote':                { color: '#173B47', bg: '#E4EFF2' },
}

export function seloDoTratamento(
  t: Pick<Treatment, 'id' | 'insurance_plan_id' | 'insurance_procedure_id'>, items: InsuranceGuideItem[], procById: Map<string, InsurancePlanProcedure>,
): Selo {
  if (!t.insurance_procedure_id || !naTabela(t.insurance_plan_id, procById.get(t.insurance_procedure_id))) {
    return 'Fora da tabela'
  }
  const doTrat = items.filter((i) => i.treatment_id === t.id)
  const ativo = doTrat.find((i) => i.active)
  if (ativo) {
    if (ativo.batch_id) return 'Em lote'
    if (ativo.authorization === 'autorizado' || ativo.authorization === 'nao_exige') return 'Autorizado'
    return 'Aguardando autorização'
  }
  const ultimo = doTrat.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  return ultimo?.authorization === 'negado' ? 'Negado' : 'Sem guia'
}
