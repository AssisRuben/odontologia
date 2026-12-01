import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fakeAdmin } from '../fakeSupabase';
import {
  cadastrar, createCadastroDeps, hashIp, validarCadastro, MSG_EXISTENTE, MSG_LIMITE,
  type CadastroDeps, type CadastroInput,
} from '@/lib/assinatura/cadastro';

const PLANO = '11111111-1111-4111-8111-111111111111';
const AGORA = new Date('2026-12-01T15:00:00.000Z');

const bruto = (mudar: Record<string, unknown> = {}) => ({
  planoId: PLANO,
  clinica: { nome: 'Clínica Sorriso Teste', documento: '529.982.247-25', telefone: '(11) 98765-4321', endereco: 'Rua das Flores, 100' },
  voce: { nome: 'Dra. Ana Teste', email: '  Ana@Exemplo.com ', senha: 'senha-forte-1' },
  forma: 'pix_boleto',
  ...mudar,
});

describe('validarCadastro', () => {
  it('aceita e normaliza (documento e telefone só dígitos, e-mail minúsculo)', () => {
    const r = validarCadastro(bruto());
    expect(r).toEqual({
      ok: true,
      input: {
        planoId: PLANO,
        clinica: { nome: 'Clínica Sorriso Teste', documento: '52998224725', telefone: '11987654321', endereco: 'Rua das Flores, 100' },
        voce: { nome: 'Dra. Ana Teste', email: 'ana@exemplo.com', senha: 'senha-forte-1' },
        forma: 'pix_boleto',
      },
    });
  });

  const clinica = (c: Record<string, unknown>) => ({ clinica: { ...bruto().clinica, ...c } });
  const voce = (v: Record<string, unknown>) => ({ voce: { ...bruto().voce, ...v } });
  const casos: [string, Record<string, unknown> | unknown, string][] = [
    ['corpo não objeto', null, 'Dados inválidos.'],
    ['plano não uuid', { planoId: 'abc' }, 'Escolha um plano.'],
    ['nome da clínica curto', clinica({ nome: 'A' }), 'Informe o nome da clínica (2 a 120 caracteres).'],
    ['nome da clínica longo', clinica({ nome: 'a'.repeat(121) }), 'Informe o nome da clínica (2 a 120 caracteres).'],
    ['documento inválido', clinica({ documento: '529.982.247-24' }), 'CPF ou CNPJ inválido.'],
    ['telefone curto', clinica({ telefone: '1198765432'.slice(0, 9) }), 'Informe o telefone com DDD.'],
    ['telefone longo', clinica({ telefone: '119876543210' }), 'Informe o telefone com DDD.'],
    ['endereço curto', clinica({ endereco: 'Rua' }), 'Informe o endereço (5 a 300 caracteres).'],
    ['endereço longo', clinica({ endereco: 'r'.repeat(301) }), 'Informe o endereço (5 a 300 caracteres).'],
    ['seu nome curto', voce({ nome: 'A' }), 'Informe seu nome (2 a 120 caracteres).'],
    ['e-mail inválido', voce({ email: 'ana@exemplo' }), 'E-mail inválido.'],
    ['e-mail longo', voce({ email: `${'a'.repeat(250)}@exemplo.com` }), 'E-mail inválido.'],
    ['senha curta', voce({ senha: '1234567' }), 'A senha precisa ter de 8 a 72 caracteres.'],
    ['senha longa', voce({ senha: 'x'.repeat(73) }), 'A senha precisa ter de 8 a 72 caracteres.'],
    ['forma inválida', { forma: 'dinheiro' }, 'Escolha a forma de pagamento.'],
  ];
  it.each(casos)('%s', (_n, mudar, erro) => {
    const raw = mudar === null ? null : bruto(mudar as Record<string, unknown>);
    expect(validarCadastro(raw)).toEqual({ ok: false, error: erro });
  });

  it('aceita telefone fixo (10 dígitos) e CNPJ', () => {
    const r = validarCadastro(bruto(clinica({ telefone: '1133334444', documento: '11.222.333/0001-81' })));
    expect(r.ok && r.input.clinica).toMatchObject({ telefone: '1133334444', documento: '11222333000181' });
  });
});

function input(): CadastroInput {
  const r = validarCadastro(bruto());
  if (!r.ok) throw new Error(r.error);
  return r.input;
}

