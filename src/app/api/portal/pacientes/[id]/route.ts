import type { NextRequest } from 'next/server'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { garantirLinkPortal, portalUrl } from '@/lib/portal/links'
import { normalizePortalConfig } from '@/lib/portal/config'
import { ACOES_PORTAL, acaoPortalPaciente, type AcaoPortal } from '@/lib/portal/pacienteAcao'
import { sendManual } from '@/lib/messaging/manual'
import { createManualDeps } from '@/lib/messaging/manualDeps'
import type { SupabaseClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const NAO_ENCONTRADO = { status: 404, body: { error: 'Paciente não encontrado' } }

function check(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

async function carregar(admin: SupabaseClient, clinicId: string, id: string) {
  const pac = await admin
    .from('patients')
    .select('id, name, birthdate')
    .eq('id', id)
    .eq('clinic_id', clinicId)
    .maybeSingle()
  check(pac.error)
  if (!pac.data) return null
  const cli = await admin.from('clinics').select('name, portal_config').eq('id', clinicId).single()
  check(cli.error)
  const plano = await admin.rpc('modulo_no_plano', { p_clinic: clinicId, p_modulo: 'portal_paciente' })
  check(plano.error)
  const c = cli.data as { name: string; portal_config: unknown }
  const p = pac.data as { id: string; name: string; birthdate: string | null }
  return {
    paciente: p,
    clinicaNome: c.name,
    portalLigado: normalizePortalConfig(c.portal_config).enabled && plano.data === true,
  }
}

export async function GET(_req: NextRequest, rc: RouteContext<'/api/portal/pacientes/[id]'>) {
  const { id } = await rc.params
  return withClinic('portal paciente GET', { modulo: 'pacientes', nivel: 'read' }, async ({ clinicId, admin }) => {
    if (!isUuid(id)) return NAO_ENCONTRADO
    const info = await carregar(admin, clinicId, id)
    if (!info) return NAO_ENCONTRADO
    const { data, error } = await admin
      .from('patient_portal_links')
      .select('token, blocked_at, locked_until, last_access_at')
      .eq('clinic_id', clinicId)
      .eq('patient_id', id)
      .is('revoked_at', null)
      .maybeSingle()
    check(error)
    const link = data as { token: string; blocked_at: string | null; locked_until: string | null; last_access_at: string | null } | null
    const travado = !!link && (link.blocked_at !== null || (link.locked_until !== null && new Date(link.locked_until) > new Date()))
    return {
      status: 200,
      body: {
        portalLigado: info.portalLigado,
        temDataNascimento: !!info.paciente.birthdate,
        link: link ? portalUrl(link.token) : null,
        travado,
        ultimoAcesso: link?.last_access_at ?? null,
      },
    }
  })
}

export async function POST(req: NextRequest, rc: RouteContext<'/api/portal/pacientes/[id]'>) {
  const { id } = await rc.params
  const json = (await req.json().catch(() => null)) as { acao?: unknown } | null
  return withClinic('portal paciente POST', { modulo: 'pacientes', nivel: 'write' }, async ({ clinicId, admin }) => {
    if (!isUuid(id)) return NAO_ENCONTRADO
    const acao = json?.acao
    if (typeof acao !== 'string' || !ACOES_PORTAL.includes(acao as AcaoPortal)) {
      return { status: 422, body: { error: 'Ação inválida.' } }
    }
    const info = await carregar(admin, clinicId, id)
    if (!info) return NAO_ENCONTRADO

    return acaoPortalPaciente(
      acao as AcaoPortal,
      {
        clinicId, patientId: id, portalLigado: info.portalLigado, birthdate: info.paciente.birthdate,
        pacienteNome: info.paciente.name, clinicaNome: info.clinicaNome,
      },
      {
        garantir: () => garantirLinkPortal(admin, clinicId, id),
        async revogarECriar() {
          const { error } = await admin
            .from('patient_portal_links')
            .update({ revoked_at: new Date().toISOString() })
            .eq('clinic_id', clinicId)
            .eq('patient_id', id)
            .is('revoked_at', null)
          check(error)
          const novo = await garantirLinkPortal(admin, clinicId, id)
          return { url: novo.url }
        },
        async destravar() {
          const { error } = await admin
            .from('patient_portal_links')
            .update({ blocked_at: null, locked_until: null, failed_attempts: 0, total_failed: 0 })
            .eq('clinic_id', clinicId)
            .eq('patient_id', id)
            .is('revoked_at', null)
          check(error)
        },
        enviar: (body) =>
          sendManual({ clinicId, patient_id: id, body }, createManualDeps(admin)),
      },
    )
  })
}
