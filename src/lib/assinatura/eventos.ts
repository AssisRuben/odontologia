import { timingSafeEqual } from 'node:crypto';
import { parseCobranca } from '@/lib/assinatura/asaas';
import {
  ativarCobranca, atualizarDoAsaas, recalcularSituacao, semRebaixarPagas, semVoltarAPendente, type CobrancaDeps, type Quem,
} from '@/lib/assinatura/cobranca';
import { hojeSaoPaulo } from '@/lib/plataforma/situacao';

/** Banco do webhook e do cron da assinatura; a implementação real é `createEventoDeps` em `./repo`. */
export interface EventoDeps {
  /** Clínica dona da assinatura (`clinics.asaas_subscription_id`, a atual); null se nenhuma. */
  clinicaPorAssinatura(assinaturaId: string): Promise<string | null>;
  /** Grava o evento; null se o `asaas_event_id` já existia (evento repetido). */
  registrarEvento(e: { asaasEventId: string; clinicId: string | null; evento: string; payload: unknown }): Promise<{ id: string } | null>;
  removerEvento(id: string): Promise<void>;
  marcarProcessado(id: string): Promise<void>;
  /** Clínicas com assinatura e não canceladas. */
  clinicasComAssinatura(): Promise<string[]>;
  /** Confirmadas, sem assinatura, em teste, com forma de pagamento e sem cancelamento marcado. */
  pendentesDeCobranca(): Promise<string[]>;
  /** Sem assinatura, não canceladas, com `cancel_at` anterior a `hoje` ('YYYY-MM-DD', São Paulo). */
  canceladasVencidas(hoje: string): Promise<string[]>;
  /** Cadastros não confirmados (`signup_pending`) criados há mais de 7 dias, com os logins da clínica. */
  cadastrosVencidos(agora: Date): Promise<{ clinicId: string; userIds: string[] }[]>;
  /**
   * Apaga a clínica e os logins dela, só se nenhum login tem o e-mail confirmado: com e-mail confirmado (fora de
   * /auth/confirmar) só tira o `signup_pending` ('confirmado'). 'nada' = a clínica já não estava pendente.
   */
  apagarCadastro(c: { clinicId: string; userIds: string[] }): Promise<'apagado' | 'confirmado' | 'nada'>;
  /** Apaga as tentativas de cadastro com mais de 1 dia (os limites olham no máximo 1 dia). */
  limparTentativas(agora: Date): Promise<void>;
}

export type WebhookDeps = CobrancaDeps & EventoDeps;

export type ResultadoWebhook = { status: 200 | 401 | 500; result?: 'ok' | 'duplicate' | 'ignored' };

type Json = Record<string, unknown>;
const objeto = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);
const texto = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

const SISTEMA: Quem = { adminUserId: null, nome: null };

