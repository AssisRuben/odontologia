import { describe, expect, it, vi, type Mock } from 'vitest';
import {
  ativarCobranca, atualizarDoAsaas, cancelarAssinatura, mudarVencimento, recalcularSituacao, semVoltarAPendente, trocarForma,
  trocarValor, type ClinicaCobranca, type CobrancaDeps, type Quem,
} from '@/lib/assinatura/cobranca';
import { AsaasAssinaturaError, type AsaasAssinaturaClient } from '@/lib/assinatura/asaas';
import { STATUS_PAGOS, type CobrancaAssinatura } from '@/lib/assinatura/regras';

const AGORA = new Date('2026-12-01T15:00:00Z');
const SISTEMA: Quem = { adminUserId: null, nome: null };
const ADMIN: Quem = { adminUserId: 'adm-1', nome: 'Admin Teste' };

type AsaasMock = { [K in keyof AsaasAssinaturaClient]: Mock<AsaasAssinaturaClient[K]> };

function mkAsaas(over: Partial<AsaasAssinaturaClient> = {}): AsaasMock {
  return {
    criarCliente: vi.fn(async () => ({ id: 'cus_1' })),
    atualizarCliente: vi.fn(async () => {}),
    clientePorReferencia: vi.fn(async (): Promise<{ id: string } | null> => null),
    criarAssinatura: vi.fn(async () => ({ id: 'sub_1' })),
    assinaturaAtivaDoCliente: vi.fn(async (): Promise<{ id: string } | null> => null),
    atualizarAssinatura: vi.fn(async () => {}),
    removerAssinatura: vi.fn(async () => {}),
    atualizarVencimentoCobranca: vi.fn(async () => {}),
    atualizarValorCobranca: vi.fn(async () => {}),
    cobrancasDaAssinatura: vi.fn(async (): Promise<CobrancaAssinatura[]> => []),
    ...over,
  } as AsaasMock;
}

const clinicaBase: ClinicaCobranca = {
  id: 'cli-1', nome: 'Clínica Sorriso Exemplo', telefone: '11912345678', status: 'em_teste',
  trialEndsAt: '2026-12-10', cancelAt: null, graceDays: 10, manualSuspension: false, signupPending: false,
  documento: '52998224725', emailCobranca: 'dono@exemplo.com', forma: 'cartao', clienteId: null, assinaturaId: null,
  plano: { id: 'plan-1', nome: 'Essencial', precoCentavos: 9900 },
};

const cob = (over: Partial<CobrancaAssinatura> & { asaasId: string }): CobrancaAssinatura => ({
  vencimento: '2026-12-10', valorCentavos: 9900, status: 'PENDING', link: null, pagaEm: null, excluida: false, ...over,
});

type Guardada = CobrancaAssinatura & { assinaturaId: string | null };

/** Deps em memória: a clínica e as cobranças mudam de verdade com as gravações (compare-and-set incluído). */
function mkDeps(clinica: Partial<ClinicaCobranca> = {}, asaasOver: Partial<AsaasAssinaturaClient> = {}) {
  const asaas = mkAsaas(asaasOver);
  const estado = {
    clinica: { ...clinicaBase, ...clinica } as ClinicaCobranca & Record<string, unknown>,
    cobrancas: [] as Guardada[],
    eventos: [] as { tipo: string; quem: Quem; detalhe: Record<string, unknown> }[],
    ordem: [] as string[],
  };
  const aplicar = (colunas: Record<string, unknown>) => {
    const c = estado.clinica;
    for (const [k, v] of Object.entries(colunas)) {
      if (k === 'status') c.status = v as ClinicaCobranca['status'];
      else if (k === 'asaas_subscription_id') c.assinaturaId = v as string | null;
      else if (k === 'asaas_customer_id') c.clienteId = v as string | null;
      else if (k === 'cancel_at') c.cancelAt = v as string | null;
      else if (k === 'billing_method') c.forma = v as ClinicaCobranca['forma'];
      else c[k] = v;
    }
  };
  const deps = {
    asaas: vi.fn(() => asaas as AsaasAssinaturaClient),
    carregar: vi.fn(async (id: string) => (id === estado.clinica.id ? { ...estado.clinica } : null)),
    salvarClienteSeVazio: vi.fn(async (_id: string, clienteId: string) => {
      if (estado.clinica.clienteId) return false;
      estado.clinica.clienteId = clienteId;
      return true;
    }),
    salvarAssinaturaSeVazia: vi.fn(async (_id: string, assinaturaId: string) => {
      if (estado.clinica.assinaturaId) return false;
      estado.clinica.assinaturaId = assinaturaId;
      return true;
    }),
    salvar: vi.fn(async (_id: string, colunas: Record<string, unknown>) => {
      estado.ordem.push('salvar');
      aplicar(colunas);
    }),
    salvarSituacaoSeIgual: vi.fn(async (
      _id: string, de: { status: ClinicaCobranca['status']; assinaturaId: string | null }, para: Record<string, unknown>,
    ) => {
      const c = estado.clinica;
      if (c.status !== de.status || c.manualSuspension || c.assinaturaId !== de.assinaturaId) return false;
      aplicar(para);
      return true;
    }),
    salvarCobrancas: vi.fn(async (_id: string, lista: CobrancaAssinatura[], assinaturaId: string | null) => {
      for (const n of lista) {
        const i = estado.cobrancas.findIndex((g) => g.asaasId === n.asaasId);
        if (i >= 0) estado.cobrancas[i] = { ...n, assinaturaId };
        else estado.cobrancas.push({ ...n, assinaturaId });
      }
    }),
    marcarAusentesExcluidas: vi.fn(async (_id: string, assinaturaId: string, vivos: string[]) => {
      for (const g of estado.cobrancas) {
        if (g.assinaturaId === assinaturaId && !vivos.includes(g.asaasId) && !STATUS_PAGOS.includes(g.status)) g.excluida = true;
      }
    }),
    cobrancas: vi.fn(async (_id: string, assinaturaId: string | null) =>
      estado.cobrancas.filter((g) => !assinaturaId || g.assinaturaId === assinaturaId).map(({ assinaturaId: _a, ...c }) => c)),
    evento: vi.fn(async (_id: string, tipo: string, quem: Quem, detalhe: Record<string, unknown>) => {
      estado.eventos.push({ tipo, quem, detalhe });
    }),
    auditoria: vi.fn(async () => {}),
  };
  return { deps: deps as typeof deps & CobrancaDeps, asaas, estado };
}

