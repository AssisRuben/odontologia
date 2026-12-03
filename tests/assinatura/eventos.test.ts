import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { processarWebhook, rodarCron, tokenValido, type WebhookDeps } from '@/lib/assinatura/eventos';
import type { ClinicaCobranca, Quem } from '@/lib/assinatura/cobranca';
import type { AsaasAssinaturaClient } from '@/lib/assinatura/asaas';
import { STATUS_PAGOS, type CobrancaAssinatura } from '@/lib/assinatura/regras';

const AGORA = new Date('2026-12-01T15:00:00Z');
const TOKEN = 'token-de-teste';

const base: ClinicaCobranca = {
  id: 'cli-1', nome: 'Clínica Sorriso Exemplo', telefone: null, status: 'ativa', trialEndsAt: '2026-11-01', cancelAt: null,
  graceDays: 10, manualSuspension: false, signupPending: false, documento: '52998224725', emailCobranca: 'dono@exemplo.com',
  forma: 'cartao', clienteId: 'cus_1', assinaturaId: 'sub_1', plano: { id: 'plan-1', nome: 'Essencial', precoCentavos: 9900 },
};

const cob = (over: Partial<CobrancaAssinatura> & { asaasId: string }): CobrancaAssinatura => ({
  vencimento: '2026-11-20', valorCentavos: 9900, status: 'PENDING', link: null, pagaEm: null, excluida: false, ...over,
});

type Guardada = CobrancaAssinatura & { clinicId: string };

