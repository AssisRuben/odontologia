import { describe, expect, it, vi } from 'vitest';
import { createCobrancaDeps } from '@/lib/assinatura/repo';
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
