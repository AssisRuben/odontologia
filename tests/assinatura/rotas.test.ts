import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const criarAdmin = vi.fn(() => { throw new Error('não deveria tocar o banco'); });
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => criarAdmin() }));

import { POST as webhook } from '@/app/api/webhooks/assinatura/route';
import { POST as cron } from '@/app/api/cron/assinaturas/route';

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'segredo-de-teste');
  vi.stubEnv('ASSINATURA_ASAAS_WEBHOOK_TOKEN', 'token-de-teste');
});
afterEach(() => { vi.unstubAllEnvs(); criarAdmin.mockClear(); });

describe('rota do cron das assinaturas', () => {
  it('sem Authorization → 401', async () => {
    const r = await cron(new Request('http://localhost/api/cron/assinaturas', { method: 'POST' }));
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: 'Não autorizado.' });
    expect(criarAdmin).not.toHaveBeenCalled();
  });

  it('segredo errado → 401', async () => {
    const r = await cron(new Request('http://localhost/api/cron/assinaturas', { method: 'POST', headers: { authorization: 'Bearer outro' } }));
    expect(r.status).toBe(401);
  });

  it('sem CRON_SECRET configurado → 401 mesmo com cabeçalho', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const r = await cron(new Request('http://localhost/api/cron/assinaturas', { method: 'POST', headers: { authorization: 'Bearer ' } }));
    expect(r.status).toBe(401);
  });
});

describe('rota do webhook da assinatura', () => {
  it('sem token → 401 sem tocar o banco', async () => {
    const r = await webhook(new Request('http://localhost/api/webhooks/assinatura', { method: 'POST', body: '{}' }));
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: 'Não autorizado.' });
    expect(criarAdmin).not.toHaveBeenCalled();
  });

  it('token errado → 401', async () => {
    const r = await webhook(new Request('http://localhost/api/webhooks/assinatura', {
      method: 'POST', body: '{}', headers: { 'asaas-access-token': 'errado' },
    }));
    expect(r.status).toBe(401);
  });

  it('falha do banco → 500 no formato da API', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await webhook(new Request('http://localhost/api/webhooks/assinatura', {
      method: 'POST', body: '{}', headers: { 'asaas-access-token': 'token-de-teste' },
    }));
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'Erro interno. Tente novamente.' });
  });
});
