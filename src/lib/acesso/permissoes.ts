import { MODULOS, type Modulo, type Nivel, type Permissoes } from './modulos';

const NIVEIS: readonly Nivel[] = ['none', 'read', 'write'];
const PESO: Record<Nivel, number> = { none: 0, read: 1, write: 2 };

export function pode(p: Permissoes, modulos: Modulo | Modulo[], nivel: 'read' | 'write'): boolean {
  const lista = Array.isArray(modulos) ? modulos : [modulos];
  return lista.some((m) => PESO[p[m] ?? 'none'] >= PESO[nivel]);
}

export function validarPermissoes(
  raw: unknown,
): { ok: true; permissoes: Permissoes } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Permissões inválidas.' };
  }
  const entrada = raw as Record<string, unknown>;
  for (const chave of Object.keys(entrada)) {
    if (!(MODULOS as readonly string[]).includes(chave)) {
      return { ok: false, error: `Módulo desconhecido: ${chave}.` };
    }
  }
  const permissoes = {} as Permissoes;
  for (const m of MODULOS) {
    const v = entrada[m];
    if (v === undefined) {
      permissoes[m] = 'none';
    } else if (typeof v === 'string' && (NIVEIS as readonly string[]).includes(v)) {
      permissoes[m] = v as Nivel;
    } else {
      return { ok: false, error: `Nível inválido para ${m}.` };
    }
  }
  return { ok: true, permissoes };
}

type Acesso = { modulos: Modulo[] } | { dono: true } | { livre: true };

const INDICE_CONFIG: Modulo[] = ['configuracoes', 'agente_ia', 'mensagens', 'convenios', 'protese', 'agenda'];

const REGRAS: [string, Acesso][] = [
  ['/configuracoes/usuarios', { dono: true }],
  ['/configuracoes/cargos', { dono: true }],
  ['/configuracoes/plano', { dono: true }],
  ['/configuracoes/agente', { modulos: ['agente_ia'] }],
  ['/configuracoes/mensagens', { modulos: ['mensagens'] }],
  ['/configuracoes/convenios', { modulos: ['convenios'] }],
  ['/configuracoes/laboratorios', { modulos: ['protese'] }],
  ['/configuracoes/etiquetas', { modulos: ['agenda', 'configuracoes'] }],
  ['/agenda', { modulos: ['agenda'] }],
  ['/pacientes', { modulos: ['pacientes'] }],
  ['/orcamentos', { modulos: ['orcamentos'] }],
  ['/financeiro', { modulos: ['financeiro'] }],
  ['/convenios', { modulos: ['convenios'] }],
  ['/mensagens', { modulos: ['mensagens'] }],
  ['/protese', { modulos: ['protese'] }],
  ['/estoque', { modulos: ['estoque'] }],
  ['/relatorios', { modulos: ['relatorios'] }],
];

export function acessoDaRota(pathname: string): Acesso {
  if (pathname === '/configuracoes') return { modulos: INDICE_CONFIG };
  let melhor: [string, Acesso] | null = null;
  for (const regra of REGRAS) {
    const [prefixo] = regra;
    if (pathname === prefixo || pathname.startsWith(prefixo + '/')) {
      if (!melhor || prefixo.length > melhor[0].length) melhor = regra;
    }
  }
  if (melhor) return melhor[1];
  if (pathname.startsWith('/configuracoes/')) return { modulos: ['configuracoes'] };
  return { livre: true };
}

export const ABAS_PACIENTE: Record<string, Modulo> = {
  'visao-geral': 'pacientes',
  consultas: 'agenda',
  anamneses: 'prontuario',
  orcamentos: 'orcamentos',
  tratamentos: 'prontuario',
  proteses: 'protese',
  pagamentos: 'financeiro',
  evolucoes: 'prontuario',
  documentos: 'pacientes',
};