describe('ativarCobranca', () => {
  it('cria cliente e assinatura com vencimento = fim do teste e a forma escolhida', async () => {
    const { deps, asaas, estado } = mkDeps();
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(asaas.criarCliente).toHaveBeenCalledWith({
      nome: 'Clínica Sorriso Exemplo', cpfCnpj: '52998224725', email: 'dono@exemplo.com', telefone: '11912345678', referencia: 'cli-1',
    });
    expect(asaas.criarAssinatura).toHaveBeenCalledWith({
      clienteId: 'cus_1', valorCentavos: 9900, proximoVencimento: '2026-12-10', descricao: 'Sistema Dental — plano Essencial',
      referencia: 'cli-1', forma: 'cartao',
    });
    expect(estado.clinica).toMatchObject({ clienteId: 'cus_1', assinaturaId: 'sub_1', status: 'em_teste' });
    expect(asaas.cobrancasDaAssinatura).toHaveBeenCalledWith('sub_1');
    expect(estado.eventos).toContainEqual({ tipo: 'cobranca', quem: SISTEMA, detalhe: { acao: 'ativada', forma: 'cartao', vencimento: '2026-12-10' } });
  });

  it('teste já vencido: vencimento vira hoje (São Paulo)', async () => {
    const { deps, asaas } = mkDeps({ trialEndsAt: '2026-11-20', forma: 'pix_boleto' });
    await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(asaas.criarAssinatura).toHaveBeenCalledWith(expect.objectContaining({ proximoVencimento: '2026-12-01', forma: 'pix_boleto' }));
  });

  it('vencimento informado é usado', async () => {
    const { deps, asaas } = mkDeps();
    await ativarCobranca(deps, 'cli-1', { vencimento: '2026-12-15' }, ADMIN, AGORA);
    expect(asaas.criarAssinatura).toHaveBeenCalledWith(expect.objectContaining({ proximoVencimento: '2026-12-15' }));
    expect(deps.auditoria).toHaveBeenCalledWith(ADMIN, 'cli-1', 'cobranca.ativar', expect.objectContaining({ vencimento: '2026-12-15' }));
  });

  it('vencimento informado inválido → 422 sem chamar o Asaas', async () => {
    const { deps } = mkDeps();
    const r = await ativarCobranca(deps, 'cli-1', { vencimento: '15/12/2026' }, ADMIN, AGORA);
    expect(r).toMatchObject({ ok: false, status: 422 });
    expect(deps.asaas).not.toHaveBeenCalled();
  });

  it('reaproveita cliente e assinatura ativos no Asaas (não cria outros)', async () => {
    const { deps, asaas, estado } = mkDeps({}, {
      clientePorReferencia: vi.fn(async () => ({ id: 'cus_9' })),
      assinaturaAtivaDoCliente: vi.fn(async () => ({ id: 'sub_9' })),
    });
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(asaas.criarCliente).not.toHaveBeenCalled();
    expect(asaas.criarAssinatura).not.toHaveBeenCalled();
    expect(asaas.assinaturaAtivaDoCliente).toHaveBeenCalledWith('cus_9', 'cli-1');
    expect(estado.clinica).toMatchObject({ clienteId: 'cus_9', assinaturaId: 'sub_9' });
  });

  it('cliente já gravado: não procura nem cria cliente', async () => {
    const { deps, asaas } = mkDeps({ clienteId: 'cus_5' });
    await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(asaas.clientePorReferencia).not.toHaveBeenCalled();
    expect(asaas.criarCliente).not.toHaveBeenCalled();
    expect(asaas.criarAssinatura).toHaveBeenCalledWith(expect.objectContaining({ clienteId: 'cus_5' }));
  });

  it('salvarAssinaturaSeVazia falso → remove a assinatura criada agora e 409', async () => {
    const { deps, asaas } = mkDeps();
    deps.salvarAssinaturaSeVazia.mockResolvedValueOnce(false);
    const r = await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(asaas.removerAssinatura).toHaveBeenCalledWith('sub_1');
  });

  it('salvarAssinaturaSeVazia falso com assinatura adotada → não remove a dos outros', async () => {
    const { deps, asaas } = mkDeps({}, { assinaturaAtivaDoCliente: vi.fn(async () => ({ id: 'sub_9' })) });
    deps.salvarAssinaturaSeVazia.mockResolvedValueOnce(false);
    const r = await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(asaas.removerAssinatura).not.toHaveBeenCalled();
  });

  it('corrida: A cria, B adota a de A e grava antes → A perde o compare-and-set e NÃO remove a assinatura gravada', async () => {
    const { deps, asaas, estado } = mkDeps();
    const orig = deps.salvarAssinaturaSeVazia.getMockImplementation()!;
    deps.salvarAssinaturaSeVazia.mockImplementationOnce(async (id, sub) => {
      // B adotou sub_1 (a que A acabou de criar) e gravou antes de A
      await orig(id, sub);
      return false;
    });
    const r = await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(asaas.criarAssinatura).toHaveBeenCalledTimes(1);
    expect(asaas.removerAssinatura).not.toHaveBeenCalled();
    expect(estado.clinica.assinaturaId).toBe('sub_1');
  });

  it('cancelamento marcado (cancel_at) → 409 sem chamar o Asaas', async () => {
    const { deps } = mkDeps({ status: 'ativa', cancelAt: '2026-12-09' });
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: false, status: 409, error: 'A assinatura foi cancelada.' });
    expect(deps.asaas).not.toHaveBeenCalled();
  });

  it('erro do banco na leitura das cobranças depois de gravar a assinatura → ok mesmo assim', async () => {
    const { deps, asaas, estado } = mkDeps();
    asaas.cobrancasDaAssinatura.mockResolvedValueOnce([cob({ asaasId: 'pay_1' })]);
    deps.salvarCobrancas.mockRejectedValueOnce(new Error('banco caiu'));
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(estado.clinica.assinaturaId).toBe('sub_1');
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });

  it('Asaas fora → 502 e nada gravado de assinatura', async () => {
    const { deps, estado } = mkDeps({}, {
      criarAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('unavailable'); }),
    });
    const r = await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA);
    expect(r).toEqual({ ok: false, status: 502, error: 'Não foi possível falar com o Asaas. Tente de novo.' });
    expect(deps.salvarAssinaturaSeVazia).not.toHaveBeenCalled();
    expect(estado.clinica.assinaturaId).toBeNull();
    expect(estado.clinica.clienteId).toBe('cus_1');
  });

  it('erro do Asaas com detalhe → 502 "Asaas: <detalhe>"', async () => {
    const { deps } = mkDeps({}, {
      criarCliente: vi.fn(async () => { throw new AsaasAssinaturaError('invalid_data', 'CPF inválido'); }),
    });
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: false, status: 502, error: 'Asaas: CPF inválido' });
  });

  it('erro que não é do Asaas sobe', async () => {
    const { deps } = mkDeps();
    deps.salvarClienteSeVazio.mockRejectedValueOnce(new Error('banco caiu'));
    await expect(ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).rejects.toThrow('banco caiu');
  });

  it('duas ativações seguidas (confirmação e cron): a segunda devolve 409 e o Asaas cria uma assinatura só', async () => {
    const { deps, asaas } = mkDeps();
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toMatchObject({ ok: false, status: 409 });
    expect(asaas.criarAssinatura).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ signupPending: true }, 409],
    [{ assinaturaId: 'sub_0' }, 409],
    [{ status: 'cancelada' as const }, 409],
    [{ plano: null }, 422],
    [{ documento: null }, 422],
    [{ emailCobranca: null }, 422],
    [{ forma: null }, 422],
  ])('%o → %i sem chamar o Asaas', async (over, status) => {
    const { deps } = mkDeps(over);
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toMatchObject({ ok: false, status });
    expect(deps.asaas).not.toHaveBeenCalled();
  });

  it('clínica inexistente → 404', async () => {
    const { deps } = mkDeps();
    expect(await ativarCobranca(deps, 'outra', {}, SISTEMA, AGORA)).toMatchObject({ ok: false, status: 404 });
  });

  it('plano com preço 0: fica ativa sem chamar o Asaas', async () => {
    const { deps, estado } = mkDeps({ plano: { id: 'plan-0', nome: 'Cortesia', precoCentavos: 0 } });
    expect(await ativarCobranca(deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(deps.asaas).not.toHaveBeenCalled();
    expect(estado.clinica.status).toBe('ativa');
    expect(estado.eventos).toContainEqual({ tipo: 'cobranca', quem: SISTEMA, detalhe: { acao: 'sem_cobranca' } });
  });

  it('plano com preço 0: suspensa (não manual) também vira ativa; suspensa manual não', async () => {
    const plano = { id: 'plan-0', nome: 'Cortesia', precoCentavos: 0 };
    const auto = mkDeps({ plano, status: 'suspensa' });
    expect(await ativarCobranca(auto.deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(auto.estado.clinica.status).toBe('ativa');
    const manual = mkDeps({ plano, status: 'suspensa', manualSuspension: true });
    expect(await ativarCobranca(manual.deps, 'cli-1', {}, SISTEMA, AGORA)).toEqual({ ok: true });
    expect(manual.estado.clinica.status).toBe('suspensa');
  });
});

describe('atualizarDoAsaas / recalcularSituacao', () => {
  it('pagamento confirmado → ativa, grava as cobranças e registra a mudança', async () => {
    const { deps, estado } = mkDeps({ clienteId: 'cus_1', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'CONFIRMED', pagaEm: '2026-12-01' })]),
    });
    expect(await atualizarDoAsaas(deps, 'cli-1', AGORA)).toEqual({ ok: true });
    expect(estado.clinica.status).toBe('ativa');
    expect(deps.salvarCobrancas).toHaveBeenCalledWith('cli-1', [expect.objectContaining({ asaasId: 'pay_1' })], 'sub_1');
    expect(deps.marcarAusentesExcluidas).toHaveBeenCalledWith('cli-1', 'sub_1', ['pay_1']);
    expect(estado.eventos).toContainEqual({ tipo: 'situacao', quem: SISTEMA, detalhe: { de: 'em_teste', para: 'ativa', origem: 'asaas' } });
  });

  it('não rebaixa uma cobrança já paga para PENDING/OVERDUE', async () => {
    const { deps, estado } = mkDeps({ status: 'ativa', clienteId: 'cus_1', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'OVERDUE', vencimento: '2026-11-20' })]),
    });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-20', pagaEm: '2026-11-19' }), assinaturaId: 'sub_1' }];
    await atualizarDoAsaas(deps, 'cli-1', AGORA);
    expect(estado.cobrancas[0]).toMatchObject({ status: 'RECEIVED', pagaEm: '2026-11-19' });
    expect(estado.clinica.status).toBe('ativa');
  });

  it('suspensão manual não muda pela cobrança', async () => {
    const { deps, estado } = mkDeps({ status: 'suspensa', manualSuspension: true, assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'CONFIRMED' })]),
    });
    expect(await atualizarDoAsaas(deps, 'cli-1', AGORA)).toEqual({ ok: true });
    expect(estado.clinica.status).toBe('suspensa');
    expect(deps.salvarSituacaoSeIgual).not.toHaveBeenCalled();
  });

  it('Asaas fora → 502 e nada gravado', async () => {
    const { deps } = mkDeps({ assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('timeout'); }),
    });
    expect(await atualizarDoAsaas(deps, 'cli-1', AGORA)).toMatchObject({ ok: false, status: 502 });
    expect(deps.salvarCobrancas).not.toHaveBeenCalled();
  });

  it('sem assinatura: não chama o Asaas e só recalcula (cancel_at passado → cancelada com delete_after)', async () => {
    const { deps, estado } = mkDeps({ status: 'ativa', cancelAt: '2026-11-30' });
    expect(await atualizarDoAsaas(deps, 'cli-1', AGORA)).toEqual({ ok: true });
    expect(deps.asaas).not.toHaveBeenCalled();
    expect(estado.clinica).toMatchObject({ status: 'cancelada', cancelled_at: AGORA.toISOString(), delete_after: '2027-03-01' });
    expect(estado.eventos).toContainEqual({ tipo: 'situacao', quem: SISTEMA, detalhe: { de: 'ativa', para: 'cancelada', origem: 'asaas' } });
  });

  it('cancel_at ainda não passou: nada muda', async () => {
    const { deps, estado } = mkDeps({ status: 'ativa', cancelAt: '2026-12-01' });
    expect(await recalcularSituacao(deps, 'cli-1', AGORA)).toEqual({ ok: true });
    expect(estado.clinica.status).toBe('ativa');
    expect(deps.salvarSituacaoSeIgual).not.toHaveBeenCalled();
  });

  it('recalcularSituacao usa as cobranças guardadas sem chamar o Asaas', async () => {
    const { deps, estado } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-10-10' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'OVERDUE', vencimento: '2026-11-10' }), assinaturaId: 'sub_1' },
    ];
    expect(await recalcularSituacao(deps, 'cli-1', AGORA, ADMIN)).toEqual({ ok: true });
    expect(deps.asaas).not.toHaveBeenCalled();
    expect(deps.cobrancas).toHaveBeenCalledWith('cli-1', 'sub_1');
    expect(estado.clinica.status).toBe('suspensa');
    expect(estado.eventos).toContainEqual({ tipo: 'situacao', quem: ADMIN, detalhe: { de: 'ativa', para: 'suspensa', origem: 'asaas' } });
  });

  it('situação mudou no meio (compare-and-set falso): sem evento', async () => {
    const { deps, estado } = mkDeps({ status: 'ativa', cancelAt: '2026-11-30' });
    deps.salvarSituacaoSeIgual.mockResolvedValueOnce(false);
    expect(await recalcularSituacao(deps, 'cli-1', AGORA)).toEqual({ ok: true });
    expect(estado.eventos).toEqual([]);
  });

  it('clínica inexistente → 404', async () => {
    const { deps } = mkDeps();
    expect(await atualizarDoAsaas(deps, 'outra', AGORA)).toMatchObject({ ok: false, status: 404 });
    expect(await recalcularSituacao(deps, 'outra', AGORA)).toMatchObject({ ok: false, status: 404 });
  });
});

