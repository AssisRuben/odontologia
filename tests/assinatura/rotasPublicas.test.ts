import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { fakeAdmin } from '../fakeSupabase';

const estado = vi.hoisted(() => ({
  admin: null as unknown,
  verifyOtp: null as unknown as (a: unknown) => Promise<unknown>,
  ativar: null as unknown as (...a: unknown[]) => Promise<unknown>,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => estado.admin }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { verifyOtp: (a: unknown) => estado.verifyOtp(a) } }),
}));
vi.mock('@/lib/assinatura/cobranca', async (orig) => ({
  ...(await orig<typeof import('@/lib/assinatura/cobranca')>()),
  ativarCobranca: (...a: unknown[]) => estado.ativar(...a),
}));

import { GET as PLANOS } from '@/app/api/public/planos/route';
import { POST as CADASTRO } from '@/app/api/public/cadastro/route';
import { GET as CONFIRMAR } from '@/app/auth/confirmar/route';
import { rotaSemLogin } from '@/lib/auth/rotaSemLogin';

const PLANO = '11111111-1111-4111-8111-111111111111';
const CID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.exemplo.com');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'chave-anon-de-teste');
  vi.stubEnv('APP_URL', 'https://app.exemplo.com');
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('GET /api/public/planos', () => {
  it('lista só públicos ativos, na ordem, com CORS e cache', async () => {
    const f = fakeAdmin(() => ({
      data: [{ id: PLANO, name: 'Básico', description: 'Para começar', price_cents: 9900, max_professionals: 2, trial_days: 14, modules: ['financeiro'] }],
      error: null,
    }));
    estado.admin = f.admin;
    const r = await PLANOS();
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await r.json()).toEqual({
      planos: [{ id: PLANO, nome: 'Básico', descricao: 'Para começar', precoCentavos: 9900, maxProfissionais: 2, diasTeste: 14, modulos: ['financeiro'] }],
    });
    const q = f.queries[0];
    expect(q.table).toBe('plans');
    expect(q.calls).toContainEqual(['eq', 'public', true]);
    expect(q.calls).toContainEqual(['eq', 'active', true]);
    expect(q.calls.filter((c) => c[0] === 'order').map((c) => c[1])).toEqual(['sort_order', 'name']);
  });

  it('erro do banco → 500 { error }', async () => {
    estado.admin = fakeAdmin(() => ({ data: null, error: { message: 'x' } })).admin;
    const r = await PLANOS();
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ error: 'Erro interno. Tente novamente.' });
  });
});

describe('POST /api/public/cadastro', () => {
  it('corpo inválido → 422 sem contar tentativa', async () => {
    const f = fakeAdmin();
    estado.admin = f.admin;
    const r = await CADASTRO(new Request('http://x/api/public/cadastro', { method: 'POST', body: JSON.stringify({ planoId: 'x' }) }));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: 'Escolha um plano.' });
    expect(f.queries).toEqual([]);
  });

  it('JSON quebrado → 422', async () => {
    estado.admin = fakeAdmin().admin;
    const r = await CADASTRO(new Request('http://x/api/public/cadastro', { method: 'POST', body: '{' }));
    expect(r.status).toBe(422);
  });

  it('limite de IP → 429 (usa o primeiro x-forwarded-for)', async () => {
    const f = fakeAdmin((q) => (q.table === 'signup_attempts' ? { data: null, count: 6, error: null } : { data: null, error: null }));
    estado.admin = f.admin;
    const body = {
      planoId: PLANO,
      clinica: { nome: 'Clínica Teste', documento: '529.982.247-25', telefone: '11987654321', endereco: 'Rua das Flores, 100' },
      voce: { nome: 'Dra. Ana Teste', email: 'ana@exemplo.com', senha: 'senha-forte-1' },
      forma: 'cartao',
    };
    const r = await CADASTRO(new Request('http://x/api/public/cadastro', {
      method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    }));
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: 'Muitas tentativas. Tente de novo mais tarde.' });
    const ipQ = f.queries.find((q) => q.calls.some((c) => c[0] === 'eq' && c[1] === 'ip_hash'))!;
    const { hashIp } = await import('@/lib/assinatura/cadastro');
    expect(ipQ.calls).toContainEqual(['eq', 'ip_hash', hashIp('203.0.113.7')]);
  });
});