function deps(over: Partial<CadastroDeps> = {}) {
  const d = {
    tentativas: vi.fn(async () => ({ porIp: 0, porEmail: 0 })),
    registrarTentativa: vi.fn(async () => {}),
    planoPublico: vi.fn(async () => true),
    signUp: vi.fn(async () => ({ userId: 'u-1' }) as { userId: string } | 'existente'),
    criarClinica: vi.fn(async () => 'c-1'),
    apagarLogin: vi.fn(async () => {}),
    ...over,
  };
  return d;
}

describe('cadastrar', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

  it('sucesso → 201, registra a tentativa com o hash do IP e cria a clínica', async () => {
    const d = deps();
    const r = await cadastrar(d, input(), '203.0.113.7', AGORA);
    expect(r).toEqual({ status: 201, body: { ok: true } });
    expect(d.tentativas).toHaveBeenCalledWith(hashIp('203.0.113.7'), 'ana@exemplo.com', AGORA);
    expect(d.registrarTentativa).toHaveBeenCalledWith(hashIp('203.0.113.7'), 'ana@exemplo.com');
    expect(hashIp('203.0.113.7')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp('203.0.113.7')).not.toContain('203');
    expect(d.signUp).toHaveBeenCalledWith('ana@exemplo.com', 'senha-forte-1', 'Dra. Ana Teste');
    expect(d.criarClinica).toHaveBeenCalledWith('u-1', input());
    expect(d.apagarLogin).not.toHaveBeenCalled();
  });

  it('registra a tentativa antes de contar (a contagem já a inclui)', async () => {
    const ordem: string[] = [];
    const d = deps({
      registrarTentativa: vi.fn(async () => { ordem.push('registrar'); }),
      tentativas: vi.fn(async () => { ordem.push('contar'); return { porIp: 1, porEmail: 1 }; }),
    });
    await cadastrar(d, input(), 'ip', AGORA);
    expect(ordem).toEqual(['registrar', 'contar']);
  });

  it('6ª tentativa do mesmo IP na hora → 429 sem criar', async () => {
    const d = deps({ tentativas: vi.fn(async () => ({ porIp: 6, porEmail: 1 })) });
    expect(await cadastrar(d, input(), '203.0.113.7', AGORA)).toEqual({ status: 429, body: { error: MSG_LIMITE } });
    expect(MSG_LIMITE).toBe('Muitas tentativas. Tente de novo mais tarde.');
    expect(d.signUp).not.toHaveBeenCalled();
  });

  it('5ª do mesmo IP e 3ª do mesmo e-mail ainda passam', async () => {
    const d = deps({ tentativas: vi.fn(async () => ({ porIp: 5, porEmail: 3 })) });
    expect((await cadastrar(d, input(), '203.0.113.7', AGORA)).status).toBe(201);
  });

  it('4ª do mesmo e-mail no dia → 429', async () => {
    const d = deps({ tentativas: vi.fn(async () => ({ porIp: 1, porEmail: 4 })) });
    expect((await cadastrar(d, input(), '203.0.113.7', AGORA)).status).toBe(429);
    expect(d.signUp).not.toHaveBeenCalled();
  });

  it('plano indisponível → 422 sem criar login', async () => {
    const d = deps({ planoPublico: vi.fn(async () => false) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 422, body: { error: 'Plano indisponível.' } });
    expect(d.registrarTentativa).toHaveBeenCalled();
    expect(d.signUp).not.toHaveBeenCalled();
  });

  it('e-mail existente → 409 e criarClinica não chamada', async () => {
    const d = deps({ signUp: vi.fn(async () => 'existente' as const) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 409, body: { error: MSG_EXISTENTE } });
    expect(MSG_EXISTENTE).toBe('Este e-mail já tem cadastro. Entre ou use "Esqueci a senha".');
    expect(d.criarClinica).not.toHaveBeenCalled();
    expect(d.apagarLogin).not.toHaveBeenCalled();
  });

  it('senha fraca → 422; limite de e-mails do Auth → 429', async () => {
    const fraca = deps({ signUp: vi.fn(async () => 'senha_fraca' as const) });
    expect(await cadastrar(fraca, input(), 'ip', AGORA)).toEqual({ status: 422, body: { error: 'A senha é fraca. Use pelo menos 8 caracteres, misturando letras e números.' } });
    const limite = deps({ signUp: vi.fn(async () => 'limite_email' as const) });
    expect(await cadastrar(limite, input(), 'ip', AGORA)).toEqual({ status: 429, body: { error: 'Muitos cadastros agora. Tente de novo em alguns minutos.' } });
    expect(limite.criarClinica).not.toHaveBeenCalled();
  });

  it('erro no signUp → 500 sem clínica', async () => {
    const d = deps({ signUp: vi.fn(async () => { throw new Error('falha no auth'); }) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 500, body: { error: 'Erro interno. Tente novamente.' } });
    expect(d.criarClinica).not.toHaveBeenCalled();
  });

  it('erro em criarClinica → apagarLogin e 500', async () => {
    const d = deps({ criarClinica: vi.fn(async () => { throw new Error('criar_clinica_cadastro: timeout'); }) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 500, body: { error: 'Erro interno. Tente novamente.' } });
    expect(d.apagarLogin).toHaveBeenCalledWith('u-1');
  });

  it('erro em apagarLogin não muda a resposta', async () => {
    const d = deps({
      criarClinica: vi.fn(async () => { throw new Error('x'); }),
      apagarLogin: vi.fn(async () => { throw new Error('y'); }),
    });
    expect((await cadastrar(d, input(), 'ip', AGORA)).status).toBe(500);
  });

  it.each([
    ['PLANO_INVALIDO', 'Plano indisponível.'],
    ['DOCUMENTO_INVALIDO', 'CPF ou CNPJ inválido.'],
    ['FORMA_INVALIDA', 'Escolha a forma de pagamento.'],
  ])('%s do banco → 422 e apaga o login', async (codigo, erro) => {
    const d = deps({ criarClinica: vi.fn(async () => { throw new Error(`criar_clinica_cadastro: ${codigo}`); }) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 422, body: { error: erro } });
    expect(d.apagarLogin).toHaveBeenCalledWith('u-1');
  });

  it.each([
    'criar_clinica_cadastro: [P0001] JA_CADASTRADO',
    'criar_clinica_cadastro: [23505] duplicate key value violates unique constraint "clinic_users_user_id_key"',
  ])('%s → 409 e não apaga o login (é de outra clínica)', async (msg) => {
    const d = deps({ criarClinica: vi.fn(async () => { throw new Error(msg); }) });
    expect(await cadastrar(d, input(), 'ip', AGORA)).toEqual({ status: 409, body: { error: MSG_EXISTENTE } });
    expect(d.apagarLogin).not.toHaveBeenCalled();
  });
});

