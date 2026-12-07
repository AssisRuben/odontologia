import type { TratamentoPortal } from '@/lib/portal/repo'
import { dataCompleta } from './formato'

function Bloco({ titulo, itens, feito }: { titulo: string; itens: TratamentoPortal[]; feito: boolean }) {
  return (
    <>
      <h2 className="mx-0.5 text-[11px] font-semibold uppercase tracking-wide text-tinta-3">{titulo}</h2>
      <section className="rounded-xl border border-linha bg-white px-3 py-1">
        {itens.length === 0 ? (
          <p className="py-3 text-xs text-tinta-3">{feito ? 'Nada concluído ainda.' : 'Nada pendente.'}</p>
        ) : (
          <ul>
            {itens.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-2 border-t border-porcelana py-2 text-xs first:border-t-0">
                <span className="min-w-0 break-words text-tinta">{t.procedure}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${feito ? 'bg-petroleo-50 text-petroleo-medio' : 'bg-gengiva-50 text-gengiva-escuro'}`}>
                  {feito ? (t.executado_em ? `Feito · ${dataCompleta(t.executado_em)}` : 'Feito') : t.status === 'in_progress' ? 'Em andamento' : 'Falta'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

export default function ListaTratamento({ falta, feito }: { falta: TratamentoPortal[]; feito: TratamentoPortal[] }) {
  return (
    <>
      <Bloco titulo="Falta fazer" itens={falta} feito={false} />
      <Bloco titulo="Já feito" itens={feito} feito />
    </>
  )
}
