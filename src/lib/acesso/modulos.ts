export const MODULOS = [
  'agenda',
  'pacientes',
  'prontuario',
  'orcamentos',
  'financeiro',
  'convenios',
  'mensagens',
  'agente_ia',
  'protese',
  'estoque',
  'relatorios',
  'configuracoes',
] as const;

export type Modulo = (typeof MODULOS)[number];
export type Nivel = 'none' | 'read' | 'write';
export type Permissoes = Record<Modulo, Nivel>;

export const ROTULO_MODULO: Record<Modulo, string> = {
  agenda: 'Agenda',
  pacientes: 'Pacientes',
  prontuario: 'Prontuário',
  orcamentos: 'Orçamentos',
  financeiro: 'Financeiro',
  convenios: 'Convênios',
  mensagens: 'Mensagens',
  agente_ia: 'Agente de IA',
  protese: 'Prótese',
  estoque: 'Estoque',
  relatorios: 'Relatórios',
  configuracoes: 'Configurações',
};

export const MODULOS_ESSENCIAIS: readonly Modulo[] = MODULOS.filter((m) =>
  ['agenda', 'pacientes', 'prontuario', 'orcamentos', 'financeiro', 'relatorios', 'configuracoes'].includes(m),
);
export const MODULOS_OPCIONAIS: readonly Modulo[] = MODULOS.filter((m) => !MODULOS_ESSENCIAIS.includes(m));
