import ShellPortal from '@/components/portal/ShellPortal'
import { exigirSessao } from '@/lib/portal/pagina'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: PageProps<'/p/[token]/docs'>) {
  const { token } = await params
  const { sessao } = await exigirSessao(token)
  return (
    <ShellPortal token={token} sessao={sessao}>
      <p className="rounded-xl border border-linha bg-white p-4 text-xs text-tinta-3">
        Aqui vão aparecer seus documentos e cuidados após os procedimentos.
      </p>
    </ShellPortal>
  )
}
