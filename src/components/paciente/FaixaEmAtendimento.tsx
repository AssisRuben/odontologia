'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { normalizeMessagingConfig } from '@/lib/messaging/config'
import { formatHora, todayYmd, zonedDateTime } from '@/lib/messaging/time'
import { createClient } from '@/lib/supabase/client'
import { usePode } from '@/lib/acesso/tela'

interface EmAtendimento {
  id: string
  desde: string
}

/** Faixa no topo da ficha quando o paciente tem consulta em atendimento hoje. */
export function FaixaEmAtendimento({ patientId, clinicId }: { patientId: string; clinicId: string }) {
  const router = useRouter()
  const escreverAgenda = usePode('agenda', 'write')
  const [info, setInfo] = useState<EmAtendimento | null>(null)

  useEffect(() => {
    let active = true
    const supabase = createClient()
    void (async () => {
      const { data: clinica } = await supabase.from('clinics').select('messaging_config').eq('id', clinicId).maybeSingle()
      const tz = normalizeMessagingConfig(clinica?.messaging_config).timezone
      const hoje = todayYmd(new Date(), tz)
      const inicio = zonedDateTime(hoje, '00:00', tz)
      const fim = new Date(inicio.getTime() + 24 * 3_600_000)
      const { data, error } = await supabase
        .from('appointments')
        .select('id, start_time, started_at')
        .eq('clinic_id', clinicId)
        .eq('patient_id', patientId)
        .eq('status', 'in_progress')
        .gte('start_time', inicio.toISOString())
        .lt('start_time', fim.toISOString())
        .order('start_time', { ascending: false })
        .limit(1)
      if (!active || error || !data || data.length === 0) return
      const apt = data[0] as { id: string; start_time: string; started_at: string | null }
      setInfo({ id: apt.id, desde: formatHora(new Date(apt.started_at ?? apt.start_time), tz) })
    })()
    return () => {
      active = false
    }
  }, [patientId, clinicId])

  if (!info) return null

  return (
    <div
      role="status"
      className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-[#DDF5E7] px-3 py-2 text-sm font-medium text-[#0B3D22]"
    >
      <span>Em atendimento desde {info.desde}</span>
      {escreverAgenda && (
        <button
          type="button"
          onClick={() => router.push(`/agenda?finalizar=${info.id}`)}
          className="rounded-md bg-petroleo px-3 py-1 text-xs font-medium text-white hover:bg-petroleo-escuro transition-colors"
        >
          Finalizar
        </button>
      )}
    </div>
  )
}
