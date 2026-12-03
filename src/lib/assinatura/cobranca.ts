import { AsaasAssinaturaError, type AsaasAssinaturaClient } from '@/lib/assinatura/asaas';
import {
  FORMAS, STATUS_PAGOS, fimDoPeriodo, situacaoPelaCobranca, type CobrancaAssinatura, type FormaPagamento,
} from '@/lib/assinatura/regras';
import type { TipoEvento } from '@/lib/plataforma/eventos';
import { hojeSaoPaulo, type Situacao } from '@/lib/plataforma/situacao';

/** Clínica como a cobrança precisa. `documento` vai só para o Asaas: nunca entra em evento nem auditoria. */
export type ClinicaCobranca = {
  id: string;
  nome: string;
  telefone: string | null;
  status: Situacao;
  trialEndsAt: string | null;
  cancelAt: string | null;
  graceDays: number;
  manualSuspension: boolean;
  signupPending: boolean;
  documento: string | null;
  emailCobranca: string | null;
  forma: FormaPagamento | null;
  clienteId: string | null;
  assinaturaId: string | null;
  plano: { id: string; nome: string; precoCentavos: number } | null;
};

export type ResultadoCobranca = { ok: true } | { ok: false; status: 404 | 409 | 422 | 502; error: string };

/** Quem fez a ação: admin da plataforma, ou nulo = sistema (confirmação, webhook, cron) ou a própria clínica. */
export type Quem = { adminUserId: string | null; nome: string | null };

/** Banco e Asaas da cobrança; a implementação real é `createCobrancaDeps` em `./repo`. */
export interface CobrancaDeps {
  /** Cliente do Asaas; lança `AsaasAssinaturaError('no_key')` sem chave configurada. */
  asaas(): AsaasAssinaturaClient;
  carregar(clinicId: string): Promise<ClinicaCobranca | null>;
  /** Grava `asaas_customer_id` só se ainda estiver vazio; false se outro já gravou. */
  salvarClienteSeVazio(clinicId: string, clienteId: string): Promise<boolean>;
  /** Grava `asaas_subscription_id` só se ainda estiver vazio; false se outra já foi gravada. */
  salvarAssinaturaSeVazia(clinicId: string, assinaturaId: string): Promise<boolean>;
  salvar(clinicId: string, colunas: Record<string, unknown>): Promise<void>;
  /** Grava `para` só se a clínica ainda está como foi lida (status, assinatura, sem suspensão manual). */
  salvarSituacaoSeIgual(clinicId: string, de: { status: Situacao; assinaturaId: string | null }, para: Record<string, unknown>): Promise<boolean>;
  /** Upsert por (clinic_id, asaas_payment_id). */
  salvarCobrancas(clinicId: string, cobrancas: CobrancaAssinatura[], assinaturaId: string | null): Promise<void>;
  /** Marca `deleted` as cobranças guardadas da assinatura cujo id não está em `idsVivos`; nunca uma paga. */
  marcarAusentesExcluidas(clinicId: string, assinaturaId: string, idsVivos: string[]): Promise<void>;
  /** Cobranças guardadas da assinatura; com `assinaturaId` nulo, todas as da clínica. */
  cobrancas(clinicId: string, assinaturaId: string | null): Promise<CobrancaAssinatura[]>;
  /** Linha do tempo da clínica; nunca lança. */
  evento(clinicId: string, tipo: TipoEvento, quem: Quem, detalhe: Record<string, unknown>): Promise<void>;
  /** Auditoria do admin; não faz nada sem `quem.adminUserId`. */
  auditoria(quem: Quem, clinicId: string, acao: string, detalhe: Record<string, unknown>): Promise<void>;
}

const SISTEMA: Quem = { adminUserId: null, nome: null };
const DIAS_PARA_APAGAR = 90;
const DATA_RE = /^\d{4}-\d{2}-\d{2}$/;

