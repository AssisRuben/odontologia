import { ROTULO_SITUACAO, type Situacao } from '@/lib/plataforma/situacao'

const COR: Record<Situacao, string> = {
  em_teste: 'bg-petroleo-50 text-petroleo',
  ativa: 'bg-[#D1FAE5] text-[#065F46]',
  atrasada: 'bg-[#FEF3C7] text-[#92400E]',
  suspensa: 'bg-gengiva-50 text-gengiva-escuro',
  cancelada: 'bg-porcelana text-tinta-3',
}

/** Selo da situação; "Teste vencido" quando em teste e bloqueada. */
export function SeloSituacao({ situacao, bloqueada }: { situacao: Situacao; bloqueada: boolean }) {
  const vencido = situacao === 'em_teste' && bloqueada
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${vencido ? COR.suspensa : COR[situacao]}`}>
      {vencido ? 'Teste vencido' : ROTULO_SITUACAO[situacao]}
    </span>
  )
}
