import type { ReactNode } from 'react'
import type { ConsultaPortal } from '@/lib/portal/repo'
import { dataHora } from './formato'

export default function CartaoProximaConsulta({ consulta, tz, acoes }: { consulta: ConsultaPortal | null; tz: string; acoes?: ReactNode }) {
  return (
    <section className="rounded-xl border border-linha bg-white p-3 text-[13px]">
      <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-tinta-3">Próxima consulta</h2>
      {consulta ? (
        <>
          <p className="text-base font-semibold text-tinta">{dataHora(consulta.start_time, tz)}</p>
          <p className="text-tinta-3">{[consulta.professional_name, consulta.procedure].filter(Boolean).join(' · ')}</p>
          {acoes}
        </>
      ) : (
        <p className="text-tinta-3">Nenhuma consulta marcada.</p>
      )}
    </section>
  )
}
