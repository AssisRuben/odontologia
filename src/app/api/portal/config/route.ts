import type { NextRequest } from 'next/server'
import { withClinic } from '@/lib/ia/rotas'
import { normalizeAgentConfig } from '@/lib/agente/config'
import { normalizeWorkingHours } from '@/lib/agente/agendamento/config'
import { normalizePortalConfig, salvarPortalConfig } from '@/lib/portal/config'
import { segredoValido } from '@/lib/portal/contexto'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withClinic('portal config GET', { modulo: 'configuracoes', nivel: 'read' }, async ({ clinicId, admin }) => {
    const [clinicRes, profRes, planoRes] = await Promise.all([
      admin.from('clinics').select('agent_config, portal_config').eq('id', clinicId).single(),
      admin.from('professionals').select('id, name, whatsapp_booking, working_hours').eq('clinic_id', clinicId).order('name'),
      admin.rpc('modulo_no_plano', { p_clinic: clinicId, p_modulo: 'portal_paciente' }),
    ])
    if (clinicRes.error) throw new Error(clinicRes.error.message)
    if (profRes.error) throw new Error(profRes.error.message)
    if (planoRes.error) throw new Error(planoRes.error.message)
    const c = clinicRes.data as { agent_config: unknown; portal_config: unknown }
    const agente = normalizeAgentConfig(c.agent_config)
    const profs = (profRes.data ?? []) as { id: string; name: string; whatsapp_booking: boolean; working_hours: unknown }[]
    return {
      status: 200,
      body: {
        config: normalizePortalConfig(c.portal_config),
        tipos: agente.tipos.filter((t) => t.ativo).map((t) => ({ id: t.id, nome: t.nome, duracao_min: t.duracao_min })),
        horarioClinicaPreenchido: Object.keys(agente.hours).length > 0,
        profissionais: profs.map((p) => ({
          id: p.id,
          name: p.name,
          aceitaOnline: !!p.whatsapp_booking,
          temExpediente: Object.values(normalizeWorkingHours(p.working_hours)).some((r) => (r?.length ?? 0) > 0),
        })),
        moduloLiberado: planoRes.data === true,
        segredoConfigurado: segredoValido(process.env.PORTAL_SECRET),
      },
    }
  })
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null)
  return withClinic('portal config PUT', { modulo: 'configuracoes', nivel: 'write' }, async ({ clinicId, admin }) => {
    const cur = await admin.from('clinics').select('agent_config').eq('id', clinicId).single()
    if (cur.error) throw new Error(cur.error.message)
    const r = salvarPortalConfig((cur.data as { agent_config: unknown }).agent_config, body)
    if (r.status !== 200) return r
    const { error } = await admin.from('clinics').update({ portal_config: (r.body as { config: unknown }).config }).eq('id', clinicId)
    if (error) throw new Error(error.message)
    return r
  })
}
