import type { ParcelaPortal } from '@/lib/portal/repo'
import { listarParcelas } from '@/lib/portal/visao'
import { diaMes, moeda } from './formato'

/** Aviso de pagamento em destaque no Início. */
export default function CartaoParcela({ token, parcela, hoje }: { token: string; parcela: ParcelaPortal; hoje: string }) {
  const [p] = listarParcelas([parcela], hoje)
  if (!p) return null
  const atrasada = p.situacao === 'atrasada'
  return (
    <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gengiva-50 bg-gengiva-50 p-3 text-[13px]">
      <p className="min-w-0 text-tinta">
        <b>{p.rotulo} {atrasada ? 'venceu' : 'vence'} dia {diaMes(p.vencimento)}</b> · {moeda(p.valor)}
      </p>
      {p.pagavel ? (
        <a href={`/p/${token}/api/pagamento/${p.id}`} className="font-bold text-gengiva-escuro">Pagar</a>
      ) : (
        <a href={`/p/${token}/pagar`} className="font-bold text-gengiva-escuro">Ver</a>
      )}
    </section>
  )
}
