import type { ParcelaLista } from '@/lib/portal/visao'
import { dataCompleta, moeda } from './formato'
import { waMe } from '@/lib/portal/whatsapp'

const PILULA: Record<ParcelaLista['situacao'], { texto: string; classe: string }> = {
  pendente: { texto: 'Em aberto', classe: 'bg-petroleo-50 text-petroleo-medio' },
  atrasada: { texto: 'Atrasada', classe: 'bg-gengiva-50 text-gengiva-escuro' },
  paga: { texto: 'Paga', classe: 'bg-porcelana text-tinta-3' },
}

function Acao({ token, p, whatsapp }: { token: string; p: ParcelaLista; whatsapp: string | null }) {
  if (p.situacao === 'paga') return null
  const botao = 'mt-2 block rounded-lg px-3 py-2 text-center text-xs font-semibold'
  if (p.pagavel) {
    return <a href={`/p/${token}/api/pagamento/${p.id}`} className={`${botao} bg-gengiva text-white`}>Pagar</a>
  }
  const link = waMe(whatsapp)
  if (!link) return <p className="mt-2 text-[11px] text-tinta-3">Fale com a clínica para pagar</p>
  return <a href={link} className={`${botao} bg-petroleo-50 text-petroleo`}>Falar com a clínica</a>
}

export default function ListaPagamentos({ token, parcelas, whatsapp }: { token: string; parcelas: ParcelaLista[]; whatsapp: string | null }) {
  if (parcelas.length === 0) {
    return <p className="rounded-xl border border-linha bg-white p-4 text-xs text-tinta-3">Nenhum pagamento por aqui ainda.</p>
  }
  return (
    <ul className="flex flex-col gap-2">
      {parcelas.map((p) => (
        <li key={p.id} className="rounded-xl border border-linha bg-white p-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <span className="min-w-0">
              <b className="block break-words text-tinta">{p.rotulo}</b>
              <span className="text-tinta-3">{p.vencimento ? `Vence em ${dataCompleta(p.vencimento)}` : 'Sem vencimento'}</span>
            </span>
            <span className="shrink-0 text-right">
              <b className="block text-tinta">{moeda(p.valor)}</b>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PILULA[p.situacao].classe}`}>{PILULA[p.situacao].texto}</span>
            </span>
          </div>
          <Acao token={token} p={p} whatsapp={whatsapp} />
        </li>
      ))}
    </ul>
  )
}