/** Deps em memória, com várias clínicas; `asaasCobrancas` é o que o Asaas devolve por assinatura. */
function mkDeps(clinicas: Partial<ClinicaCobranca>[], asaasCobrancas: Record<string, CobrancaAssinatura[]> = {}) {
  const estado = {
    clinicas: new Map(clinicas.map((c) => [c.id!, { ...base, ...c } as ClinicaCobranca & Record<string, unknown>])),
    cobrancas: [] as Guardada[],
    eventos: [] as { id: string; asaasEventId: string; clinicId: string | null; evento: string; payload: unknown; processado: boolean }[],
    criadas: [] as string[],
    apagados: [] as string[],
  };
  const aplicar = (id: string, colunas: Record<string, unknown>) => {
    const c = estado.clinicas.get(id)!;
    for (const [k, v] of Object.entries(colunas)) {
      if (k === 'status') c.status = v as ClinicaCobranca['status'];
      else if (k === 'asaas_subscription_id') c.assinaturaId = v as string | null;
      else if (k === 'cancel_at') c.cancelAt = v as string | null;
      else c[k] = v;
    }
  };
  const asaas = {
    clientePorReferencia: vi.fn(async () => null),
    criarCliente: vi.fn(async () => ({ id: 'cus_9' })),
    assinaturaAtivaDoCliente: vi.fn(async () => null),
    criarAssinatura: vi.fn(async (a: { referencia: string }) => {
      estado.criadas.push(a.referencia);
      return { id: `sub_${a.referencia}` };
    }),
    cobrancasDaAssinatura: vi.fn(async (id: string) => asaasCobrancas[id] ?? []),
  } as unknown as AsaasAssinaturaClient;
  const deps = {
    asaas: () => asaas,
    carregar: vi.fn(async (id: string) => { const c = estado.clinicas.get(id); return c ? { ...c } : null; }),
    salvarClienteSeVazio: vi.fn(async (id: string, cli: string) => {
      const c = estado.clinicas.get(id)!;
      if (c.clienteId) return false;
      c.clienteId = cli;
      return true;
    }),
    salvarAssinaturaSeVazia: vi.fn(async (id: string, sub: string) => {
      const c = estado.clinicas.get(id)!;
      if (c.assinaturaId) return false;
      c.assinaturaId = sub;
      return true;
    }),
    salvar: vi.fn(async (id: string, colunas: Record<string, unknown>) => aplicar(id, colunas)),
    salvarSituacaoSeIgual: vi.fn(async (id: string, de: { status: string; assinaturaId: string | null }, para: Record<string, unknown>) => {
      const c = estado.clinicas.get(id)!;
      if (c.status !== de.status || c.manualSuspension || c.assinaturaId !== de.assinaturaId) return false;
      aplicar(id, para);
      return true;
    }),
    salvarCobrancas: vi.fn(async (id: string, lista: CobrancaAssinatura[]) => {
      for (const n of lista) {
        const i = estado.cobrancas.findIndex((g) => g.clinicId === id && g.asaasId === n.asaasId);
        if (i >= 0) estado.cobrancas[i] = { ...n, clinicId: id };
        else estado.cobrancas.push({ ...n, clinicId: id });
      }
    }),
    marcarAusentesExcluidas: vi.fn(async (id: string, _sub: string, vivos: string[]) => {
      for (const g of estado.cobrancas) {
        if (g.clinicId === id && !vivos.includes(g.asaasId) && !STATUS_PAGOS.includes(g.status)) g.excluida = true;
      }
    }),
    cobrancas: vi.fn(async (id: string) => estado.cobrancas.filter((g) => g.clinicId === id).map(({ clinicId: _c, ...c }) => c)),
    evento: vi.fn(async (_id: string, _t: string, _q: Quem, _d: Record<string, unknown>) => {}),
    auditoria: vi.fn(async () => {}),

    clinicaPorAssinatura: vi.fn(async (sub: string) => [...estado.clinicas.values()].find((c) => c.assinaturaId === sub)?.id ?? null),
    registrarEvento: vi.fn(async (e: { asaasEventId: string; clinicId: string | null; evento: string; payload: unknown }) => {
      if (estado.eventos.some((x) => x.asaasEventId === e.asaasEventId)) return null;
      const reg = { id: `ev-${estado.eventos.length + 1}`, ...e, processado: false };
      estado.eventos.push(reg);
      return { id: reg.id };
    }),
    removerEvento: vi.fn(async (id: string) => { estado.eventos = estado.eventos.filter((e) => e.id !== id); }),
    marcarProcessado: vi.fn(async (id: string) => { estado.eventos.find((e) => e.id === id)!.processado = true; }),
    clinicasComAssinatura: vi.fn(async () => [...estado.clinicas.values()].filter((c) => c.assinaturaId && c.status !== 'cancelada').map((c) => c.id)),
    pendentesDeCobranca: vi.fn(async () => [...estado.clinicas.values()]
      .filter((c) => !c.signupPending && !c.assinaturaId && c.status === 'em_teste' && c.forma && !c.cancelAt).map((c) => c.id)),
    canceladasVencidas: vi.fn(async (hoje: string) => [...estado.clinicas.values()]
      .filter((c) => !c.assinaturaId && c.status !== 'cancelada' && c.cancelAt && c.cancelAt < hoje).map((c) => c.id)),
    cadastrosVencidos: vi.fn(async () => [...estado.clinicas.values()]
      .filter((c) => c.signupPending && (c.criadaEm as string) < '2026-11-24').map((c) => ({ clinicId: c.id, userIds: [`u-${c.id}`] }))),
    apagarCadastro: vi.fn(async (c: { clinicId: string }): Promise<'apagado' | 'confirmado' | 'nada'> => {
      estado.apagados.push(c.clinicId);
      estado.clinicas.delete(c.clinicId);
      return 'apagado';
    }),
    limparTentativas: vi.fn(async (_agora: Date) => {}),
  };
  return { deps: deps as typeof deps & WebhookDeps, estado };
}

const evento = (id: string, event: string, payment: Record<string, unknown>) => ({ id, event, payment });
const pagamento = (over: Record<string, unknown> = {}) => ({
  id: 'pay_1', status: 'RECEIVED', value: 99, dueDate: '2026-11-20', invoiceUrl: 'https://exemplo.com/f', subscription: 'sub_1',
  customer: 'cus_1', cpfCnpj: '52998224725', externalReference: 'cli-1', description: 'dado pessoal', ...over,
});

