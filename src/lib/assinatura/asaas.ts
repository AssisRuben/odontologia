/**
 * Cliente da conta Asaas do próprio Sistema Dental (assinatura das clínicas). Só no servidor.
 * Separado de src/lib/payments/asaas.ts (cobrança de pacientes, conta de cada clínica).
 * Nunca envia dado de cartão: a assinatura nasce sem cartão e o cliente o informa na fatura do Asaas.
 * Os textos dos erros são técnicos: quem chama traduz pelo `kind` e mostra `detail` ao admin.
 */
import { billingTypeDe, type CobrancaAssinatura, type FormaPagamento } from './regras';

const TIMEOUT_MS = 15_000;
const USER_AGENT = 'sistema-dental';
const PAGINA = 100;

const BASE_URLS = {
  sandbox: 'https://api-sandbox.asaas.com/v3',
  production: 'https://api.asaas.com/v3',
} as const;

export type AsaasAssinaturaErrorKind = 'no_key' | 'invalid_key' | 'invalid_data' | 'not_found' | 'unavailable' | 'timeout';

export class AsaasAssinaturaError extends Error {
  kind: AsaasAssinaturaErrorKind;
  detail?: string;
  constructor(kind: AsaasAssinaturaErrorKind, detail?: string) {
    super(`asaas-assinatura:${kind}`);
    this.name = 'AsaasAssinaturaError';
    this.kind = kind;
    this.detail = detail;
  }
}

export interface AsaasAssinaturaClient {
  criarCliente(c: { nome: string; cpfCnpj: string; email: string; telefone?: string; referencia: string }): Promise<{ id: string }>;
  /** Atualiza CPF/CNPJ, e-mail e telefone de um cliente que já existe. */
  atualizarCliente(id: string, c: { cpfCnpj: string; email: string; telefone?: string }): Promise<void>;
  /** Cliente não excluído com este `externalReference` (retomar cadastro interrompido). */
  clientePorReferencia(referencia: string): Promise<{ id: string } | null>;
  criarAssinatura(a: {
    clienteId: string;
    valorCentavos: number;
    proximoVencimento: string;
    descricao: string;
    referencia: string;
    forma: FormaPagamento;
  }): Promise<{ id: string }>;
  /** Assinatura ACTIVE, não excluída, do cliente com este `externalReference`. */
  assinaturaAtivaDoCliente(clienteId: string, referencia: string): Promise<{ id: string } | null>;
  /** Só valor: vale da próxima cobrança em diante. Vencimento ou forma: também as cobranças pendentes. */
  atualizarAssinatura(id: string, a: { valorCentavos?: number; proximoVencimento?: string; forma?: FormaPagamento }): Promise<void>;
  removerAssinatura(id: string): Promise<void>;
  /** Muda o vencimento de uma cobrança já gerada (o `nextDueDate` da assinatura não mexe nela). */
  atualizarVencimentoCobranca(paymentId: string, data: string): Promise<void>;
  /** Muda o valor de uma cobrança já gerada (o valor da assinatura não mexe nela). */
  atualizarValorCobranca(paymentId: string, valorCentavos: number): Promise<void>;
  cobrancasDaAssinatura(id: string): Promise<CobrancaAssinatura[]>;
}

type Json = Record<string, unknown>;

const objeto = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null);
const texto = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const reais = (centavos: number) => Math.round(centavos) / 100;

/** Converte um objeto `payment` do Asaas (também usado pelo webhook); null se faltar o essencial. */
export function parseCobranca(raw: unknown): CobrancaAssinatura | null {
  const p = objeto(raw);
  if (!p) return null;
  const asaasId = texto(p.id);
  const vencimento = texto(p.dueDate);
  const status = texto(p.status);
  const value = numero(p.value);
  if (!asaasId || !vencimento || !status || value === null) return null;
  return {
    asaasId,
    vencimento,
    valorCentavos: Math.round(value * 100),
    status,
    link: texto(p.invoiceUrl),
    pagaEm: texto(p.paymentDate) ?? texto(p.clientPaymentDate),
    excluida: p.deleted === true,
  };
}

