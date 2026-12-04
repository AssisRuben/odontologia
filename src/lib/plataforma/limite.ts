/** Mensagem amigável quando o insert de profissional estoura o limite do plano; null para outros erros. */
export function mensagemLimiteDentistas(err: { message?: string; hint?: string | null; details?: string | null }): string | null {
  if (!err.message?.includes('LIMITE_PROFISSIONAIS')) return null
  const n = /\d+/.exec(err.hint ?? '')?.[0]
  return n
    ? `Seu plano permite até ${n} dentistas. Fale com o suporte para mudar de plano.`
    : 'Seu plano atingiu o limite de dentistas. Fale com o suporte para mudar de plano.'
}