beforeEach(() => { vi.stubEnv('ASSINATURA_ASAAS_WEBHOOK_TOKEN', TOKEN); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('tokenValido', () => {
  it('só o token configurado passa; sem configuração ninguém passa', () => {
    expect(tokenValido(TOKEN)).toBe(true);
    expect(tokenValido('outro')).toBe(false);
    expect(tokenValido(null)).toBe(false);
    vi.stubEnv('ASSINATURA_ASAAS_WEBHOOK_TOKEN', '');
    expect(tokenValido('')).toBe(false);
    expect(tokenValido(TOKEN)).toBe(false);
  });
});

describe('processarWebhook', () => {
  it('token errado → 401 e nada gravado', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste' }]);
    expect(await processarWebhook('errado', evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 401 });
    expect(estado.eventos).toEqual([]);
    expect(deps.salvarCobrancas).not.toHaveBeenCalled();
  });

  it('PAYMENT_RECEIVED → clínica ativa, evento processado, sem chamar o Asaas', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste', trialEndsAt: '2026-11-20' }]);
    expect(await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 200, result: 'ok' });
    expect(estado.clinicas.get('cli-1')!.status).toBe('ativa');
    expect(estado.eventos[0]).toMatchObject({ clinicId: 'cli-1', evento: 'PAYMENT_RECEIVED', processado: true });
  });

  it('evento repetido → duplicate', async () => {
    const { deps } = mkDeps([{ id: 'cli-1', status: 'em_teste' }]);
    await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA);
    expect(await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 200, result: 'duplicate' });
    expect(deps.salvarCobrancas).toHaveBeenCalledTimes(1);
  });

  it('assinatura desconhecida → ignored (gravado sem clínica)', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste' }]);
    const r = await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento({ subscription: 'sub_x' })), deps, AGORA);
    expect(r).toEqual({ status: 200, result: 'ignored' });
    expect(estado.eventos[0]).toMatchObject({ clinicId: null, processado: true });
    expect(estado.clinicas.get('cli-1')!.status).toBe('em_teste');
  });

  it('evento sem id ou sem event → ignored sem gravar', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1' }]);
    expect(await processarWebhook(TOKEN, { event: 'PAYMENT_RECEIVED', payment: pagamento() }, deps, AGORA)).toEqual({ status: 200, result: 'ignored' });
    expect(await processarWebhook(TOKEN, undefined, deps, AGORA)).toEqual({ status: 200, result: 'ignored' });
    expect(estado.eventos).toEqual([]);
  });

  it('PAYMENT_OVERDUE velho depois do RECEIVED da mesma cobrança não rebaixa', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste', trialEndsAt: '2026-11-20' }]);
    await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento({ paymentDate: '2026-11-21' })), deps, AGORA);
    const r = await processarWebhook(TOKEN, evento('e2', 'PAYMENT_OVERDUE', pagamento({ status: 'OVERDUE' })), deps, AGORA);
    expect(r).toEqual({ status: 200, result: 'ok' });
    expect(estado.cobrancas[0].status).toBe('RECEIVED');
    expect(estado.clinicas.get('cli-1')!.status).toBe('ativa');
  });

  it('PAYMENT_CREATED/PENDING velho depois do OVERDUE da mesma cobrança (mesmo vencimento) não volta a pendente', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste', trialEndsAt: '2026-11-20' }]);
    await processarWebhook(TOKEN, evento('e1', 'PAYMENT_OVERDUE', pagamento({ status: 'OVERDUE' })), deps, AGORA);
    expect(estado.clinicas.get('cli-1')!.status).toBe('suspensa');
    await processarWebhook(TOKEN, evento('e2', 'PAYMENT_CREATED', pagamento({ status: 'PENDING' })), deps, AGORA);
    expect(estado.cobrancas[0]).toMatchObject({ status: 'OVERDUE', vencimento: '2026-11-20' });
  });

  it('PENDING com vencimento novo (fatura movida) substitui a vencida guardada', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste', trialEndsAt: '2026-11-20' }]);
    await processarWebhook(TOKEN, evento('e1', 'PAYMENT_OVERDUE', pagamento({ status: 'OVERDUE' })), deps, AGORA);
    await processarWebhook(TOKEN, evento('e2', 'PAYMENT_UPDATED', pagamento({ status: 'PENDING', dueDate: '2026-12-20' })), deps, AGORA);
    expect(estado.cobrancas[0]).toMatchObject({ status: 'PENDING', vencimento: '2026-12-20' });
  });

  it('erro no processamento → evento removido e 500; a reentrega processa', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste' }]);
    deps.salvarCobrancas.mockRejectedValueOnce(new Error('banco fora'));
    expect(await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 500 });
    expect(estado.eventos).toEqual([]);
    expect(await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 200, result: 'ok' });
    expect(estado.clinicas.get('cli-1')!.status).toBe('ativa');
  });

  it('erro ao gravar o evento → 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = mkDeps([{ id: 'cli-1' }]);
    deps.registrarEvento.mockRejectedValueOnce(new Error('banco fora'));
    expect(await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA)).toEqual({ status: 500 });
  });

  it('o payload guardado não tem cliente, CPF/CNPJ, referência nem descrição', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'em_teste' }]);
    await processarWebhook(TOKEN, evento('e1', 'PAYMENT_RECEIVED', pagamento()), deps, AGORA);
    expect(estado.eventos[0].payload).toEqual({
      event: 'PAYMENT_RECEIVED',
      payment: { id: 'pay_1', status: 'RECEIVED', value: 99, dueDate: '2026-11-20', invoiceUrl: 'https://exemplo.com/f', subscription: 'sub_1' },
    });
    const texto = JSON.stringify(estado.eventos[0].payload);
    for (const proibido of ['customer', 'cpfCnpj', '52998224725', 'externalReference', 'description']) expect(texto).not.toContain(proibido);
  });
});

