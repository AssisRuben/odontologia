import { afterEach, describe, expect, it, vi } from 'vitest';
import { AsaasAssinaturaError, createAsaasAssinatura, getAsaasAssinatura, parseCobranca } from '@/lib/assinatura/asaas';

type Chamada = { url: string; init: RequestInit };
type Resposta = { status?: number; body?: unknown } | Error;

function fakeFetch(respostas: Resposta[]) {
  const chamadas: Chamada[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    const r = respostas.shift();
    if (!r) throw new Error('sem resposta programada');
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { impl, chamadas };
}

const cliente = (respostas: Resposta[], environment: 'sandbox' | 'production' = 'sandbox') => {
  const f = fakeFetch(respostas);
  return { api: createAsaasAssinatura({ apiKey: 'k_test', environment, fetchImpl: f.impl }), chamadas: f.chamadas };
};
const corpo = (c: Chamada) => JSON.parse(c.init.body as string);

const pagamento = {
  id: 'pay_1', subscription: 'sub_1', value: 99.9, status: 'PENDING', dueDate: '2026-12-10',
  paymentDate: null, clientPaymentDate: null, invoiceUrl: 'https://sandbox.asaas.com/i/1', deleted: false,
};

const novaAssinatura = { clienteId: 'cus_1', valorCentavos: 9900, proximoVencimento: '2026-12-10', descricao: 'Plano', referencia: 'cli_1' };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('requisição', () => {
  it('envia access_token, User-Agent e usa a URL do ambiente', async () => {
    const s = cliente([{ body: { id: 'cus_1' } }]);
    await s.api.criarCliente({ nome: 'Clínica Exemplo', cpfCnpj: '52998224725', email: 'a@exemplo.com', referencia: 'cli_1' });
    expect(s.chamadas[0].url).toBe('https://api-sandbox.asaas.com/v3/customers');
    const h = s.chamadas[0].init.headers as Record<string, string>;
    expect(h.access_token).toBe('k_test');
    expect(h['User-Agent']).toBe('sistema-dental');

    const p = cliente([{ body: { id: 'cus_1' } }], 'production');
    await p.api.criarCliente({ nome: 'Clínica Exemplo', cpfCnpj: '52998224725', email: 'a@exemplo.com', referencia: 'cli_1' });
    expect(p.chamadas[0].url).toBe('https://api.asaas.com/v3/customers');
  });
});

describe('cliente', () => {
  it('criarCliente manda mobilePhone só com dígitos, só quando há telefone, e notificationDisabled false', async () => {
    const s = cliente([{ body: { id: 'cus_1' } }, { body: { id: 'cus_2' } }]);
    expect(await s.api.criarCliente({
      nome: 'Clínica Exemplo', cpfCnpj: '52998224725', email: 'a@exemplo.com', telefone: '(11) 99999-0000', referencia: 'cli_1',
    })).toEqual({ id: 'cus_1' });
    expect(corpo(s.chamadas[0])).toEqual({
      name: 'Clínica Exemplo', cpfCnpj: '52998224725', email: 'a@exemplo.com', mobilePhone: '11999990000',
      externalReference: 'cli_1', notificationDisabled: false,
    });
    await s.api.criarCliente({ nome: 'C', cpfCnpj: '52998224725', email: 'a@exemplo.com', referencia: 'cli_2' });
    expect(corpo(s.chamadas[1])).not.toHaveProperty('mobilePhone');
  });

  it('atualizarCliente usa PUT em /customers/{id}', async () => {
    const s = cliente([{ body: { id: 'cus_1' } }, { body: { id: 'cus_1' } }]);
    await s.api.atualizarCliente('cus_1', { cpfCnpj: '52998224725', email: 'novo@exemplo.com', telefone: '(11) 99999-0000' });
    expect(s.chamadas[0].url).toMatch(/\/customers\/cus_1$/);
    expect(s.chamadas[0].init.method).toBe('PUT');
    expect(corpo(s.chamadas[0])).toEqual({ cpfCnpj: '52998224725', email: 'novo@exemplo.com', mobilePhone: '11999990000' });
    await s.api.atualizarCliente('cus_1', { cpfCnpj: '52998224725', email: 'novo@exemplo.com' });
    expect(corpo(s.chamadas[1])).toEqual({ cpfCnpj: '52998224725', email: 'novo@exemplo.com' });
  });

  it('atualizarCliente com erro do Asaas lança AsaasAssinaturaError', async () => {
    const s = cliente([{ status: 400, body: { errors: [{ description: 'CPF inválido' }] } }]);
    await expect(s.api.atualizarCliente('cus_1', { cpfCnpj: '1', email: 'a@exemplo.com' }))
      .rejects.toMatchObject({ kind: 'invalid_data', detail: 'CPF inválido' });
  });
});

describe('assinatura', () => {
  it('cartão: CREDIT_CARD, mensal, valor em reais e vencimento', async () => {
    const s = cliente([{ body: { id: 'sub_1' } }]);
    expect(await s.api.criarAssinatura({ ...novaAssinatura, forma: 'cartao' })).toEqual({ id: 'sub_1' });
    expect(s.chamadas[0].url).toMatch(/\/subscriptions$/);
    expect(s.chamadas[0].init.method).toBe('POST');
    expect(corpo(s.chamadas[0])).toEqual({
      customer: 'cus_1', billingType: 'CREDIT_CARD', value: 99, nextDueDate: '2026-12-10',
      cycle: 'MONTHLY', description: 'Plano', externalReference: 'cli_1',
    });
  });

  it('pix_boleto: UNDEFINED; 9990 centavos viram 99.9', async () => {
    const s = cliente([{ body: { id: 'sub_1' } }]);
    await s.api.criarAssinatura({ ...novaAssinatura, valorCentavos: 9990, forma: 'pix_boleto' });
    expect(corpo(s.chamadas[0]).billingType).toBe('UNDEFINED');
    expect(corpo(s.chamadas[0]).value).toBe(99.9);
  });

  it('nenhum corpo enviado leva dado de cartão', async () => {
    const s = cliente([{ body: { id: 'cus_1' } }, { body: { id: 'sub_1' } }, { body: {} }, { body: {} }]);
    await s.api.criarCliente({ nome: 'C', cpfCnpj: '52998224725', email: 'a@exemplo.com', referencia: 'cli_1' });
    await s.api.criarAssinatura({ ...novaAssinatura, forma: 'cartao' });
    await s.api.atualizarAssinatura('sub_1', { valorCentavos: 100, proximoVencimento: '2026-12-20', forma: 'cartao' });
    await s.api.atualizarCliente('cus_1', { cpfCnpj: '52998224725', email: 'a@exemplo.com' });
    for (const c of s.chamadas) {
      const json = c.init.body as string;
      for (const chave of ['creditCard', 'creditCardHolderInfo', 'creditCardToken']) {
        expect(json).not.toContain(chave);
      }
    }
  });

  it('atualizarAssinatura com vencimento ou forma atualiza as pendentes', async () => {
    const s = cliente([{ body: {} }, { body: {} }]);
    await s.api.atualizarAssinatura('sub_1', { proximoVencimento: '2026-12-20' });
    expect(s.chamadas[0].url).toMatch(/\/subscriptions\/sub_1$/);
    expect(s.chamadas[0].init.method).toBe('PUT');
    expect(corpo(s.chamadas[0])).toEqual({ nextDueDate: '2026-12-20', updatePendingPayments: true });
    await s.api.atualizarAssinatura('sub_1', { forma: 'pix_boleto' });
    expect(corpo(s.chamadas[1])).toEqual({ billingType: 'UNDEFINED', updatePendingPayments: true });
  });

  it('atualizarAssinatura só com valor não mexe nas pendentes', async () => {
    const s = cliente([{ body: {} }]);
    await s.api.atualizarAssinatura('sub_1', { valorCentavos: 14900 });
    expect(corpo(s.chamadas[0])).toEqual({ value: 149, updatePendingPayments: false });
  });

  it('removerAssinatura usa DELETE', async () => {
    const s = cliente([{ body: { deleted: true, id: 'sub_1' } }]);
    await s.api.removerAssinatura('sub_1');
    expect(s.chamadas[0].url).toMatch(/\/subscriptions\/sub_1$/);
    expect(s.chamadas[0].init.method).toBe('DELETE');
  });

  it('atualizarVencimentoCobranca usa PUT /payments/{id} só com dueDate', async () => {
    const s = cliente([{ body: { id: 'pay_1' } }]);
    await s.api.atualizarVencimentoCobranca('pay_1', '2026-12-20');
    expect(s.chamadas[0].url).toBe('https://api-sandbox.asaas.com/v3/payments/pay_1');
    expect(s.chamadas[0].init.method).toBe('PUT');
    expect(corpo(s.chamadas[0])).toEqual({ dueDate: '2026-12-20' });
  });

  it('atualizarVencimentoCobranca: erro do Asaas sobe como AsaasAssinaturaError', async () => {
    const s = cliente([{ status: 400, body: { errors: [{ description: 'Cobrança já paga' }] } }]);
    const e = await s.api.atualizarVencimentoCobranca('pay_1', '2026-12-20').then(() => null, (x) => x as AsaasAssinaturaError);
    expect(e?.kind).toBe('invalid_data');
    expect(e?.detail).toBe('Cobrança já paga');
  });

  it('atualizarValorCobranca usa PUT /payments/{id} só com value em reais', async () => {
    const s = cliente([{ body: { id: 'pay_1' } }]);
    await s.api.atualizarValorCobranca('pay_1', 19990);
    expect(s.chamadas[0].url).toBe('https://api-sandbox.asaas.com/v3/payments/pay_1');
    expect(s.chamadas[0].init.method).toBe('PUT');
    expect(corpo(s.chamadas[0])).toEqual({ value: 199.9 });
  });

  it('cobrancasDaAssinatura junta as páginas enquanto hasMore', async () => {
    const s = cliente([
      { body: { data: [pagamento], hasMore: true } },
      { body: { data: [{ ...pagamento, id: 'pay_2' }], hasMore: false } },
    ]);
    const r = await s.api.cobrancasDaAssinatura('sub_1');
    expect(r.map((c) => c.asaasId)).toEqual(['pay_1', 'pay_2']);
    expect(s.chamadas[0].url).toContain('/subscriptions/sub_1/payments?offset=0&limit=100');
    expect(s.chamadas[1].url).toContain('offset=100&limit=100');
  });

  it('cobrancasDaAssinatura para numa página vazia mesmo com hasMore true', async () => {
    const s = cliente([
      { body: { data: [pagamento], hasMore: true } },
      { body: { data: [], hasMore: true } },
      { body: { data: [{ ...pagamento, id: 'pay_x' }], hasMore: false } },
    ]);
    const r = await s.api.cobrancasDaAssinatura('sub_1');
    expect(r.map((c) => c.asaasId)).toEqual(['pay_1']);
    expect(s.chamadas).toHaveLength(2);
  });
});

describe('busca por referência', () => {
  it('clientePorReferencia consulta por externalReference e ignora excluídos', async () => {
    const s = cliente([{ body: { data: [{ id: 'cus_0', deleted: true }, { id: 'cus_1', deleted: false }], hasMore: false } }]);
    expect(await s.api.clientePorReferencia('cli 1')).toEqual({ id: 'cus_1' });
    expect(s.chamadas[0].url).toBe('https://api-sandbox.asaas.com/v3/customers?externalReference=cli%201');
    expect(s.chamadas[0].init.method).toBe('GET');
  });
  it('clientePorReferencia sem resultado devolve null', async () => {
    expect(await cliente([{ body: { data: [], hasMore: false } }]).api.clientePorReferencia('cli_1')).toBeNull();
  });
  it('assinaturaAtivaDoCliente filtra cliente, referência e ACTIVE e ignora excluídas', async () => {
    const s = cliente([{ body: { data: [{ id: 'sub_0', deleted: true }, { id: 'sub_1', deleted: false }] } }]);
    expect(await s.api.assinaturaAtivaDoCliente('cus_1', 'cli_1')).toEqual({ id: 'sub_1' });
    expect(s.chamadas[0].url).toBe(
      'https://api-sandbox.asaas.com/v3/subscriptions?customer=cus_1&externalReference=cli_1&status=ACTIVE',
    );
  });
  it('sem resultado devolve null; resposta sem data é unavailable', async () => {
    expect(await cliente([{ body: { data: [] } }]).api.assinaturaAtivaDoCliente('cus_1', 'cli_1')).toBeNull();
    const e = await cliente([{ body: {} }]).api.assinaturaAtivaDoCliente('cus_1', 'cli_1').then(() => null, (x) => x as AsaasAssinaturaError);
    expect(e).toBeInstanceOf(AsaasAssinaturaError);
    expect(e?.kind).toBe('unavailable');
  });
});

describe('erros', () => {
  const tentar = async (r: Resposta) => {
    const s = cliente([r]);
    return s.api.removerAssinatura('sub_1').then(() => null, (e) => e as AsaasAssinaturaError);
  };

  it('401 vira invalid_key', async () => {
    const e = await tentar({ status: 401, body: { errors: [{ description: 'Chave inválida' }] } });
    expect(e).toBeInstanceOf(AsaasAssinaturaError);
    expect(e?.kind).toBe('invalid_key');
  });
  it('400 vira invalid_data com a descrição do Asaas', async () => {
    const e = await tentar({ status: 400, body: { errors: [{ description: 'O CPF/CNPJ informado é inválido.' }] } });
    expect(e?.kind).toBe('invalid_data');
    expect(e?.detail).toBe('O CPF/CNPJ informado é inválido.');
  });
  it('404 vira not_found', async () => {
    expect((await tentar({ status: 404, body: {} }))?.kind).toBe('not_found');
  });
  it('500 e falha de rede viram unavailable', async () => {
    expect((await tentar({ status: 500, body: {} }))?.kind).toBe('unavailable');
    expect((await tentar(new TypeError('fetch failed')))?.kind).toBe('unavailable');
  });
  it('demora acima de 15 s vira timeout', async () => {
    vi.useFakeTimers();
    const impl = ((_u: string, init: RequestInit) =>
      new Promise((_, rej) => {
        init.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
      })) as unknown as typeof fetch;
    const api = createAsaasAssinatura({ apiKey: 'k', environment: 'sandbox', fetchImpl: impl });
    const p = api.removerAssinatura('sub_1').then(() => null, (e) => e as AsaasAssinaturaError);
    await vi.advanceTimersByTimeAsync(15_001);
    expect((await p)?.kind).toBe('timeout');
  });
});

describe('getAsaasAssinatura', () => {
  it('sem chave dá no_key', () => {
    vi.stubEnv('ASSINATURA_ASAAS_API_KEY', '');
    try {
      getAsaasAssinatura();
      expect.unreachable();
    } catch (e) {
      expect((e as AsaasAssinaturaError).kind).toBe('no_key');
    }
  });
  it('com chave devolve o cliente', () => {
    vi.stubEnv('ASSINATURA_ASAAS_API_KEY', 'k');
    vi.stubEnv('ASSINATURA_ASAAS_ENV', 'production');
    expect(typeof getAsaasAssinatura().criarCliente).toBe('function');
  });
});

describe('parseCobranca', () => {
  it('converte reais em centavos e mantém excluida com status PENDING', () => {
    expect(parseCobranca({ ...pagamento, deleted: true })).toEqual({
      asaasId: 'pay_1', vencimento: '2026-12-10', valorCentavos: 9990, status: 'PENDING',
      link: 'https://sandbox.asaas.com/i/1', pagaEm: null, excluida: true,
    });
  });
  it('prefere paymentDate e cai em clientPaymentDate', () => {
    expect(parseCobranca({ ...pagamento, paymentDate: '2026-12-11', clientPaymentDate: '2026-12-10' })?.pagaEm).toBe('2026-12-11');
    expect(parseCobranca({ ...pagamento, clientPaymentDate: '2026-12-10' })?.pagaEm).toBe('2026-12-10');
  });
  it('devolve null sem id, vencimento ou status', () => {
    expect(parseCobranca({ ...pagamento, id: undefined })).toBeNull();
    expect(parseCobranca({ ...pagamento, dueDate: null })).toBeNull();
    expect(parseCobranca({ ...pagamento, status: '' })).toBeNull();
    expect(parseCobranca(null)).toBeNull();
  });
  it('arredonda 19.99 para 1999 centavos', () => {
    expect(parseCobranca({ ...pagamento, value: 19.99 })?.valorCentavos).toBe(1999);
  });
});
