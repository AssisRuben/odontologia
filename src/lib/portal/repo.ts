import type { SupabaseClient } from '@supabase/supabase-js'
import type { Situacao } from '@/lib/plataforma/situacao'
import { nomeExibicao } from '@/lib/agenda/nome'
import { normalizeAgentConfig, type AgentConfig } from '@/lib/agente/config'
import { createAgendaDeps } from '@/lib/agente/agendamento/repo'
import type { AgendaDeps } from '@/lib/agente/agendamento/executar'
import type { RegrasAgendamento, TipoConsulta } from '@/lib/agente/agendamento/config'
import { normalizePortalConfig, type PortalConfig } from './config'

export type LinkPortal = {
  id: string
  clinic_id: string
  patient_id: string
  token: string
  session_version: number
  revoked_at: string | null
  blocked_at: string | null
  locked_until: string | null
  birthdate: string | null
  patient_first_name: string
  clinic: {
    name: string
    status: Situacao
    trial_ends_at: string | null
    portal_config: PortalConfig
    modulo_liberado: boolean
    timezone: string
    whatsapp: string | null
  }
}

export type EventoPortal = {
  clinic_id: string
  patient_id: string
  link_id: string
  kind: 'acesso_ok' | 'acesso_erro' | 'travado' | 'confirmou' | 'remarcou' | 'desmarcou' | 'marcou' | 'abriu_pagamento'
  appointment_id?: string | null
}

export type ConsultaPortal = {
  id: string
  start_time: string
  end_time: string
  status: string
  procedure: string | null
  professional_id: string
  professional_name: string
  source: string | null
}

export type TratamentoPortal = {
  id: string
  procedure: string
  status: 'planned' | 'in_progress' | 'completed' | 'cancelled'
  executado_em: string | null
}

export type ParcelaPortal = {
  id: string
  amount: number
  due_date: string | null
  status: string
  installment_number: number | null
  installment_count: number | null
  description: string | null
  invoice_url: string | null
}

export interface PortalDeps {
  buscarLink(token: string): Promise<LinkPortal | null>
  registrarErro(linkId: string, agora: Date): Promise<'ok' | 'espera' | 'bloqueado'>
  registrarAcerto(linkId: string, agora: Date): Promise<'ok' | 'espera' | 'bloqueado'>
  registrarEvento(e: EventoPortal): Promise<void>
  /** Consultas do paciente de `desde` em diante (sem observações internas). */
  consultas(clinicId: string, patientId: string, desde: Date): Promise<ConsultaPortal[]>
  /** Tratamentos do paciente, sem valores. */
  tratamentos(clinicId: string, patientId: string): Promise<TratamentoPortal[]>
  parcelas(clinicId: string, patientId: string): Promise<ParcelaPortal[]>
  /** Link ativo de um orçamento enviado ao paciente. */
  orcamentoPendente(clinicId: string, patientId: string): Promise<{ token: string } | null>
}

/** O que a agenda do portal lê e grava. Toda leitura/gravação do paciente filtra clínica e paciente. */
export interface PortalAgendaDeps {
  /** Consulta do paciente (null se não existe ou é de outro paciente/clínica). */
  consulta(clinicId: string, patientId: string, id: string): Promise<ConsultaPortal | null>
  /** Futuras scheduled/confirmed marcadas pelo portal. */
  contarFuturasPortal(clinicId: string, patientId: string, agora: Date): Promise<number>
  configAgenda(clinicId: string): Promise<{ hours: AgentConfig['hours']; tipos: TipoConsulta[]; regras: RegrasAgendamento }>
  carregar: AgendaDeps['carregar']
  gravar: AgendaDeps['gravar']
  desmarcar: AgendaDeps['desmarcar']
  /** scheduled → confirmed; false se nenhuma linha mudou. */
  confirmar(clinicId: string, patientId: string, id: string): Promise<boolean>
  registrarEvento(e: EventoPortal): Promise<void>
}

const CAMPOS_CONSULTA = 'id, start_time, end_time, status, procedure, professional_id, source, professionals(name)'
type LinhaConsulta = Omit<ConsultaPortal, 'professional_name'> & { professionals: Um<{ name: string }> }
function paraConsulta({ professionals, ...c }: LinhaConsulta): ConsultaPortal {
  return { ...c, professional_name: nomeExibicao(um(professionals)?.name ?? '') }
}

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

type Um<T> = T | T[] | null
function um<T>(v: Um<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v
}

type LinhaLink = {
  id: string; clinic_id: string; patient_id: string; token: string; session_version: number
  revoked_at: string | null; blocked_at: string | null; locked_until: string | null
  patients: Um<{ name: string; birthdate: string | null }>
  clinics: Um<{ name: string; status: Situacao; trial_ends_at: string | null; portal_config: unknown; phone: string | null; messaging_config: unknown }>
}

