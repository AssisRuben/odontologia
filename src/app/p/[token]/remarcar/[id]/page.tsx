import Link from 'next/link'
import ShellPortal from '@/components/portal/ShellPortal'
import EscolherHorario from '@/components/portal/EscolherHorario'
import { dataHora } from '@/components/portal/formato'
import { waMe } from '@/lib/portal/whatsapp'
import { exigirSessao } from '@/lib/portal/pagina'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalAgendaDeps } from '@/lib/portal/repo'
import { isUuid } from '@/lib/ia/uuid'
import { AVISO_SEM_EXPEDIENTE, ERRO_BLOQUEADA, ERRO_MUDOU, ERRO_PRAZO, podeAlterar, semExpediente } from '@/lib/portal/agenda'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: PageProps<'/p/[token]/remarcar/[id]'>) {
  const { token, id } = await params
  const { sessao } = await exigirSessao(token)
  const agora = new Date()
  const tz = sessao.clinica.timezone
  const agenda = createPortalAgendaDeps(createAdminClient())
  const c = isUuid(id) ? await agenda.consulta(sessao.clinicId, sessao.patientId, id) : null
  const ativa = !!c && (c.status === 'scheduled' || c.status === 'confirmed') && new Date(c.start_time) > agora

  const horasMinimas = sessao.clinica.portal_config.horas_minimas_alterar
  let aviso: string | null = null
  if (sessao.somenteLeitura) aviso = ERRO_BLOQUEADA
  else if (!c || !ativa) aviso = ERRO_MUDOU
  else if (!podeAlterar(c, agora, horasMinimas)) aviso = ERRO_PRAZO.replace('{h}', String(horasMinimas))
  else {
    // Dentista sem expediente: nada de dias para escolher, só "Falar com a clínica".
    // Janela vazia: só a lista de dentistas importa aqui.
    const { profissionais } = await agenda.carregar(sessao.clinicId, agora, agora)
    if (semExpediente(profissionais.find((p) => p.id === c.professional_id))) aviso = AVISO_SEM_EXPEDIENTE
  }
  const linkWhats = waMe(sessao.clinica.whatsapp)

  return (
    <ShellPortal token={token} sessao={sessao}>
      <div className="flex items-baseline justify-between px-0.5">
        <h2 className="text-base font-semibold text-tinta">Remarcar consulta</h2>
        <Link href={`/p/${token}`} className="text-xs font-semibold text-petroleo">Voltar</Link>
      </div>
      {c && ativa && (
        <section className="rounded-xl border border-linha bg-white p-3 text-[13px]">
          <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-tinta-3">Consulta atual</h3>
          <p className="font-semibold text-tinta">{dataHora(c.start_time, tz)}</p>
          <p className="text-tinta-3">{[c.professional_name, c.procedure].filter(Boolean).join(' · ')}</p>
        </section>
      )}
      {aviso || !c ? (
        <div className="rounded-xl border border-linha bg-white p-4 text-[13px] text-tinta-2">
          <p>{aviso}</p>
          {linkWhats && (
            <a href={linkWhats} className="mt-2 block rounded-lg bg-petroleo-50 px-3 py-2 text-center text-xs font-semibold text-petroleo">
              Falar com a clínica
            </a>
          )}
        </div>
      ) : (
        <EscolherHorario modo="remarcar" token={token} tz={tz} consultaId={c.id} linkWhats={linkWhats} />
      )}
    </ShellPortal>
  )
}
