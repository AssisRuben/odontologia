import { MODULOS, MODULOS_ESSENCIAIS, type Modulo } from '@/lib/acesso/modulos';

export type Situacao = 'em_teste' | 'ativa' | 'atrasada' | 'suspensa' | 'cancelada';

export const SITUACOES: readonly Situacao[] = ['em_teste', 'ativa', 'atrasada', 'suspensa', 'cancelada'];

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  em_teste: 'Em teste',
  ativa: 'Ativa',
  atrasada: 'Atrasada',
  suspensa: 'Suspensa',
  cancelada: 'Cancelada',
};

const formatoSaoPaulo = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Data de hoje em São Paulo, 'YYYY-MM-DD'. */
export function hojeSaoPaulo(agora: Date): string {
  return formatoSaoPaulo.format(agora);
}

/** Bloqueada = somente leitura: suspensa, cancelada, ou teste vencido (data < hoje em São Paulo). */
export function clinicaBloqueada(c: { status: Situacao; trialEndsAt: string | null }, agora: Date): boolean {
  if (c.status === 'suspensa' || c.status === 'cancelada') return true;
  if (c.status === 'em_teste' && c.trialEndsAt) return c.trialEndsAt < hojeSaoPaulo(agora);
  return false;
}

/** Dias restantes de teste, contando hoje como 0; nulo sem data. */
export function diasDeTeste(trialEndsAt: string | null, agora: Date): number | null {
  if (!trialEndsAt) return null;
  const dia = (s: string) => Date.parse(`${s}T00:00:00Z`);
  return Math.round((dia(trialEndsAt) - dia(hojeSaoPaulo(agora))) / 86_400_000);
}

/** Módulos liberados pelo plano: nulo = todos; essenciais sempre; chaves desconhecidas ignoradas. */
export function modulosDoPlano(modulos: string[] | null): Modulo[] {
  if (modulos === null) return [...MODULOS];
  return MODULOS.filter((m) => MODULOS_ESSENCIAIS.includes(m) || modulos.includes(m));
}

/** Módulos do plano a partir do embed `plans(modules)` de clinics (objeto, lista ou nulo sem plano). */
export function modulosDoPlanoEmbutido(plano: unknown): Modulo[] {
  const p = Array.isArray(plano) ? plano[0] : plano;
  const modulos = (p as { modules?: unknown } | null | undefined)?.modules;
  return modulosDoPlano(p ? (Array.isArray(modulos) ? (modulos as string[]) : []) : null);
}