describe('semVoltarAPendente', () => {
  const guardada = cob({ asaasId: 'pay_1', status: 'OVERDUE', vencimento: '2026-11-20' });
  it('PENDING velho com o mesmo vencimento não desfaz a vencida guardada', () => {
    expect(semVoltarAPendente([cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-11-20' })], [guardada]))
      .toEqual([expect.objectContaining({ asaasId: 'pay_1', status: 'OVERDUE', vencimento: '2026-11-20' })]);
  });
  it('PENDING com vencimento novo (fatura movida) vale', () => {
    expect(semVoltarAPendente([cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-20' })], [guardada]))
      .toEqual([expect.objectContaining({ status: 'PENDING', vencimento: '2026-12-20' })]);
  });
  it('outros status e outras cobranças passam como vieram', () => {
    const paga = cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-20' });
    const outra = cob({ asaasId: 'pay_2', status: 'PENDING', vencimento: '2026-11-20' });
    expect(semVoltarAPendente([paga, outra], [guardada])).toEqual([paga, outra]);
  });
});

describe('cancelarAssinatura', () => {
  it('lê o Asaas antes: cobrança recém-paga lá vira cancel_at em vez de cancelar na hora', async () => {
    const { deps, asaas, estado } = mkDeps({ clienteId: 'cus_1', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-12-10', pagaEm: '2026-12-01' })]),
    });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' }];
    const r = await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA);
    expect(asaas.cobrancasDaAssinatura).toHaveBeenCalledWith('sub_1');
    expect(r).toEqual({ ok: true, cancelaEm: '2027-01-09' });
    expect(estado.clinica).toMatchObject({ assinaturaId: null, cancelAt: '2027-01-09' });
    expect(estado.clinica.status).not.toBe('cancelada');
  });

  it('falha ao ler o Asaas antes de cancelar não impede: segue com as cobranças guardadas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { deps, estado } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('unavailable'); }),
    });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-10' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' },
    ];
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toEqual({ ok: true, cancelaEm: '2026-12-09' });
  });

  it('com cobrança paga: grava cancel_at, situação mantida, assinatura removida', async () => {
    const { deps, asaas, estado } = mkDeps({ status: 'ativa', clienteId: 'cus_1', assinaturaId: 'sub_1' });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-10' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' },
    ];
    const r = await cancelarAssinatura(deps, 'cli-1', ADMIN, AGORA);
    expect(r).toEqual({ ok: true, cancelaEm: '2026-12-09' });
    expect(asaas.removerAssinatura).toHaveBeenCalledWith('sub_1');
    expect(estado.clinica).toMatchObject({ status: 'ativa', assinaturaId: null, cancelAt: '2026-12-09' });
    expect(estado.cobrancas.find((c) => c.asaasId === 'pay_1')).toMatchObject({ excluida: false });
    expect(estado.cobrancas.find((c) => c.asaasId === 'pay_2')).toMatchObject({ excluida: true });
    expect(estado.eventos).toContainEqual({ tipo: 'cobranca', quem: ADMIN, detalhe: { acao: 'cancelada', cancelaEm: '2026-12-09' } });
    expect(deps.auditoria).toHaveBeenCalledWith(ADMIN, 'cli-1', 'cobranca.cancelar', { cancelaEm: '2026-12-09' });

    // depois do cancel_at, o recálculo (sem assinatura) cancela
    expect(await recalcularSituacao(deps, 'cli-1', new Date('2026-12-10T15:00:00Z'))).toEqual({ ok: true });
    expect(estado.clinica).toMatchObject({ status: 'cancelada', delete_after: '2027-03-10' });
  });

  it('em teste sem pagamento: cancelada na hora, com cancelled_at e delete_after', async () => {
    const { deps, asaas, estado } = mkDeps({ clienteId: 'cus_1', assinaturaId: 'sub_1' });
    const r = await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA);
    expect(r).toEqual({ ok: true, cancelaEm: null });
    expect(asaas.removerAssinatura).toHaveBeenCalledWith('sub_1');
    expect(estado.clinica).toMatchObject({
      status: 'cancelada', assinaturaId: null, cancelled_at: AGORA.toISOString(), delete_after: '2027-03-01',
    });
  });

  it('sem assinatura (nunca ativou): cancelada sem chamar o Asaas', async () => {
    const { deps, estado } = mkDeps();
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toEqual({ ok: true, cancelaEm: null });
    expect(deps.asaas).not.toHaveBeenCalled();
    expect(estado.clinica.status).toBe('cancelada');
  });

  it('assinatura já removida no Asaas (404) → cancela mesmo assim', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      removerAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('not_found'); }),
    });
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: true });
    expect(estado.clinica.status).toBe('cancelada');
  });

  it('Asaas fora → 502 e nada gravado', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      removerAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('unavailable'); }),
    });
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: false, status: 502 });
    expect(deps.salvar).not.toHaveBeenCalled();
    expect(estado.clinica).toMatchObject({ status: 'em_teste', assinaturaId: 'sub_1' });
  });

  it('segunda chamada → 409 (nos dois caminhos)', async () => {
    const paga = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' });
    paga.estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-20' }), assinaturaId: 'sub_1' }];
    expect(await cancelarAssinatura(paga.deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: true, cancelaEm: '2026-12-19' });
    expect(await cancelarAssinatura(paga.deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: false, status: 409 });

    const teste = mkDeps({ assinaturaId: 'sub_1' });
    expect(await cancelarAssinatura(teste.deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: true });
    expect(await cancelarAssinatura(teste.deps, 'cli-1', SISTEMA, AGORA)).toMatchObject({ ok: false, status: 409 });
    expect(teste.asaas.removerAssinatura).toHaveBeenCalledTimes(1);
  });

  it('em teste com a primeira cobrança pendente guardada: cancelada na hora', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' }];
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toEqual({ ok: true, cancelaEm: null });
    expect(estado.clinica).toMatchObject({ status: 'cancelada', delete_after: '2027-03-01' });
    expect(estado.cobrancas[0].excluida).toBe(true);
  });

  it('atrasada com cobrança vencida: cancelada na hora', async () => {
    const { deps, estado } = mkDeps({ status: 'atrasada', assinaturaId: 'sub_1' });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-10-25' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'OVERDUE', vencimento: '2026-11-25' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_3', status: 'PENDING', vencimento: '2026-12-25' }), assinaturaId: 'sub_1' },
    ];
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toEqual({ ok: true, cancelaEm: null });
    expect(estado.clinica.status).toBe('cancelada');
  });

  it('período pago já terminou: cancelada na hora', async () => {
    const { deps, estado } = mkDeps({ status: 'suspensa', assinaturaId: 'sub_1' });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-09-10' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'OVERDUE', vencimento: '2026-10-10' }), assinaturaId: 'sub_1' },
    ];
    expect(await cancelarAssinatura(deps, 'cli-1', SISTEMA, AGORA)).toEqual({ ok: true, cancelaEm: null });
    expect(estado.clinica.status).toBe('cancelada');
  });
});

