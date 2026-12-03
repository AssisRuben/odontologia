import { describe, expect, it, vi } from 'vitest';
import { createCobrancaDeps, createEventoDeps } from '@/lib/assinatura/repo';
import { fakeAdmin } from '../fakeSupabase';

const linha = {
  id: 'cli-1', name: 'Clínica Sorriso Exemplo', phone: null, status: 'em_teste', trial_ends_at: '2026-12-10', cancel_at: null,
  grace_days: 10, manual_suspension: false, signup_pending: false, billing_document: '52998224725',
  billing_email: 'dono@exemplo.com', billing_method: 'cartao', asaas_customer_id: null, asaas_subscription_id: null,
  plans: { id: 'plan-1', name: 'Essencial', price_cents: 9900 },
};

describe('createCobrancaDeps', () => {
  it('carregar lê a clínica com o plano', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: linha, error: null }));
    expect(await createCobrancaDeps(admin).carregar('cli-1')).toEqual({
      id: 'cli-1', nome: 'Clínica Sorriso Exemplo', telefone: null, status: 'em_teste', trialEndsAt: '2026-12-10', cancelAt: null,
      graceDays: 10, manualSuspension: false, signupPending: false, documento: '52998224725', emailCobranca: 'dono@exemplo.com',
      forma: 'cartao', clienteId: null, assinaturaId: null, plano: { id: 'plan-1', nome: 'Essencial', precoCentavos: 9900 },
    });
    expect(queries[0].table).toBe('clinics');
    expect(queries[0].calls).toContainEqual(['eq', 'id', 'cli-1']);
  });

  it('carregar: sem linha → null; erro → lança', async () => {
    expect(await createCobrancaDeps(fakeAdmin(() => ({ data: null, error: null })).admin).carregar('x')).toBeNull();
    await expect(createCobrancaDeps(fakeAdmin(() => ({ data: null, error: { message: 'boom' } })).admin).carregar('x'))
      .rejects.toThrow('boom');
  });

  it('salvarClienteSeVazio só grava com asaas_customer_id vazio', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    expect(await createCobrancaDeps(admin).salvarClienteSeVazio('cli-1', 'cus_1')).toBe(true);
    expect(queries[0].calls).toEqual([
      ['update', { asaas_customer_id: 'cus_1' }], ['eq', 'id', 'cli-1'], ['is', 'asaas_customer_id', null], ['select', 'id'],
    ]);
    expect(await createCobrancaDeps(fakeAdmin(() => ({ data: [], error: null })).admin).salvarClienteSeVazio('cli-1', 'cus_1')).toBe(false);
  });

  it('salvarAssinaturaSeVazia só grava com asaas_subscription_id vazio', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [], error: null }));
    expect(await createCobrancaDeps(admin).salvarAssinaturaSeVazia('cli-1', 'sub_1')).toBe(false);
    expect(queries[0].calls).toEqual([
      ['update', { asaas_subscription_id: 'sub_1' }], ['eq', 'id', 'cli-1'], ['is', 'asaas_subscription_id', null], ['select', 'id'],
    ]);
  });

  it('salvarSituacaoSeIgual confere status, suspensão manual e assinatura', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    const deps = createCobrancaDeps(admin);
    expect(await deps.salvarSituacaoSeIgual('cli-1', { status: 'em_teste', assinaturaId: 'sub_1' }, { status: 'ativa' })).toBe(true);
    expect(queries[0].calls).toEqual([
      ['update', { status: 'ativa' }], ['eq', 'id', 'cli-1'], ['eq', 'status', 'em_teste'], ['eq', 'manual_suspension', false],
      ['eq', 'asaas_subscription_id', 'sub_1'], ['select', 'id'],
    ]);
    await deps.salvarSituacaoSeIgual('cli-1', { status: 'ativa', assinaturaId: null }, { status: 'cancelada' });
    expect(queries[1].calls).toContainEqual(['is', 'asaas_subscription_id', null]);
  });

  it('salvarCobrancas faz upsert por (clinic_id, asaas_payment_id)', async () => {
    const { admin, queries } = fakeAdmin();
    await createCobrancaDeps(admin).salvarCobrancas('cli-1', [{
      asaasId: 'pay_1', vencimento: '2026-12-10', valorCentavos: 9900, status: 'PENDING', link: 'https://exemplo.com/f',
      pagaEm: null, excluida: false,
    }], 'sub_1');
    expect(queries[0].table).toBe('subscription_payments');
    const upsert = queries[0].calls.find((c) => c[0] === 'upsert')!;
    expect(upsert[1]).toEqual([expect.objectContaining({
      clinic_id: 'cli-1', asaas_payment_id: 'pay_1', asaas_subscription_id: 'sub_1', due_date: '2026-12-10', value_cents: 9900,
      status: 'PENDING', invoice_url: 'https://exemplo.com/f', paid_at: null, deleted: false,
    })]);
    expect(upsert[2]).toEqual({ onConflict: 'clinic_id,asaas_payment_id' });
  });

  it('salvarCobrancas sem cobranças não chama o banco', async () => {
    const { admin, queries } = fakeAdmin();
    await createCobrancaDeps(admin).salvarCobrancas('cli-1', [], 'sub_1');
    expect(queries).toHaveLength(0);
  });

  it('marcarAusentesExcluidas marca as da assinatura fora da lista', async () => {
    const { admin, queries } = fakeAdmin();
    await createCobrancaDeps(admin).marcarAusentesExcluidas('cli-1', 'sub_1', ['pay_1', 'pay"2']);
    expect(queries[0].calls).toContainEqual(['eq', 'clinic_id', 'cli-1']);
    expect(queries[0].calls).toContainEqual(['eq', 'asaas_subscription_id', 'sub_1']);
    expect(queries[0].calls).toContainEqual(['eq', 'deleted', false]);
    expect(queries[0].calls).toContainEqual(['not', 'status', 'in', '(RECEIVED,CONFIRMED,RECEIVED_IN_CASH)']);
    expect(queries[0].calls).toContainEqual(['not', 'asaas_payment_id', 'in', '("pay_1","pay\\"2")']);
  });

  it('cobrancas lê da assinatura; sem assinatura, todas da clínica', async () => {
    const rows = [{
      asaas_payment_id: 'pay_1', due_date: '2026-12-10', value_cents: 9900, status: 'RECEIVED', invoice_url: null,
      paid_at: '2026-12-09', deleted: false,
    }];
    const { admin, queries } = fakeAdmin(() => ({ data: rows, error: null }));
    const deps = createCobrancaDeps(admin);
    expect(await deps.cobrancas('cli-1', 'sub_1')).toEqual([{
      asaasId: 'pay_1', vencimento: '2026-12-10', valorCentavos: 9900, status: 'RECEIVED', link: null, pagaEm: '2026-12-09', excluida: false,
    }]);
    expect(queries[0].calls).toContainEqual(['eq', 'asaas_subscription_id', 'sub_1']);
    await deps.cobrancas('cli-1', null);
    expect(queries[1].calls.filter((c) => c[1] === 'asaas_subscription_id')).toEqual([]);
  });

  it('evento grava em clinic_events com quem', async () => {
    const { admin, queries } = fakeAdmin();
    await createCobrancaDeps(admin).evento('cli-1', 'cobranca', { adminUserId: 'adm-1', nome: 'Admin Teste' }, { acao: 'ativada' });
    expect(queries[0].table).toBe('clinic_events');
    expect(queries[0].calls).toContainEqual(['insert', {
      clinic_id: 'cli-1', tipo: 'cobranca', quem_user_id: 'adm-1', quem_nome: 'Admin Teste', detalhe: { acao: 'ativada' },
    }]);
  });

  it('auditoria só com admin', async () => {
    const { admin, queries } = fakeAdmin();
    const deps = createCobrancaDeps(admin);
    await deps.auditoria({ adminUserId: null, nome: null }, 'cli-1', 'cobranca.cancelar', {});
    expect(queries).toHaveLength(0);
    await deps.auditoria({ adminUserId: 'adm-1', nome: 'Admin Teste' }, 'cli-1', 'cobranca.cancelar', { cancelaEm: null });
    expect(queries[0].table).toBe('admin_audit_log');
    expect(queries[0].calls).toContainEqual(['insert', {
      admin_user_id: 'adm-1', clinic_id: 'cli-1', action: 'cobranca.cancelar', details: { cancelaEm: null },
    }]);
  });

  it('asaas usa a fábrica recebida', () => {
    const fabrica = vi.fn();
    createCobrancaDeps(fakeAdmin().admin, fabrica).asaas();
    expect(fabrica).toHaveBeenCalled();
  });
});

