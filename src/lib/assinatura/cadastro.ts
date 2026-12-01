import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ativarCobranca } from '@/lib/assinatura/cobranca';
import { validarCpfCnpj } from '@/lib/assinatura/documento';
import { FORMAS, type FormaPagamento } from '@/lib/assinatura/regras';
import { createCobrancaDeps } from '@/lib/assinatura/repo';
import { isUuid } from '@/lib/ia/uuid';
import { registrarEvento } from '@/lib/plataforma/eventos';

export type CadastroInput = {
  planoId: string;
  clinica: { nome: string; documento: string; telefone: string; endereco: string };
  voce: { nome: string; email: string; senha: string };
  forma: FormaPagamento;
};

export const MSG_LIMITE = 'Muitas tentativas. Tente de novo mais tarde.';
export const MSG_EXISTENTE = 'Este e-mail já tem cadastro. Entre ou use "Esqueci a senha".';
const MSG_PLANO = 'Plano indisponível.';
const MSG_DOCUMENTO = 'CPF ou CNPJ inválido.';
const MSG_FORMA = 'Escolha a forma de pagamento.';
const MSG_INTERNO = 'Erro interno. Tente novamente.';
const MSG_SENHA_FRACA = 'A senha é fraca. Use pelo menos 8 caracteres, misturando letras e números.';
const MSG_LIMITE_EMAIL = 'Muitos cadastros agora. Tente de novo em alguns minutos.';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const entre = (s: string, min: number, max: number) => s.length >= min && s.length <= max;
const objeto = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Valida e normaliza o corpo do cadastro: documento e telefone só dígitos, e-mail minúsculo. */
export function validarCadastro(raw: unknown): { ok: true; input: CadastroInput } | { ok: false; error: string } {
  const falha = (error: string) => ({ ok: false as const, error });
  const b = objeto(raw);
  if (!b) return falha('Dados inválidos.');
  const c = objeto(b.clinica) ?? {};
  const v = objeto(b.voce) ?? {};

  if (!isUuid(b.planoId)) return falha('Escolha um plano.');
  const nomeClinica = texto(c.nome);
  if (!entre(nomeClinica, 2, 120)) return falha('Informe o nome da clínica (2 a 120 caracteres).');
  const documento = validarCpfCnpj(texto(c.documento));
  if (!documento) return falha(MSG_DOCUMENTO);
  const telefone = texto(c.telefone).replace(/\D/g, '');
  if (telefone.length !== 10 && telefone.length !== 11) return falha('Informe o telefone com DDD.');
  const endereco = texto(c.endereco);
  if (!entre(endereco, 5, 300)) return falha('Informe o endereço (5 a 300 caracteres).');
  const nome = texto(v.nome);
  if (!entre(nome, 2, 120)) return falha('Informe seu nome (2 a 120 caracteres).');
  const email = texto(v.email).toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return falha('E-mail inválido.');
  const senha = typeof v.senha === 'string' ? v.senha : '';
  if (!entre(senha, 8, 72)) return falha('A senha precisa ter de 8 a 72 caracteres.');
  if (!FORMAS.includes(b.forma as FormaPagamento)) return falha(MSG_FORMA);

  return {
    ok: true,
    input: {
      planoId: b.planoId,
      clinica: { nome: nomeClinica, documento, telefone, endereco },
      voce: { nome, email, senha },
      forma: b.forma as FormaPagamento,
    },
  };
}

/** O IP só é guardado como hash SHA-256 (hex). */
export function hashIp(ip: string): string {
  return createHash('sha256').update(ip).digest('hex');
}

export interface CadastroDeps {
  tentativas(ipHash: string, email: string, agora: Date): Promise<{ porIp: number; porEmail: number }>;
  registrarTentativa(ipHash: string, email: string): Promise<void>;
  planoPublico(id: string): Promise<boolean>;
  /** 'senha_fraca' = política de senha do Auth; 'limite_email' = limite de envio de e-mails do Auth. */
  signUp(email: string, senha: string, nome: string): Promise<{ userId: string } | 'existente' | 'senha_fraca' | 'limite_email'>;
  /** Lança com o código e a mensagem do banco (PLANO_INVALIDO, DOCUMENTO_INVALIDO, FORMA_INVALIDA, JA_CADASTRADO, 23505…). */
  criarClinica(userId: string, input: CadastroInput): Promise<string>;
  /** Não apaga (só registra no log) login com vínculo, admin da plataforma ou e-mail já confirmado. */
  apagarLogin(userId: string): Promise<void>;
}

