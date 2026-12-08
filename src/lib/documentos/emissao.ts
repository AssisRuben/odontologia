import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { profissionalPadrao } from '@/lib/pacientes/novaEvolucao'
import { consultaDoDia } from './formatar'
import { ehAntimicrobiano, type ItemReceita } from './receitas'

/** Data de hoje (yyyy-MM-dd) em America/Sao_Paulo. */
export function hojeSp(agora: Date = new Date()): string {
  return format(new TZDate(agora.getTime(), 'America/Sao_Paulo'), 'yyyy-MM-dd')
}

/**
 * Dentista que vem selecionado no modal: o travado (quando o usuário só emite em nome dele),
 * senão o ligado ao usuário, senão o da consulta do dia, senão o primeiro da lista.
 */
export function dentistaInicial(o: {
  travado: string | null
  professionals: { id: string; user_id?: string | null }[]
  userId: string | null
  consultas: { start_time: string; status: string; professional_id: string }[]
  data: string
}): string {
  if (o.travado) return o.travado
  const doDia = consultaDoDia(o.consultas, o.data)
  return profissionalPadrao(o.professionals, o.userId, doDia ? [doDia.professional_id] : [])
}

/** Receita com antimicrobiano pede 2 vias (a farmácia retém uma). */
export function pedeDuasVias(itens: ItemReceita[]): boolean {
  return itens.some((i) => ehAntimicrobiano(i.medicamento))
}

export function itemVazio(): ItemReceita {
  return { uso: 'interno', medicamento: '', quantidade: '', posologia: '' }
}