describe('trocarValor / mudarVencimento / trocarForma', () => {
  it('trocarValor com assinatura: atualiza o valor no Asaas', async () => {
    const { deps, asaas } = mkDeps({ assinaturaId: 'sub_1' });
    expect(await trocarValor(deps, 'cli-1', 19900)).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { valorCentavos: 19900 });
  });

  it('trocarValor sem cobrança paga: as faturas já geradas em aberto (pendente e vencida) passam ao valor novo', async () => {
    const { deps, asaas, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [
        cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }),
        cob({ asaasId: 'pay_2', status: 'OVERDUE', vencimento: '2026-11-10' }),
        cob({ asaasId: 'pay_x', status: 'PENDING', excluida: true }),
        cob({ asaasId: 'pay_3', status: 'PENDING', valorCentavos: 19900, vencimento: '2027-01-10' }),
      ]),
    });
    asaas.atualizarAssinatura.mockImplementation(async () => { estado.ordem.push('asaas.assinatura'); });
    asaas.atualizarValorCobranca.mockImplementation(async () => { estado.ordem.push('asaas.cobranca'); });
    deps.salvarCobrancas.mockImplementationOnce(async (_id, lista, assinaturaId) => {
      estado.ordem.push('banco');
      estado.cobrancas = lista.map((c) => ({ ...c, assinaturaId }));
    });
    expect(await trocarValor(deps, 'cli-1', 19900)).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { valorCentavos: 19900 });
    expect(asaas.atualizarValorCobranca.mock.calls).toEqual([['pay_1', 19900], ['pay_2', 19900]]);
    expect(estado.ordem).toEqual(['asaas.assinatura', 'asaas.cobranca', 'asaas.cobranca', 'banco']);
    expect(estado.cobrancas.filter((c) => !c.excluida).map((c) => [c.asaasId, c.valorCentavos, c.status, c.vencimento])).toEqual([
      ['pay_1', 19900, 'PENDING', '2026-12-10'],
      ['pay_2', 19900, 'OVERDUE', '2026-11-10'],
      ['pay_3', 19900, 'PENDING', '2027-01-10'],
    ]);
  });

  it('trocarValor com cobrança paga: só a assinatura muda, as faturas geradas ficam com o valor delas', async () => {
    const { deps, asaas } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [
        cob({ asaasId: 'pay_0', status: 'CONFIRMED', vencimento: '2026-11-10' }),
        cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }),
      ]),
    });
    expect(await trocarValor(deps, 'cli-1', 19900)).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { valorCentavos: 19900 });
    expect(asaas.atualizarValorCobranca).not.toHaveBeenCalled();
  });

  it('trocarValor: erro do Asaas ao mudar uma fatura → 502 e banco intacto', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'PENDING' })]),
      atualizarValorCobranca: vi.fn(async () => { throw new AsaasAssinaturaError('invalid_data', 'Valor inválido'); }),
    });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'PENDING' }), assinaturaId: 'sub_1' }];
    expect(await trocarValor(deps, 'cli-1', 19900)).toEqual({ ok: false, status: 502, error: 'Asaas: Valor inválido' });
    expect(deps.salvarCobrancas).not.toHaveBeenCalled();
    expect(estado.cobrancas[0]).toMatchObject({ valorCentavos: 9900 });
  });

  it('trocarValor: preço que não é inteiro (NaN, fração) → 422 sem chamar o Asaas', async () => {
    for (const preco of [Number.NaN, 99.5, Number.POSITIVE_INFINITY]) {
      const { deps, asaas, estado } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' });
      expect(await trocarValor(deps, 'cli-1', preco)).toMatchObject({ ok: false, status: 422 });
      expect(asaas.removerAssinatura).not.toHaveBeenCalled();
      expect(asaas.atualizarAssinatura).not.toHaveBeenCalled();
      expect(estado.clinica.assinaturaId).toBe('sub_1');
    }
  });

  it('trocarValor/mudarVencimento sem assinatura: ok sem chamar o Asaas', async () => {
    const { deps } = mkDeps();
    expect(await trocarValor(deps, 'cli-1', 19900)).toEqual({ ok: true });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: true });
    expect(deps.asaas).not.toHaveBeenCalled();
  });

  it('trocarValor para plano gratuito: remove no Asaas antes, limpa o id, exclui as em aberto, situação igual', async () => {
    const { deps, asaas, estado } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' });
    asaas.removerAssinatura.mockImplementation(async () => { estado.ordem.push('asaas'); });
    estado.cobrancas = [
      { ...cob({ asaasId: 'pay_1', status: 'RECEIVED', vencimento: '2026-11-10' }), assinaturaId: 'sub_1' },
      { ...cob({ asaasId: 'pay_2', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' },
    ];
    expect(await trocarValor(deps, 'cli-1', 0, ADMIN)).toEqual({ ok: true });
    expect(asaas.removerAssinatura).toHaveBeenCalledWith('sub_1');
    expect(asaas.atualizarAssinatura).not.toHaveBeenCalled();
    expect(estado.ordem).toEqual(['asaas', 'salvar']);
    expect(estado.clinica).toMatchObject({ status: 'ativa', assinaturaId: null, cancelAt: null });
    expect(estado.cobrancas.map((c) => c.excluida)).toEqual([false, true]);
    expect(estado.eventos).toContainEqual({ tipo: 'cobranca', quem: ADMIN, detalhe: { acao: 'encerrada', motivo: 'plano_gratuito' } });
  });

  it('trocarValor para plano gratuito: assinatura já removida (404) segue; Asaas fora → 502 e banco intacto', async () => {
    const sumiu = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' }, {
      removerAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('not_found'); }),
    });
    expect(await trocarValor(sumiu.deps, 'cli-1', 0)).toEqual({ ok: true });
    expect(sumiu.estado.clinica.assinaturaId).toBeNull();

    const fora = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' }, {
      removerAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('unavailable'); }),
    });
    expect(await trocarValor(fora.deps, 'cli-1', 0)).toMatchObject({ ok: false, status: 502 });
    expect(fora.deps.salvar).not.toHaveBeenCalled();
    expect(fora.deps.marcarAusentesExcluidas).not.toHaveBeenCalled();
    expect(fora.estado.clinica.assinaturaId).toBe('sub_1');
    expect(fora.estado.eventos).toEqual([]);
  });

  it('mudarVencimento: atualiza no Asaas; data inválida → 422; erro do Asaas → 502', async () => {
    const { deps, asaas } = mkDeps({ assinaturaId: 'sub_1' });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { proximoVencimento: '2026-12-20' });
    expect(await mudarVencimento(deps, 'cli-1', '2026-13-40')).toMatchObject({ ok: false, status: 422 });
    asaas.atualizarAssinatura.mockRejectedValueOnce(new AsaasAssinaturaError('invalid_data', 'Data no passado'));
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: false, status: 502, error: 'Asaas: Data no passado' });
    expect(deps.salvar).not.toHaveBeenCalled();
  });

  it('mudarVencimento sem cobrança paga: move também as cobranças já geradas (pendente e vencida) e grava como pendente', async () => {
    const { deps, asaas, estado } = mkDeps({ status: 'suspensa', trialEndsAt: '2026-11-20', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [
        cob({ asaasId: 'pay_1', status: 'OVERDUE', vencimento: '2026-11-20' }),
        cob({ asaasId: 'pay_x', status: 'PENDING', vencimento: '2026-12-20', excluida: true }),
      ]),
    });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'OVERDUE', vencimento: '2026-11-20' }), assinaturaId: 'sub_1' }];
    asaas.atualizarAssinatura.mockImplementation(async () => { estado.ordem.push('asaas.assinatura'); });
    asaas.atualizarVencimentoCobranca.mockImplementation(async () => { estado.ordem.push('asaas.cobranca'); });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { proximoVencimento: '2026-12-20' });
    expect(asaas.atualizarVencimentoCobranca.mock.calls).toEqual([['pay_1', '2026-12-20']]);
    expect(estado.cobrancas.find((c) => c.asaasId === 'pay_1')).toMatchObject({ vencimento: '2026-12-20', status: 'PENDING', excluida: false });
    // o recálculo roda: sem vencida e sem paga, a suspensa continua suspensa (quem reabre o teste é o Admin)
    expect(estado.clinica.status).toBe('suspensa');
  });

  it('mudarVencimento em teste: move a 1ª fatura pendente', async () => {
    const { deps, asaas, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' })]),
    });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-31')).toEqual({ ok: true });
    expect(asaas.atualizarVencimentoCobranca).toHaveBeenCalledWith('pay_1', '2026-12-31');
    expect(estado.cobrancas).toEqual([expect.objectContaining({ asaasId: 'pay_1', vencimento: '2026-12-31', status: 'PENDING' })]);
  });

  it('mudarVencimento com cobrança paga: só a assinatura muda, as faturas geradas ficam', async () => {
    const { deps, asaas } = mkDeps({ status: 'ativa', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [
        cob({ asaasId: 'pay_0', status: 'RECEIVED', vencimento: '2026-11-10' }),
        cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }),
      ]),
    });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalled();
    expect(asaas.atualizarVencimentoCobranca).not.toHaveBeenCalled();
  });

  it('mudarVencimento: erro do Asaas ao mover uma fatura → 502 e banco intacto', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' })]),
      atualizarVencimentoCobranca: vi.fn(async () => { throw new AsaasAssinaturaError('invalid_data', 'Data inválida'); }),
    });
    estado.cobrancas = [{ ...cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-12-10' }), assinaturaId: 'sub_1' }];
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20')).toEqual({ ok: false, status: 502, error: 'Asaas: Data inválida' });
    expect(deps.salvarCobrancas).not.toHaveBeenCalled();
    expect(deps.salvarSituacaoSeIgual).not.toHaveBeenCalled();
    expect(estado.cobrancas[0]).toMatchObject({ vencimento: '2026-12-10' });
  });

  it('mudarVencimento com recalcular: false não recalcula (o Admin grava o fim do teste antes)', async () => {
    const { deps, estado } = mkDeps({ trialEndsAt: '2026-11-30', assinaturaId: 'sub_1' }, {
      cobrancasDaAssinatura: vi.fn(async () => [cob({ asaasId: 'pay_1', status: 'PENDING', vencimento: '2026-11-30' })]),
    });
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20', { recalcular: false, agora: AGORA })).toEqual({ ok: true });
    expect(estado.clinica.status).toBe('em_teste');
    expect(await mudarVencimento(deps, 'cli-1', '2026-12-20', { agora: AGORA })).toEqual({ ok: true });
    expect(estado.clinica.status).toBe('suspensa');
  });

  it('trocarForma: Asaas antes de gravar billing_method, com evento', async () => {
    const { deps, asaas, estado } = mkDeps({ assinaturaId: 'sub_1' });
    asaas.atualizarAssinatura.mockImplementation(async () => { estado.ordem.push('asaas'); });
    expect(await trocarForma(deps, 'cli-1', 'pix_boleto', ADMIN, AGORA)).toEqual({ ok: true });
    expect(asaas.atualizarAssinatura).toHaveBeenCalledWith('sub_1', { forma: 'pix_boleto' });
    expect(estado.ordem).toEqual(['asaas', 'salvar']);
    expect(estado.clinica.forma).toBe('pix_boleto');
    expect(deps.salvar).toHaveBeenCalledWith('cli-1', { billing_method: 'pix_boleto' });
    expect(estado.eventos).toContainEqual({ tipo: 'cobranca', quem: ADMIN, detalhe: { acao: 'forma', de: 'cartao', para: 'pix_boleto' } });
  });

  it('trocarForma: erro do Asaas → 502 e nada gravado', async () => {
    const { deps, estado } = mkDeps({ assinaturaId: 'sub_1' }, {
      atualizarAssinatura: vi.fn(async () => { throw new AsaasAssinaturaError('unavailable'); }),
    });
    expect(await trocarForma(deps, 'cli-1', 'pix_boleto', SISTEMA, AGORA)).toMatchObject({ ok: false, status: 502 });
    expect(deps.salvar).not.toHaveBeenCalled();
    expect(estado.clinica.forma).toBe('cartao');
    expect(estado.eventos).toEqual([]);
  });

  it('trocarForma sem assinatura: só grava; forma inválida → 422; mesma forma → nada', async () => {
    const { deps, estado } = mkDeps();
    expect(await trocarForma(deps, 'cli-1', 'pix_boleto', SISTEMA, AGORA)).toEqual({ ok: true });
    expect(deps.asaas).not.toHaveBeenCalled();
    expect(estado.clinica.forma).toBe('pix_boleto');
    expect(await trocarForma(deps, 'cli-1', 'boleto' as never, SISTEMA, AGORA)).toMatchObject({ ok: false, status: 422 });
    deps.salvar.mockClear();
    expect(await trocarForma(deps, 'cli-1', 'pix_boleto', SISTEMA, AGORA)).toEqual({ ok: true });
    expect(deps.salvar).not.toHaveBeenCalled();
  });
});
