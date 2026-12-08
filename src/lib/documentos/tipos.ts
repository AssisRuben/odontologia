import type { Modulo, Permissoes } from '@/lib/acesso/modulos'
import { pode } from '@/lib/acesso/permissoes'

export const TIPOS_DOCUMENTO = [
  'atestado_afastamento',
  'atestado_periodo',
  'declaracao_comparecimento',
  'declaracao_acompanhante',
  'receituario',
] as const

export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number]

export const ROTULO_TIPO: Record<TipoDocumento, string> = {
  atestado_afastamento: 'Atestado de afastamento',
  atestado_periodo: 'Atestado de período',
  declaracao_comparecimento: 'Declaração de comparecimento',
  declaracao_acompanhante: 'Declaração de acompanhante',
  receituario: 'Receituário',
}

export const TITULO_TIPO: Record<TipoDocumento, string> = {
  atestado_afastamento: 'Atestado',
  atestado_periodo: 'Atestado',
  declaracao_comparecimento: 'Declaração de comparecimento',
  declaracao_acompanhante: 'Declaração de acompanhante',
  receituario: 'Receituário',
}

export const MODULO_TIPO: Record<TipoDocumento, Extract<Modulo, 'prontuario' | 'pacientes'>> = {
  atestado_afastamento: 'prontuario',
  atestado_periodo: 'prontuario',
  declaracao_comparecimento: 'pacientes',
  declaracao_acompanhante: 'pacientes',
  receituario: 'prontuario',
}

export function tiposPermitidos(p: Permissoes, nivel: 'read' | 'write'): TipoDocumento[] {
  return TIPOS_DOCUMENTO.filter((t) => pode(p, MODULO_TIPO[t], nivel))
}

/** Id do profissional em cujo nome o usuário é obrigado a emitir, ou null se pode escolher. */
export function dentistaTravado(o: {
  isOwner: boolean
  professionalId: string | null
  suporte: boolean
}): string | null {
  if (o.isOwner || o.suporte) return null
  return o.professionalId ?? null
}

export interface Cabecalho {
  clinica: { nome: string; endereco: string | null; telefone: string | null }
  dentista: { nome: string; cro: string | null } // cro já formatado
  local: string // "São Paulo, 4 de dezembro de 2026" ou só a data
  ciente?: string | null // rótulo da linha de Ciente; ausente nos documentos antigos
}