export function createAsaasAssinatura(opts: {
  apiKey: string;
  environment: 'sandbox' | 'production';
  fetchImpl?: typeof fetch;
}): AsaasAssinaturaClient {
  const base = BASE_URLS[opts.environment];
  const doFetch = opts.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));

  async function chamar(method: string, path: string, body?: unknown): Promise<unknown> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await doFetch(`${base}${path}`, {
          method,
          headers: { access_token: opts.apiKey, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (ctrl.signal.aborted || (e as Error)?.name === 'AbortError') throw new AsaasAssinaturaError('timeout');
        throw new AsaasAssinaturaError('unavailable');
      }
      let json: unknown = null;
      try {
        json = JSON.parse(await res.text());
      } catch {
        json = null;
      }
      if (res.ok) return json;

      const erros = objeto(json)?.errors;
      const detail = texto(objeto(Array.isArray(erros) ? erros[0] : null)?.description) ?? undefined;
      if (res.status === 401 || res.status === 403) throw new AsaasAssinaturaError('invalid_key', detail);
      if (res.status === 400 || res.status === 422) throw new AsaasAssinaturaError('invalid_data', detail);
      if (res.status === 404) throw new AsaasAssinaturaError('not_found', detail);
      throw new AsaasAssinaturaError('unavailable', detail);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Primeiro item não excluído de uma lista `{ data: [...] }` (só a primeira página). */
  const primeiroVivo = (json: unknown): { id: string } | null => {
    const data = objeto(json)?.data;
    if (!Array.isArray(data)) throw new AsaasAssinaturaError('unavailable', 'lista sem data');
    for (const raw of data) {
      const item = objeto(raw);
      const id = texto(item?.id);
      if (id && item?.deleted !== true) return { id };
    }
    return null;
  };

  const idDe = (json: unknown): string => {
    const id = texto(objeto(json)?.id);
    if (!id) throw new AsaasAssinaturaError('unavailable', 'resposta sem id');
    return id;
  };

  return {
    async criarCliente(c) {
      const telefone = c.telefone?.replace(/\D/g, '');
      const json = await chamar('POST', '/customers', {
        name: c.nome,
        cpfCnpj: c.cpfCnpj,
        email: c.email,
        ...(telefone ? { mobilePhone: telefone } : {}),
        externalReference: c.referencia,
        notificationDisabled: false,
      });
      return { id: idDe(json) };
    },

    async atualizarCliente(id, c) {
      const telefone = c.telefone?.replace(/\D/g, '');
      await chamar('PUT', `/customers/${encodeURIComponent(id)}`, {
        cpfCnpj: c.cpfCnpj,
        email: c.email,
        ...(telefone ? { mobilePhone: telefone } : {}),
      });
    },

    async clientePorReferencia(referencia) {
      return primeiroVivo(await chamar('GET', `/customers?externalReference=${encodeURIComponent(referencia)}`));
    },

    async criarAssinatura(a) {
      const json = await chamar('POST', '/subscriptions', {
        customer: a.clienteId,
        billingType: billingTypeDe(a.forma),
        value: reais(a.valorCentavos),
        nextDueDate: a.proximoVencimento,
        cycle: 'MONTHLY',
        description: a.descricao,
        externalReference: a.referencia,
      });
      return { id: idDe(json) };
    },

    async assinaturaAtivaDoCliente(clienteId, referencia) {
      const q = `customer=${encodeURIComponent(clienteId)}&externalReference=${encodeURIComponent(referencia)}&status=ACTIVE`;
      return primeiroVivo(await chamar('GET', `/subscriptions?${q}`));
    },

    async atualizarAssinatura(id, a) {
      await chamar('PUT', `/subscriptions/${encodeURIComponent(id)}`, {
        ...(a.valorCentavos !== undefined ? { value: reais(a.valorCentavos) } : {}),
        ...(a.proximoVencimento !== undefined ? { nextDueDate: a.proximoVencimento } : {}),
        ...(a.forma !== undefined ? { billingType: billingTypeDe(a.forma) } : {}),
        updatePendingPayments: a.proximoVencimento !== undefined || a.forma !== undefined,
      });
    },

    async removerAssinatura(id) {
      await chamar('DELETE', `/subscriptions/${encodeURIComponent(id)}`);
    },

    async atualizarVencimentoCobranca(paymentId, data) {
      await chamar('PUT', `/payments/${encodeURIComponent(paymentId)}`, { dueDate: data });
    },

    async atualizarValorCobranca(paymentId, valorCentavos) {
      await chamar('PUT', `/payments/${encodeURIComponent(paymentId)}`, { value: reais(valorCentavos) });
    },

    async cobrancasDaAssinatura(id) {
      const saida: CobrancaAssinatura[] = [];
      for (let offset = 0; ; offset += PAGINA) {
        const json = await chamar('GET', `/subscriptions/${encodeURIComponent(id)}/payments?offset=${offset}&limit=${PAGINA}`);
        const data = objeto(json)?.data;
        if (!Array.isArray(data)) throw new AsaasAssinaturaError('unavailable', 'lista sem data');
        for (const raw of data) {
          const c = parseCobranca(raw);
          if (!c) throw new AsaasAssinaturaError('unavailable', 'cobrança inválida na lista');
          saida.push(c);
        }
        // página vazia encerra mesmo com hasMore: evita laço sem fim se o Asaas responder errado
        if (objeto(json)?.hasMore !== true || data.length === 0) return saida;
      }
    },
  };
}

/** Cliente da conta do Sistema Dental, lendo o ambiente a cada chamada. Só o valor exato `production` usa produção. */
export function getAsaasAssinatura(): AsaasAssinaturaClient {
  const apiKey = process.env.ASSINATURA_ASAAS_API_KEY;
  if (!apiKey) throw new AsaasAssinaturaError('no_key');
  const environment = process.env.ASSINATURA_ASAAS_ENV === 'production' ? 'production' : 'sandbox';
  return createAsaasAssinatura({ apiKey, environment });
}
