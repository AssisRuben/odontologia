import { diasDeTeste, type Situacao } from './situacao'

export type TomFaixa = 'info' | 'alerta' | 'bloqueio'

export interface EntradaFaixa {
  situacao: Situacao
  trialEndsAt: string | null
  somenteLeitura: boolean
  isOwner: boolean
}

const SOMENTE_LEITURA = 'O sistema está em modo somente leitura'

/** Texto e tom da faixa de situação da clínica; null quando não há o que avisar. */
export function textoFaixa(s: EntradaFaixa, agora: Date): { tom: TomFaixa; texto: string } | null {
  switch (s.situacao) {
    case 'em_teste': {
      if (s.somenteLeitura) return { tom: 'bloqueio', texto: `O teste grátis terminou. ${SOMENTE_LEITURA}.` }
      const dias = diasDeTeste(s.trialEndsAt, agora)
      if (dias === null) return null
      if (dias <= 0) return { tom: 'info', texto: 'Último dia do teste grátis.' }
      return { tom: 'info', texto: dias === 1 ? 'Teste grátis: falta 1 dia.' : `Teste grátis: faltam ${dias} dias.` }
    }
    case 'atrasada':
      return s.isOwner ? { tom: 'alerta', texto: 'Há uma mensalidade em atraso.' } : null
    case 'suspensa':
      return { tom: 'bloqueio', texto: `Conta suspensa. ${SOMENTE_LEITURA}; seus dados continuam disponíveis.` }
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