describe('GET /auth/confirmar', () => {
  // numa rota, req.url traz o host em que o servidor escuta, não o público
  const url = (q: string) => new Request(`http://0.0.0.0:3000/auth/confirmar${q}`) as never;

  function monta(opts: { pendentes?: { id: string }[] } = {}) {
    const f = fakeAdmin((q) => {
      if (q.table === 'clinic_users') return { data: [{ clinic_id: CID }], error: null };
      if (q.table === 'clinics') return { data: opts.pendentes ?? [{ id: CID }], error: null };
      return { data: null, error: null };
    });
    estado.admin = f.admin;
    return f;
  }

  it('libera /auth/confirmar no proxy (só ela)', () => {
    expect(rotaSemLogin('/auth/confirmar')).toBe(true);
    expect(rotaSemLogin('/auth/outra')).toBe(false);
  });

  it('APP_URL com barra no fim não duplica a barra', async () => {
    vi.stubEnv('APP_URL', 'https://app.exemplo.com/');
    monta();
    const r = await CONFIRMAR(url(''));
    expect(r.headers.get('location')).toBe('https://app.exemplo.com/login?erro=link');
  });

  it('token inválido → /login?erro=link', async () => {
    monta();
    estado.verifyOtp = async () => ({ data: { user: null }, error: { message: 'Token has expired' } });
    estado.ativar = vi.fn();
    const r = await CONFIRMAR(url('?token_hash=abc&type=email'));
    expect(r.status).toBe(307);
    expect(r.headers.get('location')).toBe('https://app.exemplo.com/login?erro=link');
    expect(estado.ativar).not.toHaveBeenCalled();
  });

  it('sem token ou tipo desconhecido → /login?erro=link sem chamar verifyOtp', async () => {
    monta();
    const verify = vi.fn();
    estado.verifyOtp = verify;
    for (const q of ['', '?type=email', '?token_hash=abc&type=recovery']) {
      const r = await CONFIRMAR(url(q));
      expect(r.headers.get('location')).toBe('https://app.exemplo.com/login?erro=link');
    }
    expect(verify).not.toHaveBeenCalled();
  });

  it('válido → signup_pending falso, evento, ativarCobranca e /agenda', async () => {
    const f = monta();
    const verify = vi.fn(async () => ({ data: { user: { id: 'u-1', user_metadata: { name: 'Dra. Ana Teste' } } }, error: null }));
    estado.verifyOtp = verify;
    estado.ativar = vi.fn(async () => ({ ok: true }));
    const r = await CONFIRMAR(url('?token_hash=abc&type=signup'));
    expect(verify).toHaveBeenCalledWith({ token_hash: 'abc', type: 'signup' });
    expect(r.headers.get('location')).toBe('https://app.exemplo.com/agenda');
    const up = f.queries.find((q) => q.table === 'clinics' && q.calls.some((c) => c[0] === 'update'))!;
    expect(up.calls).toContainEqual(['update', { signup_pending: false }]);
    expect(up.calls).toContainEqual(['eq', 'signup_pending', true]);
    expect(up.calls).toContainEqual(['in', 'id', [CID]]);
    const ev = f.queries.find((q) => q.table === 'clinic_events')!;
    expect(ev.calls[0]).toEqual(['insert', expect.objectContaining({ clinic_id: CID, tipo: 'email_confirmado', quem_user_id: 'u-1', quem_nome: 'Dra. Ana Teste' })]);
    expect(estado.ativar).toHaveBeenCalledWith(expect.anything(), CID, {}, { adminUserId: null, nome: null }, expect.any(Date));
  });

  it('erro do Asaas (lança ou !ok) não impede o redirect', async () => {
    monta();
    estado.verifyOtp = async () => ({ data: { user: { id: 'u-1', user_metadata: {} } }, error: null });
    estado.ativar = vi.fn(async () => { throw new Error('Asaas fora do ar'); });
    expect(new URL((await CONFIRMAR(url('?token_hash=abc&type=email'))).headers.get('location')!).pathname).toBe('/agenda');
    estado.ativar = vi.fn(async () => ({ ok: false, status: 502, error: 'Asaas recusou' }));
    expect(new URL((await CONFIRMAR(url('?token_hash=abc&type=email'))).headers.get('location')!).pathname).toBe('/agenda');
    expect(console.error).toHaveBeenCalled();
  });

  it('usuário sem clínica pendente (convidado) só vai para /agenda', async () => {
    const f = monta({ pendentes: [] });
    estado.verifyOtp = async () => ({ data: { user: { id: 'u-2', user_metadata: {} } }, error: null });
    estado.ativar = vi.fn();
    const r = await CONFIRMAR(url('?token_hash=abc&type=email'));
    expect(new URL(r.headers.get('location')!).pathname).toBe('/agenda');
    expect(estado.ativar).not.toHaveBeenCalled();
    expect(f.queries.some((q) => q.table === 'clinic_events')).toBe(false);
  });
});

describe('cabeçalhos do next.config para /api/public', () => {
  async function cabecalhos(caminho: string) {
    // o mesmo casamento de `source` que o Next usa (sem tipos publicados)
    const { pathToRegexp } = createRequire(import.meta.url)('next/dist/compiled/path-to-regexp') as { pathToRegexp: (s: string) => RegExp };
    const { default: config } = await import('../../next.config');
    const regras = await config.headers!();
    return Object.fromEntries(regras.filter((r) => pathToRegexp(r.source).test(caminho)).flatMap((r) => r.headers.map((h) => [h.key, h.value])));
  }

  it('planos não recebe no-store (a rota manda o cache de 5 min)', async () => {
    const h = await cabecalhos('/api/public/planos');
    expect(h['Cache-Control']).toBeUndefined();
    expect(h['X-Robots-Tag']).toBe('noindex');
  });

  it('orçamento e cadastro continuam no-store e noindex', async () => {
    for (const c of ['/api/public/orcamento/abc', '/api/public/orcamento/abc/assinar', '/api/public/cadastro', '/orcamento/abc']) {
      expect(await cabecalhos(c)).toEqual({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
  });
});
