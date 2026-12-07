import Link from 'next/link'
import type { InicioView } from '@/lib/portal/visao'

function Atalho({ href, icone, titulo, detalhe }: { href: string; icone: string; titulo: string; detalhe: string }) {
  return (
    <Link href={href} className="rounded-xl border border-linha bg-white px-2.5 py-3 text-xs font-semibold text-tinta">
      <span aria-hidden="true" className="mb-1 block text-xl">{icone}</span>
      {titulo}
      <em className="mt-0.5 block text-[11px] font-normal not-italic text-tinta-3">{detalhe}</em>
    </Link>
  )
}

export default function AtalhosInicio({ token, view }: { token: string; view: InicioView }) {
  const base = `/p/${token}`
  const { feitos, total } = view.tratamento
  return (
    <div className="grid grid-cols-2 gap-2">
      {view.podeMarcar && <Atalho href={`${base}/consultas`} icone="📅" titulo="Marcar consulta" detalhe="escolha dia e horário" />}
      <Atalho href={`${base}/tratamento`} icone="🦷" titulo="Meu tratamento" detalhe={total > 0 ? `${feitos} de ${total} feitos` : 'nada registrado'} />
      <Atalho
        href={`${base}/pagar`}
        icone="💳"
        titulo="Pagamentos"
        detalhe={view.emAberto > 0 ? `${view.emAberto} em aberto` : 'tudo em dia'}
      />
      <Atalho href={`${base}/docs`} icone="📄" titulo="Docs e cuidados" detalhe="documentos e orientações" />
    </div>
  )
}