describe('createEventoDeps', () => {
  it('registrarEvento: 23505 → null (repetido); outro erro → lança; sucesso → id', async () => {
    expect(await createEventoDeps(fakeAdmin(() => ({ data: null, error: { code: '23505', message: 'dup' } })).admin)
      .registrarEvento({ asaasEventId: 'e1', clinicId: null, evento: 'X', payload: {} })).toBeNull();
    await expect(createEventoDeps(fakeAdmin(() => ({ data: null, error: { code: '08006', message: 'boom' } })).admin)
      .registrarEvento({ asaasEventId: 'e1', clinicId: null, evento: 'X', payload: {} })).rejects.toThrow('boom');
    const { admin, queries } = fakeAdmin(() => ({ data: { id: 'ev-1' }, error: null }));
    expect(await createEventoDeps(admin).registrarEvento({ asaasEventId: 'e1', clinicId: 'cli-1', evento: 'X', payload: { a: 1 } }))
      .toEqual({ id: 'ev-1' });
    expect(queries[0].table).toBe('subscription_events');
    expect(queries[0].calls[0]).toEqual(['insert', { asaas_event_id: 'e1', clinic_id: 'cli-1', event: 'X', payload: { a: 1 } }]);
  });

  it('pendentesDeCobranca filtra confirmadas, sem assinatura, em teste, com forma e sem cancelamento', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    expect(await createEventoDeps(admin).pendentesDeCobranca()).toEqual(['cli-1']);
    expect(queries[0].calls).toEqual([
      ['select', 'id'], ['eq', 'signup_pending', false], ['is', 'asaas_subscription_id', null], ['eq', 'status', 'em_teste'],
      ['not', 'billing_method', 'is', null], ['is', 'cancel_at', null],
    ]);
  });

  it('cadastrosVencidos: signup_pending e criados há mais de 7 dias, com os logins', async () => {
    const { admin, queries } = fakeAdmin((q) => ({ data: q.table === 'clinics' ? [{ id: 'cli-1' }] : [{ user_id: 'u-1' }], error: null }));
    expect(await createEventoDeps(admin).cadastrosVencidos(new Date('2026-12-08T12:00:00Z')))
      .toEqual([{ clinicId: 'cli-1', userIds: ['u-1'] }]);
    expect(queries[0].calls).toContainEqual(['eq', 'signup_pending', true]);
    expect(queries[0].calls).toContainEqual(['lt', 'created_at', '2026-12-01T12:00:00.000Z']);
    expect(queries[1].table).toBe('clinic_users');
  });

  const naoConfirmado = () => vi.fn(async () => ({ data: { user: { id: 'u', email_confirmed_at: null } }, error: null }));

  it('apagarCadastro apaga a clínica (só se ainda pendente) e depois os logins, seguindo se um falhar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    const deleteUser = vi.fn().mockResolvedValueOnce({ error: { message: 'falhou' } }).mockResolvedValueOnce({ error: null });
    (admin as unknown as { auth: unknown }).auth = { admin: { deleteUser, getUserById: naoConfirmado() } };
    expect(await createEventoDeps(admin).apagarCadastro({ clinicId: 'cli-1', userIds: ['u-1', 'u-2'] })).toBe('apagado');
    expect(queries[0].calls).toContainEqual(['delete']);
    expect(queries[0].calls).toContainEqual(['eq', 'signup_pending', true]);
    expect(deleteUser).toHaveBeenCalledTimes(2);
  });

  it('apagarCadastro: clínica já confirmada (nada apagado) não toca nos logins', async () => {
    const { admin } = fakeAdmin(() => ({ data: [], error: null }));
    const deleteUser = vi.fn();
    (admin as unknown as { auth: unknown }).auth = { admin: { deleteUser, getUserById: naoConfirmado() } };
    expect(await createEventoDeps(admin).apagarCadastro({ clinicId: 'cli-1', userIds: ['u-1'] })).toBe('nada');
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('apagarCadastro: login com e-mail confirmado (fora de /auth/confirmar) → não apaga, só tira o signup_pending', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    const deleteUser = vi.fn();
    const getUserById = vi.fn(async () => ({ data: { user: { id: 'u-1', email_confirmed_at: '2026-11-25T10:00:00Z' } }, error: null }));
    (admin as unknown as { auth: unknown }).auth = { admin: { deleteUser, getUserById } };
    expect(await createEventoDeps(admin).apagarCadastro({ clinicId: 'cli-1', userIds: ['u-1'] })).toBe('confirmado');
    expect(getUserById).toHaveBeenCalledWith('u-1');
    expect(deleteUser).not.toHaveBeenCalled();
    expect(queries).toHaveLength(1);
    expect(queries[0].calls).toEqual([
      ['update', { signup_pending: false }], ['eq', 'id', 'cli-1'], ['eq', 'signup_pending', true], ['select', 'id'],
    ]);
  });

  it('apagarCadastro: erro ao ler o login → lança sem apagar nada', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'cli-1' }], error: null }));
    const deleteUser = vi.fn();
    const getUserById = vi.fn(async () => ({ data: { user: null }, error: { message: 'auth fora' } }));
    (admin as unknown as { auth: unknown }).auth = { admin: { deleteUser, getUserById } };
    await expect(createEventoDeps(admin).apagarCadastro({ clinicId: 'cli-1', userIds: ['u-1'] })).rejects.toThrow('auth fora');
    expect(queries).toEqual([]);
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('limparTentativas apaga signup_attempts com mais de 1 dia, num só comando', async () => {
    const { admin, queries } = fakeAdmin();
    await createEventoDeps(admin).limparTentativas(new Date('2026-12-08T12:00:00Z'));
    expect(queries).toHaveLength(1);
    expect(queries[0].table).toBe('signup_attempts');
    expect(queries[0].calls).toEqual([['delete'], ['lt', 'created_at', '2026-12-07T12:00:00.000Z']]);
    await expect(createEventoDeps(fakeAdmin(() => ({ data: null, error: { message: 'boom' } })).admin).limparTentativas(new Date()))
      .rejects.toThrow('boom');
  });
});
