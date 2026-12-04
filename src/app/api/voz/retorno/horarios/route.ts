import type { NextRequest } from 'next/server'
import { normalizeAgentConfig } from '@/lib/agente/config'
import { createAgendaDeps } from '@/lib/agente/agendamento/repo'
import { criarOfertas, linhaOferta } from '@/lib/agente/agendamento/ofertas'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { normalizeMessagingConfig } from '@/lib/messaging/config'
import { buscarRetorno, inicioJanela } from '@/lib/voz/retorno'

export const dynamic = 'force-dynamic'

const DIA_MS = 86_400_000

function dataReal(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export async function POST(req: NextRequest) {
  let body: unknown = null
  try {
    body = await req.json()
  } catch {
    body = null
  }
  return withClinic('voz/retorno/horarios', { modulo: 'agenda', nivel: 'write' }, async ({ clinicId, admin }) => {
    const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    if (!isUuid(b.professionalId)) return { status: 422, body: { error: 'Profissional inválido' } }
    if (!dataReal(b.dataAlvo)) return { status: 422, body: { error: 'Data inválida' } }
    if (b.periodo !== null && b.periodo !== 'manha' && b.periodo !== 'tarde') {
      return { status: 422, body: { error: 'Período inválido' } }
    }
    const professionalId = b.professionalId
    const dataAlvo = b.dataAlvo
    const periodo: 'manha' | 'tarde' | null = b.periodo

    const { data: clinica, error } = await admin
      .from('clinics')
      .select('agent_config, messaging_config')
      .eq('id', clinicId)
      .maybeSingle()
    if (error) throw new Error('falha ao buscar a configuração da clínica')
    const cfg = normalizeAgentConfig(clinica?.agent_config)
    const tz = normalizeMessagingConfig(clinica?.messaging_config).timezone

    const now = new Date()
    const from = new Date(Math.max(now.getTime(), inicioJanela(dataAlvo, tz).getTime()))
    const to = new Date(from.getTime() + 18 * DIA_MS)

    const { profissionais, ocupados } = await createAgendaDeps(admin).carregar(clinicId, from, to)
    const prof = profissionais.find((p) => p.id === professionalId)
    if (!prof) return { status: 404, body: { error: 'Profissional não encontrado' } }

    const { escolhidos, relaxou } = buscarRetorno({
      profissional: { id: prof.id, nome: prof.nome, workingHours: prof.workingHours },
      ocupados: ocupados.filter((o) => o.professional_id === prof.id),
      clinicHours: cfg.hours,
      intervaloMin: cfg.agendamento.intervalo_min,
      dataAlvo,
      periodo,
      now,
      timezone: tz,
    })
    const ofertas = criarOfertas(escolhidos, 'retorno', now).map((o) => ({
      n: o.n,
      start: o.start,
      end: o.end,
      professional_id: o.professional_id,
      professional_name: o.professional_name,
      texto: linhaOferta(o, tz),
    }))
    return { status: 200, body: { ofertas, relaxou } }
  })
}