describe('createCadastroDeps', () => {
  function monta(opts: { identities?: unknown[]; erro?: { message: string; code?: string }; admins?: unknown; vinculos?: unknown; rpc?: unknown; confirmado?: string | null } = {}) {
    const f = fakeAdmin((q) => {
      if (q.table === 'platform_admins') return { data: opts.admins ?? null, error: null };
      if (q.table === 'clinic_users') return { data: opts.vinculos ?? [], error: null };
      if (q.table === 'signup_attempts' && q.calls.some((c) => c[0] === 'select')) {
        return { data: null, count: q.calls.some((c) => c[0] === 'eq' && c[1] === 'ip_hash') ? 4 : 2, error: null };
      }
      if (q.table === 'plans') return { data: { id: PLANO }, error: null };
      return { data: null, error: null };
    });
    const rpc = vi.fn(async () => opts.rpc ?? { data: 'c-1', error: null });
    const deleteUser = vi.fn(async () => ({ error: null }));
    const getUserById = vi.fn(async () => ({ data: { user: { id: 'u-1', email_confirmed_at: opts.confirmado ?? null } }, error: null }));
    Object.assign(f.admin, { rpc, auth: { admin: { deleteUser, getUserById } } });
    const signUp = vi.fn(async () => opts.erro
      ? { data: { user: null }, error: opts.erro }
      : { data: { user: { id: 'u-1', identities: opts.identities ?? [{ id: 'i' }] } }, error: null });
    const anon = { auth: { signUp } } as unknown as SupabaseClient;
    return { f, rpc, deleteUser, signUp, d: createCadastroDeps(f.admin, anon, 'https://app.exemplo.com/') };
  }

  it('signUp manda nome, marca cadastro e o redirect do e-mail', async () => {
    const m = monta();
    expect(await m.d.signUp('ana@exemplo.com', 'senha-forte-1', 'Dra. Ana Teste')).toEqual({ userId: 'u-1' });
    expect(m.signUp).toHaveBeenCalledWith({
      email: 'ana@exemplo.com',
      password: 'senha-forte-1',
      options: { data: { name: 'Dra. Ana Teste', cadastro: 'true' }, emailRedirectTo: 'https://app.exemplo.com/auth/confirmar' },
    });
  });

  it('identities vazio → existente', async () => {
    expect(await monta({ identities: [] }).d.signUp('a@exemplo.com', 's', 'n')).toBe('existente');
  });

  it('erro de usuário já registrado → existente; outro erro lança', async () => {
    expect(await monta({ erro: { message: 'User already registered', code: 'user_already_exists' } }).d.signUp('a@exemplo.com', 's', 'n')).toBe('existente');
    await expect(monta({ erro: { message: 'rede caiu' } }).d.signUp('a@exemplo.com', 's', 'n')).rejects.toThrow('rede caiu');
  });

  it('senha fraca e limite de e-mails do Auth viram respostas próprias', async () => {
    expect(await monta({ erro: { message: 'Password is too weak', code: 'weak_password' } }).d.signUp('a@exemplo.com', 's', 'n')).toBe('senha_fraca');
    expect(await monta({ erro: { message: 'email rate limit exceeded', code: 'over_email_send_rate_limit' } }).d.signUp('a@exemplo.com', 's', 'n')).toBe('limite_email');
  });

  it('login que é admin da plataforma ou já tem vínculo → existente', async () => {
    expect(await monta({ admins: { user_id: 'u-1' } }).d.signUp('a@exemplo.com', 's', 'n')).toBe('existente');
    expect(await monta({ vinculos: [{ user_id: 'u-1' }] }).d.signUp('a@exemplo.com', 's', 'n')).toBe('existente');
  });

  it('criarClinica chama a função do banco com o documento só em dígitos; erro lança com o código', async () => {
    const m = monta();
    expect(await m.d.criarClinica('u-1', input())).toBe('c-1');
    expect(m.rpc).toHaveBeenCalledWith('criar_clinica_cadastro', {
      p_user: 'u-1', p_nome: 'Dra. Ana Teste', p_email: 'ana@exemplo.com', p_clinica: 'Clínica Sorriso Teste',
      p_documento: '52998224725', p_telefone: '11987654321', p_endereco: 'Rua das Flores, 100', p_plano: PLANO, p_forma: 'pix_boleto',
    });
    const e = monta({ rpc: { data: null, error: { message: 'JA_CADASTRADO', code: 'P0001' } } });
    await expect(e.d.criarClinica('u-1', input())).rejects.toThrow('JA_CADASTRADO');
    const dup = monta({ rpc: { data: null, error: { message: 'duplicate key value', code: '23505' } } });
    await expect(dup.d.criarClinica('u-1', input())).rejects.toThrow('[23505]');
  });

  it('tentativas conta por IP na última hora e por e-mail no último dia', async () => {
    const m = monta();
    expect(await m.d.tentativas('h', 'a@exemplo.com', AGORA)).toEqual({ porIp: 4, porEmail: 2 });
    const [ip, email] = m.f.queries.filter((q) => q.table === 'signup_attempts');
    expect(ip.calls).toContainEqual(['gte', 'created_at', '2026-12-01T14:00:00.000Z']);
    expect(email.calls).toContainEqual(['gte', 'created_at', '2026-11-30T15:00:00.000Z']);
    expect(email.calls).toContainEqual(['eq', 'email', 'a@exemplo.com']);
  });

  it('planoPublico exige público e ativo; apagarLogin apaga login novo sem vínculo', async () => {
    const m = monta();
    expect(await m.d.planoPublico(PLANO)).toBe(true);
    const q = m.f.queries.find((x) => x.table === 'plans')!;
    expect(q.calls).toContainEqual(['eq', 'public', true]);
    expect(q.calls).toContainEqual(['eq', 'active', true]);
    await m.d.apagarLogin('u-1');
    expect(m.deleteUser).toHaveBeenCalledWith('u-1');
  });

  it.each([
    ['com vínculo de clínica', { vinculos: [{ user_id: 'u-1' }] }],
    ['admin da plataforma', { admins: { user_id: 'u-1' } }],
    ['com e-mail confirmado', { confirmado: '2026-11-01T10:00:00Z' }],
  ])('apagarLogin não apaga login %s', async (_n, opts) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const m = monta(opts);
    await m.d.apagarLogin('u-1');
    expect(m.deleteUser).not.toHaveBeenCalled();
  });

  it('erro desconhecido na clínica com o login já vinculado (cadastro simultâneo) → não apaga', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const m = monta({ vinculos: [{ user_id: 'u-1' }], rpc: { data: null, error: { message: 'timeout', code: '57014' } } });
    const d: CadastroDeps = {
      ...m.d,
      signUp: vi.fn(async () => ({ userId: 'u-1' })),
      tentativas: vi.fn(async () => ({ porIp: 1, porEmail: 1 })),
      registrarTentativa: vi.fn(async () => {}),
      planoPublico: vi.fn(async () => true),
    };
    expect((await cadastrar(d, input(), 'ip', AGORA)).status).toBe(500);
    expect(m.deleteUser).not.toHaveBeenCalled();
  });
});
