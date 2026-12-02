import { linkSeguro } from '@/lib/assinatura/regras'
import { formatarData } from './formatoAdmin'
import { diasDeTeste, type Situacao } from './situacao'

export type TomFaixa = 'info' | 'alerta' | 'bloqueio'

export interface EntradaFaixa {
  situacao: Situacao
  trialEndsAt: string | null
  somenteLeitura: boolean
  isOwner: boolean
  /** Link da fatura em aberto (GET /api/assinatura); só o Dono o recebe. */
  linkPagamento: string | null
  /** Último dia de acesso de uma assinatura cancelada com período pago. */
  cancelaEm: string | null
  /** Suspensão feita pelo suporte: não é falta de pagamento, então não leva link. */
  manualSuspension?: boolean
}

export interface Faixa {
  tom: TomFaixa
  texto: string
  link?: { href: string; rotulo: string }
}

const SOMENTE_LEITURA = 'O sistema está em modo somente leitura'

/** Texto e tom da faixa de situação da clínica; null quando não há o que avisar. */
export function textoFaixa(s: EntradaFaixa, agora: Date): Faixa | null {
  const href = s.isOwner ? linkSeguro(s.linkPagamento) : null
  const com = (f: Faixa, rotulo: string): Faixa => (href ? { ...f, link: { href, rotulo } } : f)

  if (s.cancelaEm && s.situacao !== 'suspensa' && s.situacao !== 'cancelada') {
    return { tom: 'info', texto: `Assinatura cancelada: o acesso continua até ${formatarData(s.cancelaEm)}.` }
  }
  switch (s.situacao) {
    case 'em_teste': {
      if (s.somenteLeitura) return com({ tom: 'bloqueio', texto: `O teste grátis terminou. ${SOMENTE_LEITURA}.` }, 'Pagar a 1ª mensalidade')
      const dias = diasDeTeste(s.trialEndsAt, agora)
      if (dias === null) return null
      if (dias <= 0) return com({ tom: 'info', texto: 'Último dia do teste grátis.' }, 'Pagar a 1ª mensalidade')
      return com({ tom: 'info', texto: dias === 1 ? 'Teste grátis: falta 1 dia.' : `Teste grátis: faltam ${dias} dias.` }, 'Pagar a 1ª mensalidade')
    }
    case 'atrasada':
      return s.isOwner ? com({ tom: 'alerta', texto: 'Há uma mensalidade em atraso.' }, 'Pagar agora') : null
    case 'suspensa': {
      const f: Faixa = { tom: 'bloqueio', texto: `Conta suspensa. ${SOMENTE_LEITURA}; seus dados continuam disponíveis.` }
      return s.manualSuspension ? f : com(f, 'Pagar agora')
    }
    case 'cancelada':
      return { tom: 'bloqueio', texto: `Conta cancelada. ${SOMENTE_LEITURA}; seus dados continuam disponíveis.` }
    default:
      return null
  }
}

/** Quanto falta (ms) para a sessão de suporte vencer; 0 se já venceu ou a data é inválida. */
export function msAteFimDoSuporte(expiresAt: string, agoraMs: number): number {
  const fim = Date.parse(expiresAt)
  return Number.isNaN(fim) ? 0 : Math.max(0, fim - agoraMs)
}
