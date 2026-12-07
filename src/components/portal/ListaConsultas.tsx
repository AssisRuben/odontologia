import Link from 'next/link'
import type { ReactNode } from 'react'
import type { ConsultaPortal } from '@/lib/portal/repo'
import { dataHora } from './formato'

const ROTULO: Record<string, string> = {
  scheduled: 'Agendada', confirmed: 'Confirmada', waiting: 'Na clínica', in_progress: 'Em atendimento',
  completed: 'Realizada', cancelled: 'Cancelada', no_show: 'Faltou',
}

function Linha({ c, tz, acoes }: { c: ConsultaPortal; tz: string; acoes?: ReactNode }) {
  const ativa = c.status === 'scheduled' || c.status === 'confirmed'
  return (
    <li className="border-t border-porcelana py-2 first:border-t-0">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs">
          <b className="block text-tinta">{dataHora(c.start_time, tz)}</b>
          <span className="text-tinta-3">{[c.professional_name, c.procedure].filter(Boolean).join(' · ')}</span>
        </span>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${ativa ? 'bg-petroleo-50 text-petroleo-medio' : 'bg-porcelana text-tinta-3'}`}>
          {ROTULO[c.status] ?? c.status}
        </span>
      </div>
      {acoes}
    </li>
  )
}

export default function ListaConsultas({ futuras, passadas, tz, acoes, marcar }: {
  futuras: ConsultaPortal[]
  passadas: ConsultaPortal[]
  tz: string
  /** Botões de cada consulta futura. */
  acoes?: (c: ConsultaPortal) => ReactNode
  /** Endereço de "Marcar nova", se o paciente pode marcar. */
  marcar?: string | null
}) {
  return (
    <>
      <h2 className="mx-0.5 text-[11px] font-semibold uppercase tracking-wide text-tinta-3">Próximas</h2>
      <section className="rounded-xl border border-linha bg-white px-3 py-1">
        {futuras.length === 0 ? (
          <p className="py-3 text-xs text-tinta-3">Nenhuma consulta marcada.</p>
        ) : (
          <ul>{futuras.map((c) => <Linha key={c.id} c={c} tz={tz} acoes={acoes?.(c)} />)}</ul>
        )}
        {marcar && (
          <Link href={marcar} className="mb-2 mt-1 block rounded-lg bg-petroleo px-3 py-2 text-center text-xs font-semibold text-white">Marcar nova</Link>
        )}
      </section>
      {passadas.length > 0 && (
        <>
          <h2 className="mx-0.5 text-[11px] font-semibold uppercase tracking-wide text-tinta-3">Anteriores</h2>
          <section className="rounded-xl border border-linha bg-white px-3 py-1">
            <ul>{passadas.map((c) => <Linha key={c.id} c={c} tz={tz} />)}</ul>
          </section>
        </>
      )}
    </>
  )
}
