import type { Situacao } from './situacao'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 123456 → "R$ 1.234,56". */
export function formatarCentavos(c: number): string {
  return brl.format(c / 100)
}

/** Limite de dentistas: nulo = "Sem limite". */
export function rotuloLimite(max: number | null): string {
  return max === null ? 'Sem limite' : String(max)
}

/** Reais digitados ("99,90", "99.9", "1.234,56") → centavos inteiros; null se inválido. */
export function reaisParaCentavos(texto: string): number | null {
  let t = texto.trim().replace(/\s/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

type Filtravel = { nome: string; situacao: Situacao; plano: { id: string } | null }

/** Filtra a lista de clínicas; vazio = sem filtro. A busca ignora acento e caixa. */
export function filtrarClinicas<T extends Filtravel>(
  lista: T[],
  f: { busca: string; situacao: string; plano: string },
): T[] {
  const b = semAcento(f.busca.trim())
  return lista.filter(
    (c) =>
      (!b || semAcento(c.nome).includes(b)) &&
      (!f.situacao || c.situacao === f.situacao) &&
      (!f.plano || c.plano?.id === f.plano),
  )
}

/** 'YYYY-MM-DD' ou ISO → 'DD/MM/AAAA' (data do calendário; sem fuso para 'YYYY-MM-DD'). Vazio → '—'. */
export function formatarData(s: string | null): string {
  if (!s) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`
  return new Date(s).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}

/** Botões do bloco Cobrança: "Gerar assinatura" só sem assinatura, fora de clínica cancelada ou com cancelamento agendado. */
export function acoesCobranca(
  c: { temAssinatura: boolean; cancelaEm: string | null },
  situacao: Situacao,
): { atualizar: boolean; gerar: boolean } {
  return { atualizar: true, gerar: !c.temAssinatura && !c.cancelaEm && situacao !== 'cancelada' }
}

/**
 * Botões dos blocos Situação e Teste, iguais às regras da API: "Estender teste" em teste ou na suspensa pela cobrança
 * sem nenhum pagamento; "Reativar" some onde a situação segue a cobrança (assinatura e atrasada, ou suspensa sem
 * suspensão manual).
 */
export function acoesSituacao(c: {
  situacao: Situacao; manualSuspension: boolean; temAssinatura: boolean; temPaga: boolean
}): { suspender: boolean; reativar: boolean; cancelar: boolean; estenderTeste: boolean } {
  const suspensaPelaCobranca = c.situacao === 'suspensa' && !c.manualSuspension
  const segueCobranca = c.temAssinatura && (c.situacao === 'atrasada' || suspensaPelaCobranca)
  return {
    suspender: c.situacao !== 'cancelada' && c.situacao !== 'suspensa',
    reativar: c.situacao !== 'ativa' && c.situacao !== 'em_teste' && !segueCobranca,
    cancelar: c.situacao !== 'cancelada',
    estenderTeste: c.situacao === 'em_teste' || (suspensaPelaCobranca && !c.temPaga),
  }
}

/** Vencimento sugerido para "Gerar assinatura": o fim do teste, nunca antes de hoje ('YYYY-MM-DD'). */
export function vencimentoPadrao(trialEndsAt: string | null, hoje: string): string {
  return trialEndsAt && trialEndsAt > hoje ? trialEndsAt : hoje
}