export function createPortalDeps(admin: SupabaseClient): PortalDeps {
  return {
    async buscarLink(token) {
      const { data, error } = await admin
        .from('patient_portal_links')
        .select(
          'id, clinic_id, patient_id, token, session_version, revoked_at, blocked_at, locked_until, ' +
            'patients(name, birthdate), clinics(name, status, trial_ends_at, portal_config, phone, messaging_config)',
        )
        .eq('token', token)
        .maybeSingle()
      check(error)
      if (!data) return null
      const row = data as unknown as LinhaLink
      const pac = um(row.patients)
      const cli = um(row.clinics)
      if (!pac || !cli) return null
      const plano = await admin.rpc('modulo_no_plano', { p_clinic: row.clinic_id, p_modulo: 'portal_paciente' })
      check(plano.error)
      const msg = cli.messaging_config as { timezone?: unknown } | null
      return {
        id: row.id, clinic_id: row.clinic_id, patient_id: row.patient_id, token: row.token,
        session_version: row.session_version, revoked_at: row.revoked_at, blocked_at: row.blocked_at,
        locked_until: row.locked_until, birthdate: pac.birthdate,
        patient_first_name: pac.name.trim().split(/\s+/)[0] ?? '',
        clinic: {
          name: cli.name, status: cli.status, trial_ends_at: cli.trial_ends_at,
          portal_config: normalizePortalConfig(cli.portal_config),
          modulo_liberado: plano.data === true,
          timezone: typeof msg?.timezone === 'string' ? msg.timezone : 'America/Sao_Paulo',
          whatsapp: cli.phone,
        },
      }
    },
    async registrarErro(linkId, agora) {
      const { data, error } = await admin.rpc('portal_registrar_erro', { p_link: linkId, p_now: agora.toISOString() })
      check(error)
      return data as 'ok' | 'espera' | 'bloqueado'
    },
    async registrarAcerto(linkId, agora) {
      const { data, error } = await admin.rpc('portal_registrar_acerto', { p_link: linkId, p_now: agora.toISOString() })
      check(error)
      return data as 'ok' | 'espera' | 'bloqueado'
    },
    async registrarEvento(e) {
      const { error } = await admin.from('portal_events').insert({
        clinic_id: e.clinic_id, patient_id: e.patient_id, link_id: e.link_id,
        kind: e.kind, appointment_id: e.appointment_id ?? null,
      })
      check(error)
    },
    async consultas(clinicId, patientId, desde) {
      const { data, error } = await admin
        .from('appointments')
        .select(CAMPOS_CONSULTA)
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .gte('start_time', desde.toISOString())
        .order('start_time', { ascending: true })
      check(error)
      return ((data ?? []) as unknown as LinhaConsulta[]).map(paraConsulta)
    },
    async tratamentos(clinicId, patientId) {
      const { data, error } = await admin
        .from('treatments')
        .select('id, procedure, status, completed_at, date')
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
      check(error)
      type Linha = { id: string; procedure: string; status: TratamentoPortal['status']; completed_at: string | null; date: string | null }
      return ((data ?? []) as unknown as Linha[]).map((t) => ({
        id: t.id,
        procedure: t.procedure,
        status: t.status,
        executado_em: t.status === 'completed' ? (t.completed_at ?? t.date) : null,
      }))
    },
    async parcelas(clinicId, patientId) {
      const { data, error } = await admin
        .from('payments')
        .select('id, amount, due_date, status, installment_number, installment_count, description, invoice_url')
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
      check(error)
      return ((data ?? []) as unknown as ParcelaPortal[]).map((p) => ({ ...p, amount: Number(p.amount) }))
    },
    async orcamentoPendente(clinicId, patientId) {
      const bud = await admin
        .from('budgets')
        .select('id')
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .eq('status', 'sent')
        .order('created_at', { ascending: false })
      check(bud.error)
      const ids = ((bud.data ?? []) as { id: string }[]).map((b) => b.id)
      if (ids.length === 0) return null
      const { data, error } = await admin
        .from('budget_links')
        .select('token')
        .eq('clinic_id', clinicId)
        .in('budget_id', ids)
        .is('revoked_at', null)
        .limit(1)
      check(error)
      const row = ((data ?? []) as { token: string }[])[0]
      return row ? { token: row.token } : null
    },
  }
}

export function createPortalAgendaDeps(admin: SupabaseClient): PortalAgendaDeps {
  const agenda = createAgendaDeps(admin)
  const portal = createPortalDeps(admin)
  return {
    async consulta(clinicId, patientId, id) {
      const { data, error } = await admin
        .from('appointments')
        .select(CAMPOS_CONSULTA)
        .eq('id', id)
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .maybeSingle()
      check(error)
      return data ? paraConsulta(data as unknown as LinhaConsulta) : null
    },
    async contarFuturasPortal(clinicId, patientId, agora) {
      const { count, error } = await admin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .eq('source', 'portal')
        .gt('start_time', agora.toISOString())
        .in('status', ['scheduled', 'confirmed'])
      check(error)
      return count ?? 0
    },
    async configAgenda(clinicId) {
      const { data, error } = await admin.from('clinics').select('agent_config').eq('id', clinicId).single()
      check(error)
      const cfg = normalizeAgentConfig((data as { agent_config: unknown } | null)?.agent_config)
      return { hours: cfg.hours, tipos: cfg.tipos, regras: cfg.agendamento }
    },
    carregar: agenda.carregar,
    gravar: agenda.gravar,
    desmarcar: agenda.desmarcar,
    async confirmar(clinicId, patientId, id) {
      const { data, error } = await admin
        .from('appointments')
        .update({ status: 'confirmed' })
        .eq('id', id)
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .eq('status', 'scheduled')
        .select('id')
      check(error)
      return ((data ?? []) as unknown[]).length > 0
    },
    registrarEvento: portal.registrarEvento,
  }
}
