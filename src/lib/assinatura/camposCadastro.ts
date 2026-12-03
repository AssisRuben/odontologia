import { validarCpfCnpj } from '@/lib/assinatura/documento';
import { FORMAS, type FormaPagamento } from '@/lib/assinatura/regras';
import { isUuid } from '@/lib/ia/uuid';

// Regras por campo do cadastro, sem nada do Node: o servidor (validarCadastro) e a tela (passoValido) usam as mesmas.

export const MSG_DOCUMENTO = 'CPF ou CNPJ inválido.';
export const MSG_FORMA = 'Escolha a forma de pagamento.';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Valor já normalizado (`valor`) ou a mensagem do erro. */
export type Campo<T = string> = { ok: true; valor: T } | { ok: false; error: string };

const ok = <T>(valor: T): Campo<T> => ({ ok: true, valor });
const erro = (error: string): Campo<never> => ({ ok: false, error });
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const entre = (s: string, min: number, max: number) => s.length >= min && s.length <= max;

export function campoPlano(v: unknown): Campo {
  return isUuid(v) ? ok(v) : erro('Escolha um plano.');
}

export function campoNomeClinica(v: unknown): Campo {
  const s = texto(v);
  return entre(s, 2, 120) ? ok(s) : erro('Informe o nome da clínica (2 a 120 caracteres).');
}

/** Normaliza para só dígitos. */
export function campoDocumento(v: unknown): Campo {
  const d = validarCpfCnpj(texto(v));
  return d ? ok(d) : erro(MSG_DOCUMENTO);
}

/** Normaliza para só dígitos (DDD + 8 ou 9 dígitos). */
export function campoTelefone(v: unknown): Campo {
  const d = texto(v).replace(/\D/g, '');
  return d.length === 10 || d.length === 11 ? ok(d) : erro('Informe o telefone com DDD.');
}

export function campoEndereco(v: unknown): Campo {
  const s = texto(v);
  return entre(s, 5, 300) ? ok(s) : erro('Informe o endereço (5 a 300 caracteres).');
}

export function campoNome(v: unknown): Campo {
  const s = texto(v);
  return entre(s, 2, 120) ? ok(s) : erro('Informe seu nome (2 a 120 caracteres).');
}

/** Normaliza para minúsculas. */
export function campoEmail(v: unknown): Campo {
  const s = texto(v).toLowerCase();
  return s.length > 254 || !EMAIL_RE.test(s) ? erro('E-mail inválido.') : ok(s);
}

export function campoSenha(v: unknown): Campo {
  const s = typeof v === 'string' ? v : '';
  return entre(s, 8, 72) ? ok(s) : erro('A senha precisa ter de 8 a 72 caracteres.');
}

export function campoForma(v: unknown): Campo<FormaPagamento> {
  return FORMAS.includes(v as FormaPagamento) ? ok(v as FormaPagamento) : erro(MSG_FORMA);
}

/** O que a tela guarda enquanto o usuário preenche (forma vazia até escolher). */
export type DadosCadastro = {
  planoId: string;
  clinica: { nome: string; documento: string; telefone: string; endereco: string };
  voce: { nome: string; email: string; senha: string };
  forma: string;
};

export type Passo = 1 | 2 | 3 | 4;

/** Mensagem do primeiro erro do passo (mesmas regras e ordem de validarCadastro); null se o passo está certo. */
export function passoValido(passo: Passo, d: DadosCadastro): string | null {
  const checks: Campo<unknown>[] =
    passo === 1 ? [campoPlano(d.planoId)]
    : passo === 2 ? [campoNomeClinica(d.clinica.nome), campoDocumento(d.clinica.documento), campoTelefone(d.clinica.telefone), campoEndereco(d.clinica.endereco)]
    : passo === 3 ? [campoNome(d.voce.nome), campoEmail(d.voce.email), campoSenha(d.voce.senha)]
    : [campoForma(d.forma)];
  const falha = checks.find((c) => !c.ok);
  return falha && !falha.ok ? falha.error : null;
}
