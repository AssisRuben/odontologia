import ShellPortal from '@/components/portal/ShellPortal'
import ListaTratamento from '@/components/portal/ListaTratamento'
import { exigirSessao } from '@/lib/portal/pagina'
import { separarTratamento } from '@/lib/portal/visao'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: PageProps<'/p/[token]/tratamento'>) {
  const { token } = await params
  const { sessao, deps } = await exigirSessao(token)
  const { falta, feito } = separarTratamento(await deps.tratamentos(sessao.clinicId, sessao.patientId))
  return (
    <ShellPortal token={token} sessao={sessao}>
      <ListaTratamento falta={falta} feito={feito} />
    </ShellPortal>
  )
}
