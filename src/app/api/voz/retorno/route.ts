import type { NextRequest } from 'next/server'
import { TEXTO_OCUPADO } from '@/lib/agente/agendamento/ofertas'
import { isUuid, withClinic } from '@/lib/ia/rotas'

export const dynamic = 'force-dynamic'

const MOTIVO_MAX = 200

function iso(s: unknown): number | null {
  if (typeof s !== 'string') return null
  const t = new Date(s).getTime()
  return Number.isNaN(t) ? null : t
}

export async function POST(req: NextRequest) {
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    body = null
  }
  return withClinic('voz/retorno', { modulo: 'agenda', nivel: 'write' }, async ({ clinicId, admin }) => {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    if (!isUuid(b.patientId) || !isUuid(b.professionalId)) return { status: 422, body: { error: 'Paciente ou profissional inválido' } }
    const s = iso(b.start)
    const e = iso(b.end)
    if (s === null || e === null || e <= s) return { status: 422, body: { error: 'Horário inválido' } }
    let motivo: string | null = null
    if (b.motivo !== null && b.motivo !== undefined) {
      if (typeof b.motivo !== 'string' || b.motivo.length > MOTIVO_MAX) return { status: 422, body: { error: 'Motivo inválido' } }
      motivo = b.motivo.trim() || null
    }

    const { data, error } = await admin.rpc('book_voice_appointment', {
      p_clinic_id: clinicId,
      p_patient_id: b.patientId,
      p_professional_id: b.professionalId,
      p_start: new Date(s).toISOString(),
      p_end: new Date(e).toISOString(),
      p_notes: motivo ? `Retorno: ${motivo}` : 'Retorno',
    })
    if (error) {
      const err = error as { code?: string; message: string }
      if (err.code === 'P0001' && err.message?.includes('HORARIO_OCUPADO')) {
        return { status: 409, body: { error: TEXTO_OCUPADO, codigo: 'HORARIO_OCUPADO' } }
      }
      if (err.code === 'P0001' && err.message?.includes('CONSULTA_INVALIDA')) {
        return { status: 422, body: { error: 'Paciente ou profissional inválido' } }
      }
      throw new Error(err.message)
    }
    return { status: 200, body: { id: data as string } }
  })
}