type Resposta = { status: 201 | 409 | 422 | 429 | 500; body: { ok: true } | { error: string } };

const MAX_POR_IP_HORA = 5;
const MAX_POR_EMAIL_DIA = 3;

/** Login já vinculado a uma clínica (inclusive dois cadastros simultâneos com o mesmo e-mail): o login não é apagado. */
const JA_VINCULADO = /JA_CADASTRADO|23505|duplicate key/;

/** Erros do banco que recusam o cadastro (o login criado é apagado). */
const RECUSAS: [string, string][] = [
  ['PLANO_INVALIDO', MSG_PLANO],
  ['DOCUMENTO_INVALIDO', MSG_DOCUMENTO],
  ['FORMA_INVALIDA', MSG_FORMA],
];

/**
 * Cadastro público: registra a tentativa e aplica os limites (5 por IP na hora, 3 por e-mail no dia), confere o
 * plano, cria o login (e-mail de confirmação) e a clínica. Se a clínica falha, o login criado é apagado — exceto
 * JA_CADASTRADO / chave duplicada (o login é de uma clínica que já existe).
 */
export async function cadastrar(deps: CadastroDeps, input: CadastroInput, ip: string, agora: Date): Promise<Resposta> {
  const email = input.voce.email;
  const ipHash = hashIp(ip);
  // registra antes de contar (a contagem já inclui esta): pedidos simultâneos não passam todos pelo limite
  await deps.registrarTentativa(ipHash, email);
  const t = await deps.tentativas(ipHash, email, agora);
  if (t.porIp > MAX_POR_IP_HORA || t.porEmail > MAX_POR_EMAIL_DIA) return { status: 429, body: { error: MSG_LIMITE } };

  if (!(await deps.planoPublico(input.planoId))) return { status: 422, body: { error: MSG_PLANO } };

  let login: Awaited<ReturnType<CadastroDeps['signUp']>>;
  try {
    login = await deps.signUp(email, input.voce.senha, input.voce.nome);
  } catch (e) {
    console.error('[cadastro] falha ao criar o login:', (e as Error).message);
    return { status: 500, body: { error: MSG_INTERNO } };
  }
  if (login === 'existente') return { status: 409, body: { error: MSG_EXISTENTE } };
  if (login === 'senha_fraca') return { status: 422, body: { error: MSG_SENHA_FRACA } };
  if (login === 'limite_email') return { status: 429, body: { error: MSG_LIMITE_EMAIL } };

  try {
    await deps.criarClinica(login.userId, input);
    return { status: 201, body: { ok: true } };
  } catch (e) {
    const msg = (e as Error).message ?? '';
    if (JA_VINCULADO.test(msg)) return { status: 409, body: { error: MSG_EXISTENTE } };
    try {
      await deps.apagarLogin(login.userId);
    } catch (x) {
      console.error('[cadastro] falha ao apagar o login:', (x as Error).message);
    }
    const recusa = RECUSAS.find(([codigo]) => msg.includes(codigo));
    if (recusa) return { status: 422, body: { error: recusa[1] } };
    console.error('[cadastro] falha ao criar a clínica:', msg);
    return { status: 500, body: { error: MSG_INTERNO } };
  }
}

function falha(contexto: string, error: { message: string } | null): void {
  if (error) throw new Error(`${contexto}: ${error.message}`);
}

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

/**
 * Banco (service role) e Auth do cadastro. `anon`: cliente anônimo sem sessão — o signUp por ele manda o e-mail de
 * confirmação com link para `<appUrl>/auth/confirmar`.
 */
