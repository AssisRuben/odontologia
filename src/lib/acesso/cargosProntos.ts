import { MODULOS, type Permissoes } from './modulos';

export const PERMISSOES_DONO: Permissoes = Object.fromEntries(
  MODULOS.map((m) => [m, 'write']),
) as Permissoes;

export const CARGOS_PRONTOS: { nome: 'Dentista' | 'Recepcionista'; permissoes: Permissoes }[] = [
  {
    nome: 'Dentista',
    permissoes: {
      agenda: 'write',
      pacientes: 'write',
      prontuario: 'write',
      orcamentos: 'write',
      financeiro: 'none',
      convenios: 'read',
      mensagens: 'read',
      agente_ia: 'none',
      protese: 'write',
      estoque: 'write',
      relatorios: 'none',
      configuracoes: 'none',
    },
  },
  {
    nome: 'Recepcionista',
    permissoes: {
      agenda: 'write',
      pacientes: 'write',
      prontuario: 'none',
      orcamentos: 'write',
      financeiro: 'write',
      convenios: 'write',
      mensagens: 'write',
      agente_ia: 'write',
      protese: 'write',
      estoque: 'write',
      relatorios: 'none',
      configuracoes: 'none',
    },
  },
];
