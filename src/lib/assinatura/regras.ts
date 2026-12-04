import { hojeSaoPaulo, type Situacao } from '@/lib/plataforma/situacao';

export type FormaPagamento = 'cartao' | 'pix_boleto';

export const FORMAS: readonly FormaPagamento[] = ['cartao', 'pix_boleto'];

export const ROTULO_FORMA: Record<FormaPagamento, string> = {
  cartao: 'Cartão de crédito',
  pix_boleto: 'Pix ou boleto',
};

/** Tipo de cobrança do Asaas: cartão fixo; Pix ou boleto deixa o cliente escolher na fatura. */
export function billingTypeDe(f: FormaPagamento): 'CREDIT_CARD' | 'UNDEFINED' {
  return f === 'cartao' ? 'CREDIT_CARD' : 'UNDEFINED';
}

/** Cobrança da assinatura como as regras precisam (status atual no Asaas). Datas 'YYYY-MM-DD'. */
export type CobrancaAssinatura = {
  asaasId: string;
  vencimento: string;
  valorCentavos: number;
  status: string;
  link: string | null;
  pagaEm: string | null;
  excluida: boolean;
};

export const STATUS_PAGOS: readonly string[] = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];

export const ROTULO_STATUS_COBRANCA: Record<string, string> = {
  PENDING: 'Em aberto',
  OVERDUE: 'Vencida',
  RECEIVED: 'Paga',
  CONFIRMED: 'Paga',
  RECEIVED_IN_CASH: 'Paga',
  REFUNDED: 'Estornada',
};

/** Rótulo do status da cobrança; status desconhecido mostra o próprio código. */
export function rotuloStatusCobranca(status: string): string {
  return ROTULO_STATUS_COBRANCA[status] ?? status;
}

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const viva = (c: CobrancaAssinatura) => !c.excluida;
const paga = (c: CobrancaAssinatura) => viva(c) && STATUS_PAGOS.includes(c.status);
const vencida = (c: CobrancaAssinatura) => viva(c) && c.status === 'OVERDUE';
const pendente = (c: CobrancaAssinatura) => viva(c) && c.status === 'PENDING';
const porVencimento = (a: CobrancaAssinatura, b: CobrancaAssinatura) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0);

/**
 * Situação da clínica pelas cobranças da assinatura. Ordem: cancelada/suspensão manual não mudam; cancelAt passado
 * cancela; sem assinatura não muda; vencida (sem nenhuma paga, ou vencida há graceDays dias ou mais) suspende, senão
 * atrasada; com paga, ativa; teste vencido suspende; senão igual.
 */
export function situacaoPelaCobranca(
  c: { status: Situacao; manualSuspension: boolean; temAssinatura: boolean; graceDays: number; trialEndsAt: string | null; cancelAt: string | null },
  cobrancas: CobrancaAssinatura[],
  agora: Date,
): Situacao {
  if (c.status === 'cancelada' || c.manualSuspension) return c.status;
  const hoje = hojeSaoPaulo(agora);
  if (c.cancelAt && hoje > c.cancelAt) return 'cancelada';
  if (!c.temAssinatura) return c.status;
  const vencidas = cobrancas.filter(vencida).sort(porVencimento);
  if (vencidas.length) {
    if (!cobrancas.some(paga)) return 'suspensa';
    return diasEntre(vencidas[0].vencimento, hoje) >= c.graceDays ? 'suspensa' : 'atrasada';
  }
  if (cobrancas.some(paga)) return 'ativa';
  if (c.status === 'em_teste' && c.trialEndsAt && c.trialEndsAt < hoje) return 'suspensa';
  return c.status;
}

/** Cobrança para o link Pagar: a vencida mais antiga, senão a pendente mais próxima; excluídas são ignoradas. */
export function cobrancaEmAberto(cobrancas: CobrancaAssinatura[]): CobrancaAssinatura | null {
  return cobrancas.filter(vencida).sort(porVencimento)[0] ?? cobrancas.filter(pendente).sort(porVencimento)[0] ?? null;
}

/** Só links https do Asaas viram botão Pagar. */
export function linkSeguro(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Soma 1 mês de calendário a 'YYYY-MM-DD' (dia inexistente vira o último do mês) e subtrai 1 dia. */
function umMesMenosUmDia(data: string): string {
  const [a, m, d] = data.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  const alvo = Date.UTC(a, m, Math.min(d, ultimo));
  return new Date(alvo - 86_400_000).toISOString().slice(0, 10);
}

/**
 * Último dia coberto pelo que já foi pago: dia anterior ao vencimento pendente mais próximo; sem pendente, vencimento
 * da última paga + 1 mês - 1 dia. Sem nenhuma paga, ou com alguma vencida (período atual não pago), null.
 */
export function fimDoPeriodo(cobrancas: CobrancaAssinatura[], _agora: Date): string | null {
  if (!cobrancas.some(paga) || cobrancas.some(vencida)) return null;
  const proxima = cobrancas.filter(pendente).sort(porVencimento)[0];
  if (proxima) return new Date(Date.parse(`${proxima.vencimento}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const ultimaPaga = cobrancas.filter(paga).sort(porVencimento).at(-1);
  return ultimaPaga ? umMesMenosUmDia(ultimaPaga.vencimento) : null;
}