export function createCadastroDeps(admin: SupabaseClient, anon: SupabaseClient, appUrl: string): CadastroDeps {
  const base = appUrl.replace(/\/+$/, '');
  const contar = async (coluna: 'ip_hash' | 'email', valor: string, desde: Date) => {
    const { count, error } = await admin.from('signup_attempts').select('id', { count: 'exact', head: true })
      .eq(coluna, valor).gte('created_at', desde.toISOString());
    falha('tentativas', error);
    return count ?? 0;
  };

  return {
    async tentativas(ipHash, email, agora) {
      const [porIp, porEmail] = await Promise.all([
        contar('ip_hash', ipHash, new Date(agora.getTime() - HORA_MS)),
        contar('email', email, new Date(agora.getTime() - DIA_MS)),
      ]);
      return { porIp, porEmail };
    },

    async registrarTentativa(ipHash, email) {
      const { error } = await admin.from('signup_attempts').insert({ ip_hash: ipHash, email });
      falha('registrarTentativa', error);
    },

    async planoPublico(id) {
      const { data, error } = await admin.from('plans').select('id').eq('id', id).eq('public', true).eq('active', true).maybeSingle();
      falha('planoPublico', error);
      return !!data;
    },

    async signUp(email, senha, nome) {
      const { data, error } = await anon.auth.signUp({
        email,
        password: senha,
        options: { data: { name: nome, cadastro: 'true' }, emailRedirectTo: `${base}/auth/confirmar` },
      });
      if (error) {
        const code = (error as { code?: string }).code;
        if (code === 'user_already_exists' || /already (registered|exists)/i.test(error.message)) return 'existente';
        if (code === 'weak_password') return 'senha_fraca';
        if (code === 'over_email_send_rate_limit') return 'limite_email';
        throw new Error(`signUp: ${error.message}`);
      }
      const user = data.user;
      // e-mail já confirmado: o Auth devolve um usuário sem identidades (e não manda e-mail)
      if (!user || (user.identities ?? []).length === 0) return 'existente';
      // login sem confirmar que já é admin da plataforma ou já tem clínica
      const [adm, vinculos] = await Promise.all([
        admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle(),
        admin.from('clinic_users').select('user_id').eq('user_id', user.id).limit(1),
      ]);
      falha('signUp/platform_admins', adm.error);
      falha('signUp/clinic_users', vinculos.error);
      if (adm.data || ((vinculos.data ?? []) as unknown[]).length > 0) return 'existente';
      return { userId: user.id };
    },

    async criarClinica(userId, input) {
      const { data, error } = await admin.rpc('criar_clinica_cadastro', {
        p_user: userId,
        p_nome: input.voce.nome,
        p_email: input.voce.email,
        p_clinica: input.clinica.nome,
        p_documento: input.clinica.documento,
        p_telefone: input.clinica.telefone,
        p_endereco: input.clinica.endereco,
        p_plano: input.planoId,
        p_forma: input.forma,
      });
      if (error) throw new Error(`criar_clinica_cadastro: [${error.code ?? ''}] ${error.message}`);
      return data as string;
    },

    async apagarLogin(userId) {
      const [adm, vinculos, auth] = await Promise.all([
        admin.from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle(),
        admin.from('clinic_users').select('user_id').eq('user_id', userId).limit(1),
        admin.auth.admin.getUserById(userId),
      ]);
      falha('apagarLogin/platform_admins', adm.error);
      falha('apagarLogin/clinic_users', vinculos.error);
      falha('apagarLogin/usuario', auth.error);
      if (adm.data || ((vinculos.data ?? []) as unknown[]).length > 0 || auth.data.user?.email_confirmed_at) {
        console.error('[cadastro] login não apagado: já está em uso');
        return;
      }
      const { error } = await admin.auth.admin.deleteUser(userId);
      falha('apagarLogin', error);
    },
  };
}

/**
 * Depois do link do e-mail: tira o `signup_pending` da clínica do usuário (só a que estava pendente — o update é a
 * trava contra dois cliques), registra `email_confirmado` e liga a cobrança. Nunca lança: falha só vai para o log
 * (o cron refaz a ativação). Usuário sem clínica pendente (ex.: convidado) não muda nada.
 */
export async function confirmarCadastro(admin: SupabaseClient, userId: string, nome: string | null, agora: Date): Promise<void> {
  try {
    const { data: vinculos, error: e1 } = await admin.from('clinic_users').select('clinic_id').eq('user_id', userId);
    falha('vinculos', e1);
    const ids = ((vinculos ?? []) as { clinic_id: string }[]).map((v) => v.clinic_id);
    if (ids.length === 0) return;
    const { data: pendentes, error: e2 } = await admin.from('clinics').update({ signup_pending: false })
      .in('id', ids).eq('signup_pending', true).select('id');
    falha('signup_pending', e2);
    for (const { id } of (pendentes ?? []) as { id: string }[]) {
      await registrarEvento(admin, { clinicId: id, tipo: 'email_confirmado', quemUserId: userId, quemNome: nome });
      try {
        const r = await ativarCobranca(createCobrancaDeps(admin), id, {}, { adminUserId: null, nome: null }, agora);
        if (!r.ok) console.error('[cadastro] cobrança não ativada:', r.status, r.error);
      } catch (e) {
        console.error('[cadastro] falha ao ativar a cobrança:', (e as Error).message);
      }
    }
  } catch (e) {
    console.error('[cadastro] falha ao confirmar o cadastro:', (e as Error).message);
  }
}