const NAO_ENCONTRADA = { ok: false, status: 404, error: 'Clínica não encontrada.' } as const;
const CADASTRO_PENDENTE = { ok: false, status: 409, error: 'O cadastro da clínica ainda não foi confirmado.' } as const;
const JA_TEM = { ok: false, status: 409, error: 'A clínica já tem assinatura.' } as const;
const CANCELADA = { ok: false, status: 409, error: 'A clínica está cancelada.' } as const;
const ASSINATURA_CANCELADA = { ok: false, status: 409, error: 'A assinatura foi cancelada.' } as const;
const JA_CANCELANDO = { ok: false, status: 409, error: 'O cancelamento já foi feito.' } as const;
const DATA_INVALIDA = { ok: false, status: 422, error: 'Data de vencimento inválida.' } as const;

/** Converte `AsaasAssinaturaError` em 502; qualquer outro erro (banco) continua subindo. */
function erroAsaas(e: unknown): { ok: false; status: 502; error: string } {
  if (!(e instanceof AsaasAssinaturaError)) throw e;
  return { ok: false, status: 502, error: e.detail ? `Asaas: ${e.detail}` : 'Não foi possível falar com o Asaas. Tente de novo.' };
}

function dataValida(s: string): boolean {
  if (!DATA_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function somaDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const maior = (a: string, b: string) => (a > b ? a : b);

/** Colunas de quando a clínica vira `cancelada`: some do sistema 90 dias depois. */
function colunasCancelada(agora: Date): Record<string, unknown> {
  return { status: 'cancelada', cancelled_at: agora.toISOString(), delete_after: somaDias(hojeSaoPaulo(agora), DIAS_PARA_APAGAR) };
}

/** O Asaas às vezes devolve uma cobrança paga como pendente/vencida (estorno parcial, atraso): mantém a paga guardada. */
export function semRebaixarPagas(novas: CobrancaAssinatura[], guardadas: CobrancaAssinatura[]): CobrancaAssinatura[] {
  const pagas = new Map(guardadas.filter((g) => STATUS_PAGOS.includes(g.status)).map((g) => [g.asaasId, g]));
  return novas.map((n) => {
    const paga = pagas.get(n.asaasId);
    if (!paga || !['PENDING', 'OVERDUE'].includes(n.status)) return n;
    return { ...n, status: paga.status, pagaEm: paga.pagaEm };
  });
}

/**
 * Webhook fora de ordem: um PENDING velho de uma cobrança guardada como OVERDUE com o MESMO vencimento não a volta a
 * pendente (o Asaas só volta uma vencida a pendente mudando o vencimento). Com vencimento diferente (fatura movida), vale.
 */
export function semVoltarAPendente(novas: CobrancaAssinatura[], guardadas: CobrancaAssinatura[]): CobrancaAssinatura[] {
  const vencidas = new Map(guardadas.filter((g) => g.status === 'OVERDUE').map((g) => [g.asaasId, g]));
  return novas.map((n) => {
    const v = vencidas.get(n.asaasId);
    if (!v || n.status !== 'PENDING' || n.vencimento !== v.vencimento) return n;
    return { ...n, status: 'OVERDUE' };
  });
}

async function removerSemFalhar(asaas: AsaasAssinaturaClient, assinaturaId: string): Promise<void> {
  try {
    await asaas.removerAssinatura(assinaturaId);
  } catch (e) {
    console.error('[cobranca] falha ao desfazer a assinatura criada:', (e as Error).message);
  }
}

/**
 * Liga a cobrança mensal no Asaas. Plano sem preço não vai ao Asaas: a clínica em teste passa a `ativa`. O cliente é
 * procurado pela referência (= id da clínica) antes de ser criado e é gravado antes da assinatura; a assinatura ativa
 * do cliente também é adotada antes de criar outra (um timeout pode esconder uma criada). Se outra ativação gravou a
 * assinatura antes, a que esta criou é removida (a adotada não, é a da outra) e devolve 409.
 * Primeiro vencimento: `opts.vencimento` ou o fim do teste, nunca antes de hoje em São Paulo.
 */
export async function ativarCobranca(
  deps: CobrancaDeps,
  clinicId: string,
  opts: { vencimento?: string },
  quem: Quem,
  agora: Date,
): Promise<ResultadoCobranca> {
  if (opts.vencimento !== undefined && !dataValida(opts.vencimento)) return DATA_INVALIDA;
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (c.signupPending) return CADASTRO_PENDENTE;
  if (c.assinaturaId) return JA_TEM;
  if (c.status === 'cancelada') return CANCELADA;
  if (c.cancelAt) return ASSINATURA_CANCELADA;
  if (!c.plano) return { ok: false, status: 422, error: 'A clínica não tem plano.' };

  if (c.plano.precoCentavos <= 0) {
    const libera = c.status === 'em_teste' || (c.status === 'suspensa' && !c.manualSuspension);
    if (libera && await deps.salvarSituacaoSeIgual(clinicId, { status: c.status, assinaturaId: null }, { status: 'ativa' })) {
      await deps.evento(clinicId, 'cobranca', quem, { acao: 'sem_cobranca' });
    }
    return { ok: true };
  }

  if (!c.documento) return { ok: false, status: 422, error: 'Falta o CPF ou CNPJ de cobrança.' };
  if (!c.emailCobranca) return { ok: false, status: 422, error: 'Falta o e-mail de cobrança.' };
  if (!c.forma) return { ok: false, status: 422, error: 'Falta a forma de pagamento.' };

  const hoje = hojeSaoPaulo(agora);
  const vencimento = maior(opts.vencimento ?? c.trialEndsAt ?? hoje, hoje);
  const documento = c.documento;
  const email = c.emailCobranca;
  const forma = c.forma;
  const plano = c.plano;

  let asaas: AsaasAssinaturaClient;
  let assinaturaId: string;
  let criada = false;
  try {
    asaas = deps.asaas();
    let clienteId = c.clienteId;
    if (!clienteId) {
      const cliente = (await asaas.clientePorReferencia(clinicId)) ?? (await asaas.criarCliente({
        nome: c.nome, cpfCnpj: documento, email, telefone: c.telefone ?? undefined, referencia: clinicId,
      }));
      if (await deps.salvarClienteSeVazio(clinicId, cliente.id)) {
        clienteId = cliente.id;
      } else {
        // outra ativação gravou um cliente antes: vale o gravado
        clienteId = (await deps.carregar(clinicId))?.clienteId ?? null;
        if (!clienteId) throw new Error('ativarCobranca: cliente do Asaas sumiu');
      }
    }
    const ativa = await asaas.assinaturaAtivaDoCliente(clienteId, clinicId);
    if (ativa) {
      assinaturaId = ativa.id;
    } else {
      assinaturaId = (await asaas.criarAssinatura({
        clienteId, valorCentavos: plano.precoCentavos, proximoVencimento: vencimento,
        descricao: `Sistema Dental — plano ${plano.nome}`, referencia: clinicId, forma,
      })).id;
      criada = true;
    }
  } catch (e) {
    return erroAsaas(e);
  }

  let gravou: boolean;
  try {
    gravou = await deps.salvarAssinaturaSeVazia(clinicId, assinaturaId);
  } catch (e) {
    // sem o id gravado, uma nova tentativa criaria outra assinatura: desfaz a criada agora
    if (criada) await removerSemFalhar(asaas, assinaturaId);
    throw e;
  }
  if (!gravou) {
    // só remove a criada agora se a gravada é outra: outra ativação pode ter adotado e gravado justamente esta
    if (criada && (await deps.carregar(clinicId))?.assinaturaId !== assinaturaId) await removerSemFalhar(asaas, assinaturaId);
    return JA_TEM;
  }

  await deps.evento(clinicId, 'cobranca', quem, { acao: 'ativada', forma, vencimento });
  await deps.auditoria(quem, clinicId, 'cobranca.ativar', { plano: plano.nome, valorCentavos: plano.precoCentavos, forma, vencimento });
  // a assinatura já está gravada: se a leitura das cobranças falhar (Asaas ou banco), o cron tenta de novo
  try {
    await atualizarDoAsaas(deps, clinicId, agora, quem);
  } catch (e) {
    console.error('[cobranca] falha ao ler as cobranças depois de ativar:', (e as Error).message);
  }
  return { ok: true };
}

/**
 * Recalcula a situação pelas cobranças JÁ GUARDADAS (sem Asaas) e grava se mudou, com compare-and-set. Sem assinatura
 * lê todas as cobranças guardadas da clínica (`situacaoPelaCobranca` só olha `cancelAt` nesse caso): um `cancel_at`
 * passado vira `cancelada`, com `cancelled_at` e `delete_after`.
 */
export async function recalcularSituacao(
  deps: CobrancaDeps,
  clinicId: string,
  agora: Date,
  quem: Quem = SISTEMA,
): Promise<ResultadoCobranca> {
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  const cobrancas = await deps.cobrancas(clinicId, c.assinaturaId);
  const para = situacaoPelaCobranca(
    {
      status: c.status, manualSuspension: c.manualSuspension, temAssinatura: !!c.assinaturaId, graceDays: c.graceDays,
      trialEndsAt: c.trialEndsAt, cancelAt: c.cancelAt,
    },
    cobrancas,
    agora,
  );
  if (para === c.status) return { ok: true };
  const colunas = para === 'cancelada' ? colunasCancelada(agora) : { status: para };
  // se alguém mudou a clínica no meio (cancelamento, suspensão manual), vale a mudança dele
  if (await deps.salvarSituacaoSeIgual(clinicId, { status: c.status, assinaturaId: c.assinaturaId }, colunas)) {
    await deps.evento(clinicId, 'situacao', quem, { de: c.status, para, origem: 'asaas' });
  }
  return { ok: true };
}

/**
 * Reconciliação: busca as cobranças da assinatura no Asaas, grava (sem rebaixar uma paga), marca excluídas as que o
 * Asaas não devolve mais e recalcula a situação. Sem assinatura, só recalcula.
 */
export async function atualizarDoAsaas(
  deps: CobrancaDeps,
  clinicId: string,
  agora: Date,
  quem: Quem = SISTEMA,
): Promise<ResultadoCobranca> {
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (!c.assinaturaId) return recalcularSituacao(deps, clinicId, agora, quem);
  const assinaturaId = c.assinaturaId;
  let novas: CobrancaAssinatura[];
  try {
    novas = await deps.asaas().cobrancasDaAssinatura(assinaturaId);
  } catch (e) {
    return erroAsaas(e);
  }
  const guardadas = await deps.cobrancas(clinicId, assinaturaId);
  await deps.salvarCobrancas(clinicId, semRebaixarPagas(novas, guardadas), assinaturaId);
  await deps.marcarAusentesExcluidas(clinicId, assinaturaId, novas.map((n) => n.asaasId));
  return recalcularSituacao(deps, clinicId, agora, quem);
}

/**
 * Troca de plano: atualiza o valor da assinatura no Asaas (vale da próxima cobrança em diante) ANTES de o plano mudar
 * no banco; quem chama grava o `plan_id` só com `ok`. Sem nenhuma cobrança paga (em teste), as já geradas em aberto
 * (PENDING ou OVERDUE) também passam ao valor novo no Asaas e depois no banco; erro no Asaas → 502 e nada gravado aqui. Sem assinatura, nada a fazer. Plano sem preço encerra a
 * assinatura (Asaas primeiro, 404 aceito), limpa o id e exclui as cobranças em aberto; a situação não muda.
 */
export async function trocarValor(
  deps: CobrancaDeps,
  clinicId: string,
  precoCentavos: number,
  quem: Quem = SISTEMA,
): Promise<ResultadoCobranca> {
  // NaN ou fração nunca chegam ao Asaas (NaN <= 0 é falso e viraria valor inválido lá)
  if (!Number.isInteger(precoCentavos)) return { ok: false, status: 422, error: 'Preço do plano inválido.' };
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (!c.assinaturaId) return { ok: true };
  if (precoCentavos <= 0) {
    try {
      await deps.asaas().removerAssinatura(c.assinaturaId);
    } catch (e) {
      if (!(e instanceof AsaasAssinaturaError && e.kind === 'not_found')) return erroAsaas(e);
    }
    await deps.salvar(clinicId, { asaas_subscription_id: null });
    // a lista de vivas vazia exclui só as em aberto: o repositório nunca exclui uma paga
    await deps.marcarAusentesExcluidas(clinicId, c.assinaturaId, []);
    await deps.evento(clinicId, 'cobranca', quem, { acao: 'encerrada', motivo: 'plano_gratuito' });
    return { ok: true };
  }
  const assinaturaId = c.assinaturaId;
  let lidas: CobrancaAssinatura[];
  const mudadas = new Set<string>();
  try {
    const asaas = deps.asaas();
    await asaas.atualizarAssinatura(assinaturaId, { valorCentavos: precoCentavos });
    lidas = semRebaixarPagas(await asaas.cobrancasDaAssinatura(assinaturaId), await deps.cobrancas(clinicId, assinaturaId));
    // sem nenhuma paga (teste), a 1ª fatura já nasceu (o Asaas gera 40 dias antes): ela também vai ao preço novo
    if (!lidas.some((x) => !x.excluida && STATUS_PAGOS.includes(x.status))) {
      for (const x of lidas) {
        if (x.excluida || !['PENDING', 'OVERDUE'].includes(x.status) || x.valorCentavos === precoCentavos) continue;
        await asaas.atualizarValorCobranca(x.asaasId, precoCentavos);
        mudadas.add(x.asaasId);
      }
    }
  } catch (e) {
    return erroAsaas(e);
  }
  if (mudadas.size) {
    await deps.salvarCobrancas(
      clinicId,
      lidas.map((x) => (mudadas.has(x.asaasId) ? { ...x, valorCentavos: precoCentavos } : x)),
      assinaturaId,
    );
  }
  return { ok: true };
}

/**
 * Muda o próximo vencimento da assinatura no Asaas. O `nextDueDate` só vale para cobranças ainda não geradas: sem
 * nenhuma cobrança paga (teste estendido), cada cobrança viva já gerada em aberto (PENDING ou OVERDUE) também é movida
 * para `data` no Asaas. Tudo no Asaas antes do banco: qualquer erro lá → 502 e nada gravado aqui. Depois grava as
 * cobranças lidas (as movidas com o vencimento novo e como PENDING) e recalcula a situação (`recalcular: false` deixa o
 * recálculo para quem chama, que grava o fim do teste antes). Sem assinatura, nada a fazer.
 */
export async function mudarVencimento(
  deps: CobrancaDeps,
  clinicId: string,
  data: string,
  opts: { recalcular?: boolean; agora?: Date } = {},
): Promise<ResultadoCobranca> {
  if (!dataValida(data)) return DATA_INVALIDA;
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (!c.assinaturaId) return { ok: true };
  const assinaturaId = c.assinaturaId;
  let lidas: CobrancaAssinatura[];
  const movidas = new Set<string>();
  try {
    const asaas = deps.asaas();
    await asaas.atualizarAssinatura(assinaturaId, { proximoVencimento: data });
    lidas = semRebaixarPagas(await asaas.cobrancasDaAssinatura(assinaturaId), await deps.cobrancas(clinicId, assinaturaId));
    if (!lidas.some((x) => !x.excluida && STATUS_PAGOS.includes(x.status))) {
      for (const x of lidas) {
        if (x.excluida || !['PENDING', 'OVERDUE'].includes(x.status) || x.vencimento === data) continue;
        await asaas.atualizarVencimentoCobranca(x.asaasId, data);
        movidas.add(x.asaasId);
      }
    }
  } catch (e) {
    return erroAsaas(e);
  }
  if (lidas.length) {
    await deps.salvarCobrancas(
      clinicId,
      lidas.map((x) => (movidas.has(x.asaasId) ? { ...x, vencimento: data, status: 'PENDING' } : x)),
      assinaturaId,
    );
  }
  if (opts.recalcular === false) return { ok: true };
  return recalcularSituacao(deps, clinicId, opts.agora ?? new Date());
}

/** Troca a forma de pagamento: no Asaas primeiro (se há assinatura), depois `billing_method`. */
export async function trocarForma(
  deps: CobrancaDeps,
  clinicId: string,
  forma: FormaPagamento,
  quem: Quem,
  _agora: Date,
): Promise<ResultadoCobranca> {
  if (!FORMAS.includes(forma)) return { ok: false, status: 422, error: 'Forma de pagamento inválida.' };
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (c.forma === forma) return { ok: true };
  if (c.assinaturaId) {
    try {
      await deps.asaas().atualizarAssinatura(c.assinaturaId, { forma });
    } catch (e) {
      return erroAsaas(e);
    }
  }
  await deps.salvar(clinicId, { billing_method: forma });
  await deps.evento(clinicId, 'cobranca', quem, { acao: 'forma', de: c.forma, para: forma });
  await deps.auditoria(quem, clinicId, 'cobranca.forma', { de: c.forma, para: forma });
  return { ok: true };
}

/**
 * Cancela: remove a assinatura no Asaas (já removida é aceito) e limpa o id. Com período pago ainda por vir
 * (`fimDoPeriodo` >= hoje), grava `cancel_at` e a situação não muda (o recálculo cancela depois); senão a clínica vira
 * `cancelada` na hora. As cobranças pagas guardadas ficam; as em aberto ficam excluídas (o Asaas as apaga com a
 * assinatura).
 */
export async function cancelarAssinatura(
  deps: CobrancaDeps,
  clinicId: string,
  quem: Quem,
  agora: Date,
): Promise<ResultadoCobranca & { cancelaEm?: string | null }> {
  const c = await deps.carregar(clinicId);
  if (!c) return NAO_ENCONTRADA;
  if (c.status === 'cancelada') return CANCELADA;
  if (c.cancelAt) return JA_CANCELANDO;

  // uma cobrança recém-paga que o webhook ainda não trouxe decide entre cancel_at e cancelar na hora; falha aqui não impede
  if (c.assinaturaId) {
    try {
      const r = await atualizarDoAsaas(deps, clinicId, agora, quem);
      if (!r.ok) console.error('[cobranca] não foi possível ler o Asaas antes de cancelar:', r.error);
    } catch (e) {
      console.error('[cobranca] falha ao ler o Asaas antes de cancelar:', (e as Error).message);
    }
  }
  const guardadas = await deps.cobrancas(clinicId, c.assinaturaId);
  if (c.assinaturaId) {
    try {
      await deps.asaas().removerAssinatura(c.assinaturaId);
    } catch (e) {
      if (!(e instanceof AsaasAssinaturaError && e.kind === 'not_found')) return erroAsaas(e);
    }
  }

  const hoje = hojeSaoPaulo(agora);
  const fim = fimDoPeriodo(guardadas, agora);
  const cancelaEm = fim && fim >= hoje ? fim : null;
  if (cancelaEm) await deps.salvar(clinicId, { asaas_subscription_id: null, cancel_at: cancelaEm });
  else await deps.salvar(clinicId, { asaas_subscription_id: null, ...colunasCancelada(agora) });
  if (c.assinaturaId) {
    const pagas = guardadas.filter((g) => STATUS_PAGOS.includes(g.status)).map((g) => g.asaasId);
    await deps.marcarAusentesExcluidas(clinicId, c.assinaturaId, pagas);
  }

  await deps.evento(clinicId, 'cobranca', quem, { acao: 'cancelada', cancelaEm });
  await deps.auditoria(quem, clinicId, 'cobranca.cancelar', { cancelaEm });
  return { ok: true, cancelaEm };
}
