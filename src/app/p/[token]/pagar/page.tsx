import ShellPortal from '@/components/portal/ShellPortal'
import ListaPagamentos from '@/components/portal/ListaPagamentos'
import { exigirSessao } from '@/lib/portal/pagina'
import { hojeNoFuso, listarParcelas } from '@/lib/portal/visao'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: PageProps<'/p/[token]/pagar'>) {
  const { token } = await params
  const { sessao, deps } = await exigirSessao(token)
  const parcelas = await deps.parcelas(sessao.clinicId, sessao.patientId)
  const lista = listarParcelas(parcelas, hojeNoFuso(new Date(), sessao.clinica.timezone))
  return (
    <ShellPortal token={token} sessao={sessao}>
      <ListaPagamentos token={token} parcelas={lista} whatsapp={sessao.clinica.whatsapp} />
    </ShellPortal>
  )
}
