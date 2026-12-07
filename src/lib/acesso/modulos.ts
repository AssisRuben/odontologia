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

/** Módulos que só existem no plano (não são cargo nem tela de permissões). */
export const MODULOS_SO_DE_PLANO = ['portal_paciente'] as const;
export type ModuloDePlano = Modulo | (typeof MODULOS_SO_DE_PLANO)[number];
export const MODULOS_OPCIONAIS_DE_PLANO: readonly ModuloDePlano[] = [...MODULOS_OPCIONAIS, ...MODULOS_SO_DE_PLANO];
export const ROTULO_MODULO_DE_PLANO: Record<ModuloDePlano, string> = {
  ...ROTULO_MODULO,
  portal_paciente: 'Portal do paciente',
};
