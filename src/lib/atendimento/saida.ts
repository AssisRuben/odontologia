import type { SupabaseClient } from '@supabase/supabase-js'
import type { Appointment, Patient, Payment, InsuranceGuideItem, InsurancePlanProcedure } from '@/types'
import { parcelasDaSaida, tratamentosConvenio, type TratamentoHoje } from '@/lib/atendimento/saidaRegras'

export interface DadosSaida {
  tratamentosHoje: TratamentoHoje[]
  evolucao: string | null
  parcelas: Payment[]
  ligados: Payment[]
  temOrcamentoAprovado: boolean
  proxima: Appointment | null
  paciente: Patient
  /** Para o selo da guia dos tratamentos de convênio. */
  itensGuia: InsuranceGuideItem[]
  procById: Map<string, InsurancePlanProcedure>
}

function falha(error: { message: string } | null | undefined): void {
  if (error) throw new Error(error.message)
}

export async function carregarSaida(
  supabase: SupabaseClient,
  apt: Appointment,
  hojeYmd: string,
  opts: { financeiro: boolean },
): Promise<DadosSaida> {
  const agora = new Date().toISOString()
  const [pac, trats, evo, orc, prox, pags] = await Promise.all([
    supabase.from('patients').select('*').eq('id', apt.patient_id).single(),
    supabase
      .from('treatments')
      .select('id, procedure, value, insurance_plan_id, insurance_procedure_id, status, completed_at')
      .eq('patient_id', apt.patient_id)
      .eq('status', 'completed')
      .eq('completed_at', hojeYmd),
    supabase
      .from('evolutions')
      .select('description')
      .eq('appointment_id', apt.id)
      .order('created_at', { ascending: false })
      .limit(1),
    supabase.from('budgets').select('id').eq('patient_id', apt.patient_id).eq('status', 'approved').limit(1),
    supabase
      .from('appointments')
      .select('*')
      .eq('patient_id', apt.patient_id)
      .in('status', ['scheduled', 'confirmed'])
      .gt('start_time', agora)
      .order('start_time', { ascending: true })
      .limit(1),
    opts.financeiro
      ? supabase.from('payments').select('*').eq('patient_id', apt.patient_id)
      : Promise.resolve({ data: [] as Payment[], error: null }),
  ])
  for (const r of [pac, trats, evo, orc, prox, pags]) falha(r.error)

  const tratamentosHoje = ((trats.data ?? []) as TratamentoHoje[]).filter(
    t => t.status === 'completed' && (t.completed_at ?? '').slice(0, 10) === hojeYmd,
  )
  const proxima = ((prox.data ?? []) as Appointment[])
    .filter(a => (a.status === 'scheduled' || a.status === 'confirmed') && a.start_time > agora)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))[0] ?? null
  const pagamentos = (pags.data ?? []) as Payment[]

  let itensGuia: InsuranceGuideItem[] = []
  let procById = new Map<string, InsurancePlanProcedure>()
  const conv = tratamentosConvenio(tratamentosHoje)
  if (conv.length > 0) {
    const procIds = Array.from(new Set(conv.map(t => t.insurance_procedure_id).filter((x): x is string => !!x)))
    const [itens, procs] = await Promise.all([
      supabase.from('insurance_guide_items').select('*').in('treatment_id', conv.map(t => t.id)),
      procIds.length > 0
        ? supabase.from('insurance_plan_procedures').select('*').in('id', procIds)
        : Promise.resolve({ data: [], error: null }),
    ])
    falha(itens.error)
    falha(procs.error)
    itensGuia = (itens.data ?? []) as InsuranceGuideItem[]
    procById = new Map(((procs.data ?? []) as InsurancePlanProcedure[]).map(p => [p.id, p]))
  }

  return {
    tratamentosHoje,
    evolucao: (evo.data?.[0] as { description: string } | undefined)?.description ?? null,
    parcelas: parcelasDaSaida(pagamentos, hojeYmd),
    ligados: pagamentos.filter(p => p.appointment_id === apt.id),
    temOrcamentoAprovado: (orc.data ?? []).length > 0,
    proxima,
    paciente: pac.data as Patient,
    itensGuia,
    procById,
  }
}
