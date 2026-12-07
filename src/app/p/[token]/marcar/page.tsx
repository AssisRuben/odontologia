import Link from 'next/link'
import ShellPortal from '@/components/portal/ShellPortal'
import EscolherHorario from '@/components/portal/EscolherHorario'
import { exigirSessao } from '@/lib/portal/pagina'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalAgendaDeps } from '@/lib/portal/repo'
import { ERRO_BLOQUEADA, ERRO_LIMITE, opcoesMarcar } from '@/lib/portal/agenda'

export const dynamic = 'force-dynamic'

const INDISPONIVEL = 'A marcação pelo portal não está disponível. Fale com a clínica.'

function Aviso({ texto }: { texto: string }) {
  return <p className="rounded-xl border border-linha bg-white p-4 text-[13px] text-tinta-2">{texto}</p>
}

export default async function Page({ params }: PageProps<'/p/[token]/marcar'>) {
  const { token } = await params
  const { sessao } = await exigirSessao(token)
  const agenda = createPortalAgendaDeps(createAdminClient())
  const agora = new Date()

  let corpo
  if (sessao.somenteLeitura) {
    corpo = <Aviso texto={ERRO_BLOQUEADA} />
  } else {
    const cfg = await agenda.configAgenda(sessao.clinicId)
    // Só a lista de dentistas importa aqui: a janela vazia não traz consultas.
    const [{ profissionais }, futuras] = await Promise.all([
      agenda.carregar(sessao.clinicId, agora, agora),
      agenda.contarFuturasPortal(sessao.clinicId, sessao.patientId, agora),
    ])
    const tipos = Object.keys(cfg.hours).length > 0 ? opcoesMarcar(sessao, cfg.tipos, profissionais) : []
    if (futuras >= 1) corpo = <Aviso texto={ERRO_LIMITE} />
    else if (tipos.length === 0) corpo = <Aviso texto={INDISPONIVEL} />
    else corpo = <EscolherHorario modo="marcar" token={token} tz={sessao.clinica.timezone} tipos={tipos} />
  }

  return (
    <ShellPortal token={token} sessao={sessao}>
      <div className="flex items-baseline justify-between px-0.5">
        <h2 className="text-base font-semibold text-tinta">Marcar consulta</h2>
        <Link href={`/p/${token}`} className="text-xs font-semibold text-petroleo">Voltar</Link>
      </div>
      {corpo}
    </ShellPortal>
  )
}