describe('rodarCron', () => {
  it('atrasada há 10 dias sem webhook → suspensa (reconcilia pelo Asaas)', async () => {
    const { deps, estado } = mkDeps(
      [{ id: 'cli-1', status: 'atrasada' }],
      { sub_1: [cob({ asaasId: 'p0', vencimento: '2026-10-20', status: 'RECEIVED', pagaEm: '2026-10-20' }), cob({ asaasId: 'p1', vencimento: '2026-11-21', status: 'OVERDUE' })] },
    );
    expect(await rodarCron(deps, AGORA)).toEqual({ ativadas: 0, reconciliadas: 1, mudancas: 1, apagados: 0, confirmados: 0, erros: 0 });
    expect(estado.clinicas.get('cli-1')!.status).toBe('suspensa');
  });

  it('cria a cobrança de quem está confirmado, em teste e com forma', async () => {
    const { deps, estado } = mkDeps([
      { id: 'cli-1', status: 'em_teste', assinaturaId: null, clienteId: null, trialEndsAt: '2026-12-10' },
      { id: 'cli-2', status: 'em_teste', assinaturaId: null, forma: null },
    ]);
    const r = await rodarCron(deps, AGORA);
    expect(r).toMatchObject({ ativadas: 1, erros: 0 });
    expect(estado.criadas).toEqual(['cli-1']);
    expect(estado.clinicas.get('cli-1')!.assinaturaId).toBe('sub_cli-1');
  });

  it('apaga só cadastro signup_pending de mais de 7 dias; confirmado nunca', async () => {
    const { deps, estado } = mkDeps([
      { id: 'velho', signupPending: true, assinaturaId: null, criadaEm: '2026-11-20' } as Partial<ClinicaCobranca>,
      { id: 'novo', signupPending: true, assinaturaId: null, criadaEm: '2026-11-30' } as Partial<ClinicaCobranca>,
      { id: 'confirmado', signupPending: false, assinaturaId: null, criadaEm: '2026-01-01' } as Partial<ClinicaCobranca>,
    ]);
    const r = await rodarCron(deps, AGORA);
    expect(r.apagados).toBe(1);
    expect(estado.apagados).toEqual(['velho']);
    expect([...estado.clinicas.keys()]).toEqual(['novo', 'confirmado']);
  });

  it('cadastro vencido com e-mail confirmado por fora: não conta como apagado (confirmados)', async () => {
    const { deps, estado } = mkDeps([
      { id: 'velho', signupPending: true, assinaturaId: null, criadaEm: '2026-11-20' } as Partial<ClinicaCobranca>,
    ]);
    deps.apagarCadastro.mockImplementationOnce(async () => 'confirmado');
    const r = await rodarCron(deps, AGORA);
    expect(r).toMatchObject({ apagados: 0, confirmados: 1, erros: 0 });
    expect(estado.clinicas.has('velho')).toBe(true);
  });

  it('apaga as tentativas de cadastro antigas; erro nisso conta em erros e não para a rotina', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps } = mkDeps([]);
    expect(await rodarCron(deps, AGORA)).toMatchObject({ erros: 0 });
    expect(deps.limparTentativas).toHaveBeenCalledWith(AGORA);
    deps.limparTentativas.mockRejectedValueOnce(new Error('banco fora'));
    expect(await rodarCron(deps, AGORA)).toMatchObject({ erros: 1 });
  });

  it('cancel_at de ontem → cancelada', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'ativa', assinaturaId: null, cancelAt: '2026-11-30' }]);
    const r = await rodarCron(deps, AGORA);
    expect(r).toMatchObject({ reconciliadas: 1, mudancas: 1, erros: 0 });
    expect(estado.clinicas.get('cli-1')).toMatchObject({ status: 'cancelada', cancelled_at: AGORA.toISOString(), delete_after: '2027-03-01' });
  });

  it('cancel_at de hoje ainda não cancela', async () => {
    const { deps, estado } = mkDeps([{ id: 'cli-1', status: 'ativa', assinaturaId: null, cancelAt: '2026-12-01' }]);
    await rodarCron(deps, AGORA);
    expect(estado.clinicas.get('cli-1')!.status).toBe('ativa');
  });

  it('erro numa clínica não para as outras', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, estado } = mkDeps(
      [{ id: 'cli-1', status: 'atrasada', assinaturaId: 'sub_1' }, { id: 'cli-2', status: 'atrasada', assinaturaId: 'sub_2' }],
      { sub_2: [cob({ asaasId: 'p0', status: 'RECEIVED', pagaEm: '2026-11-20' })] },
    );
    deps.cobrancas.mockRejectedValueOnce(new Error('banco fora'));
    const r = await rodarCron(deps, AGORA);
    expect(r.erros).toBe(1);
    expect(r.reconciliadas).toBe(1);
    expect(estado.clinicas.get('cli-2')!.status).toBe('ativa');
  });

  it('erro numa ativação ou apagamento conta em erros e segue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, estado } = mkDeps([
      { id: 'a', signupPending: true, assinaturaId: null, criadaEm: '2026-11-01' } as Partial<ClinicaCobranca>,
      { id: 'b', signupPending: true, assinaturaId: null, criadaEm: '2026-11-02' } as Partial<ClinicaCobranca>,
    ]);
    deps.apagarCadastro.mockRejectedValueOnce(new Error('falhou'));
    const r = await rodarCron(deps, AGORA);
    expect(r).toMatchObject({ apagados: 1, erros: 1 });
    expect(estado.clinicas.has('a')).toBe(true);
  });
});
