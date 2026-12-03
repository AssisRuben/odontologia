import { describe, expect, it } from 'vitest';
import {
  billingTypeDe,
  cobrancaEmAberto,
  fimDoPeriodo,
  linkSeguro,
  ROTULO_STATUS_COBRANCA,
  situacaoPelaCobranca,
  type CobrancaAssinatura,
} from '@/lib/assinatura/regras';
import type { Situacao } from '@/lib/plataforma/situacao';

const agora = new Date('2026-12-10T15:00:00Z');
const base = { status: 'ativa' as Situacao, manualSuspension: false, temAssinatura: true, graceDays: 10, trialEndsAt: null as string | null, cancelAt: null as string | null };
const cob = (status: string, vencimento: string, extra: Partial<CobrancaAssinatura> = {}): CobrancaAssinatura => ({
  asaasId: vencimento, vencimento, valorCentavos: 9900, status, link: null, pagaEm: null, excluida: false, ...extra,
});

describe('situacaoPelaCobranca', () => {
  it('paga → ativa, inclusive vindo de suspensa sem suspensão manual', () => {
    expect(situacaoPelaCobranca({ ...base, status: 'suspensa' }, [cob('RECEIVED', '2026-11-01')], agora)).toBe('ativa');
  });
  it('vencida há 9 dias em clínica que já pagou → atrasada; há 10 → suspensa', () => {
    const paga = cob('RECEIVED', '2026-10-01');
    expect(situacaoPelaCobranca(base, [paga, cob('OVERDUE', '2026-12-01')], agora)).toBe('atrasada');
    expect(situacaoPelaCobranca(base, [paga, cob('OVERDUE', '2026-11-30')], agora)).toBe('suspensa');
  });
  it('teste vencido sem nenhum pagamento → suspensa (não atrasada)', () => {
    expect(situacaoPelaCobranca({ ...base, status: 'em_teste', trialEndsAt: '2026-12-09' }, [cob('OVERDUE', '2026-12-09')], agora)).toBe('suspensa');
  });
  it('teste vencido sem cobrança alguma → suspensa; último dia do teste → em_teste', () => {
    expect(situacaoPelaCobranca({ ...base, status: 'em_teste', trialEndsAt: '2026-12-09' }, [], agora)).toBe('suspensa');
    expect(situacaoPelaCobranca({ ...base, status: 'em_teste', trialEndsAt: '2026-12-10' }, [], agora)).toBe('em_teste');
  });
  it('em teste com fatura pendente continua em_teste', () => {
    expect(situacaoPelaCobranca({ ...base, status: 'em_teste', trialEndsAt: '2026-12-20' }, [cob('PENDING', '2026-12-20')], agora)).toBe('em_teste');
  });
  it('cancelada e suspensão manual nunca mudam', () => {
    expect(situacaoPelaCobranca({ ...base, status: 'cancelada' }, [cob('RECEIVED', '2026-11-01')], agora)).toBe('cancelada');
    expect(situacaoPelaCobranca({ ...base, status: 'suspensa', manualSuspension: true }, [cob('RECEIVED', '2026-11-01')], agora)).toBe('suspensa');
  });
  it('cancelAt no passado → cancelada; cancelAt hoje → continua', () => {
    expect(situacaoPelaCobranca({ ...base, cancelAt: '2026-12-09' }, [], agora)).toBe('cancelada');
    expect(situacaoPelaCobranca({ ...base, cancelAt: '2026-12-10' }, [cob('RECEIVED', '2026-11-01')], agora)).toBe('ativa');
  });
  it('sem assinatura não muda', () => {
    expect(situacaoPelaCobranca({ ...base, temAssinatura: false, status: 'em_teste', trialEndsAt: '2026-12-01' }, [cob('OVERDUE', '2026-11-01')], agora)).toBe('em_teste');
  });
  it('ignora cobrança excluída', () => {
    expect(situacaoPelaCobranca(base, [cob('RECEIVED', '2026-11-01'), cob('OVERDUE', '2026-11-01', { excluida: true, asaasId: 'x' })], agora)).toBe('ativa');
  });
});

describe('cobrancaEmAberto', () => {
  it('prefere a vencida mais antiga, senão a pendente mais próxima', () => {
    const l = [cob('PENDING', '2026-12-20'), cob('OVERDUE', '2026-12-05'), cob('OVERDUE', '2026-11-05'), cob('PENDING', '2026-12-15')];
    expect(cobrancaEmAberto(l)?.vencimento).toBe('2026-11-05');
    expect(cobrancaEmAberto(l.filter((c) => c.status === 'PENDING'))?.vencimento).toBe('2026-12-15');
    expect(cobrancaEmAberto([cob('OVERDUE', '2026-11-05', { excluida: true }), cob('RECEIVED', '2026-10-05')])).toBeNull();
  });
});

describe('fimDoPeriodo', () => {
  it('dia anterior ao vencimento pendente mais próximo', () => {
    expect(fimDoPeriodo([cob('RECEIVED', '2026-12-05'), cob('PENDING', '2027-01-05'), cob('PENDING', '2027-02-05')], agora)).toBe('2027-01-04');
  });
  it('sem nenhuma paga (teste com a primeira pendente) → null', () => {
    expect(fimDoPeriodo([cob('PENDING', '2027-01-05')], agora)).toBeNull();
    expect(fimDoPeriodo([cob('RECEIVED', '2026-11-05', { excluida: true }), cob('PENDING', '2026-12-05')], agora)).toBeNull();
  });
  it('com alguma vencida (período atual não pago) → null, mesmo com paga antes', () => {
    expect(fimDoPeriodo([cob('RECEIVED', '2026-10-05'), cob('OVERDUE', '2026-11-05'), cob('PENDING', '2026-12-05')], agora)).toBeNull();
  });
  it('sem pendente, última paga + 1 mês - 1 dia; sem paga, null', () => {
    expect(fimDoPeriodo([cob('RECEIVED', '2026-12-05'), cob('CONFIRMED', '2026-11-05')], agora)).toBe('2027-01-04');
    expect(fimDoPeriodo([cob('RECEIVED', '2027-01-31')], agora)).toBe('2027-02-27');
    expect(fimDoPeriodo([cob('OVERDUE', '2026-12-05')], agora)).toBeNull();
    expect(fimDoPeriodo([], agora)).toBeNull();
  });
});

describe('linkSeguro, billingTypeDe e rótulos', () => {
  it('linkSeguro aceita só https', () => {
    expect(linkSeguro('https://www.asaas.com/i/abc')).toBe('https://www.asaas.com/i/abc');
    expect(linkSeguro('http://x.com')).toBeNull();
    expect(linkSeguro('javascript:alert(1)')).toBeNull();
    expect(linkSeguro('lixo')).toBeNull();
    expect(linkSeguro(null)).toBeNull();
  });
  it('billingTypeDe', () => {
    expect(billingTypeDe('cartao')).toBe('CREDIT_CARD');
    expect(billingTypeDe('pix_boleto')).toBe('UNDEFINED');
  });
  it('rótulos de status', () => {
    expect(ROTULO_STATUS_COBRANCA.OVERDUE).toBe('Vencida');
    expect(ROTULO_STATUS_COBRANCA.REFUNDED).toBe('Estornada');
  });
});