/** Compara o token do cabeçalho com `ASSINATURA_ASAAS_WEBHOOK_TOKEN` (aparado) em tempo constante; sem token, ninguém passa. */
export function tokenValido(token: string | null): boolean {
  const esperado = process.env.ASSINATURA_ASAAS_WEBHOOK_TOKEN?.trim();
  if (!esperado || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Só os campos sem dado pessoal: nada de cliente, CPF/CNPJ, descrição ou referência. */
function payloadMinimo(evento: string, payment: Json | null): Json {
  if (!payment) return { event: evento };
  const p: Json = {};
  for (const k of ['id', 'status', 'value', 'dueDate', 'invoiceUrl', 'subscription', 'deleted']) if (k in payment) p[k] = payment[k];
  return { event: evento, payment: p };
}

/**
 * Webhook do Asaas da conta do Sistema Dental. Token errado/ausente → 401 sem gravar nada. A clínica é achada SÓ pela
 * `payment.subscription` (que precisa ser a assinatura atual de alguma clínica; senão `ignored`). O evento é gravado em
 * `subscription_events` antes de processar (dedupe pelo `id`: repetido → `duplicate`).
 *
 * Processamento: grava a cobrança do corpo sem rebaixar uma já paga (um PENDING/OVERDUE velho que chega depois do
 * pagamento não volta a clínica para atrasada) e recalcula a situação das cobranças guardadas, sem chamar o Asaas.
 * Erro depois de gravar o evento → o evento é apagado e 500, para a nova entrega não cair como `duplicate`.
 */
export async function processarWebhook(
  token: string | null,
  body: unknown,
  deps: WebhookDeps,
  agora: Date,
): Promise<ResultadoWebhook> {
  if (!tokenValido(token)) return { status: 401 };

  const b = objeto(body);
  const eventId = texto(b?.id);
  const evento = texto(b?.event);
  // sem id não há como deduplicar; uma nova entrega viria igual
  if (!b || !eventId || !evento) return { status: 200, result: 'ignored' };

  const paymentRaw = objeto(b.payment);
  const cobranca = paymentRaw ? parseCobranca(paymentRaw) : null;
  const assinaturaId = texto(paymentRaw?.subscription);

  let clinicId: string | null = null;
  let gravado: { id: string } | null;
  try {
    if (assinaturaId) clinicId = await deps.clinicaPorAssinatura(assinaturaId);
    gravado = await deps.registrarEvento({ asaasEventId: eventId, clinicId, evento, payload: payloadMinimo(evento, paymentRaw) });
  } catch (e) {
    console.error('[webhooks/assinatura] falha ao gravar o evento:', (e as Error).message);
    return { status: 500 };
  }
  if (!gravado) return { status: 200, result: 'duplicate' };

  try {
    if (!clinicId || !cobranca || !assinaturaId) {
      await deps.marcarProcessado(gravado.id);
      return { status: 200, result: 'ignored' };
    }
    const guardadas = await deps.cobrancas(clinicId, assinaturaId);
    await deps.salvarCobrancas(clinicId, semVoltarAPendente(semRebaixarPagas([cobranca], guardadas), guardadas), assinaturaId);
    const r = await recalcularSituacao(deps, clinicId, agora);
    if (!r.ok) throw new Error(`recalcularSituacao: ${r.error}`);
    await deps.marcarProcessado(gravado.id);
    return { status: 200, result: 'ok' };
  } catch (e) {
    console.error('[webhooks/assinatura] falha ao processar o evento:', (e as Error).message);
    try {
      await deps.removerEvento(gravado.id);
    } catch (e2) {
      console.error('[webhooks/assinatura] falha ao apagar o evento não processado:', (e2 as Error).message);
    }
    return { status: 500 };
  }
}

export type ResumoCron = {
  ativadas: number; reconciliadas: number; mudancas: number; apagados: number; confirmados: number; erros: number;
};

/**
 * Rotina de hora em hora. (1) cria a cobrança das clínicas confirmadas que ainda não têm; (2) reconcilia com o Asaas as
 * que têm assinatura (é ela que faz `atrasada → suspensa` com o passar dos dias) e recalcula as sem assinatura cujo
 * `cancel_at` passou; (3) apaga os cadastros não confirmados há mais de 7 dias (com e-mail confirmado por fora, só tira
 * o `signup_pending`: a próxima rodada liga a cobrança); (4) apaga as tentativas de cadastro com mais de 1 dia. Erro
 * numa clínica conta em `erros` e não para as outras.
 */
export async function rodarCron(deps: WebhookDeps, agora: Date): Promise<ResumoCron> {
  const resumo: ResumoCron = { ativadas: 0, reconciliadas: 0, mudancas: 0, apagados: 0, confirmados: 0, erros: 0 };
  const falhou = (contexto: string, e: unknown) => {
    resumo.erros++;
    console.error(`[cron/assinaturas] ${contexto}:`, (e as Error).message);
  };

  const ativadas = new Set<string>();
  try {
    for (const id of await deps.pendentesDeCobranca()) {
      try {
        const r = await ativarCobranca(deps, id, {}, SISTEMA, agora);
        if (r.ok) {
          resumo.ativadas++;
          ativadas.add(id);
        } else if (r.status !== 409) {
          falhou('ativação recusada', new Error(`${r.status} ${r.error}`));
        }
      } catch (e) {
        falhou('ativação', e);
      }
    }
  } catch (e) {
    falhou('lista de pendentes', e);
  }

  /** Roda `passo` e conta uma mudança de situação; 409 não é erro. */
  const comMudanca = async (id: string, passo: () => Promise<{ ok: boolean; status?: number; error?: string }>) => {
    try {
      const antes = (await deps.carregar(id))?.status;
      const r = await passo();
      if (!r.ok) {
        if (r.status !== 409) falhou('situação recusada', new Error(`${r.status} ${r.error}`));
        return;
      }
      resumo.reconciliadas++;
      if (antes && (await deps.carregar(id))?.status !== antes) resumo.mudancas++;
    } catch (e) {
      falhou('reconciliação', e);
    }
  };

  try {
    for (const id of await deps.clinicasComAssinatura()) {
      if (!ativadas.has(id)) await comMudanca(id, () => atualizarDoAsaas(deps, id, agora));
    }
  } catch (e) {
    falhou('lista de assinaturas', e);
  }
  try {
    for (const id of await deps.canceladasVencidas(hojeSaoPaulo(agora))) {
      await comMudanca(id, () => recalcularSituacao(deps, id, agora));
    }
  } catch (e) {
    falhou('lista de cancelamentos', e);
  }

  try {
    for (const c of await deps.cadastrosVencidos(agora)) {
      try {
        const r = await deps.apagarCadastro(c);
        if (r === 'apagado') resumo.apagados++;
        else if (r === 'confirmado') resumo.confirmados++;
      } catch (e) {
        falhou('apagar cadastro', e);
      }
    }
  } catch (e) {
    falhou('lista de cadastros vencidos', e);
  }

  try {
    await deps.limparTentativas(agora);
  } catch (e) {
    falhou('limpar tentativas de cadastro', e);
  }
  return resumo;
}
