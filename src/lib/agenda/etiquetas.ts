import type { Appointment } from '@/types'

/** Chaves da paleta fixa (o banco guarda a chave; o hex fica só aqui). */
export type CorEtiqueta = 'vermelho' | 'laranja' | 'ouro' | 'verde' | 'azul' | 'roxo' | 'rosa' | 'grafite'

export interface Etiqueta {
  id: string
  clinic_id: string
  name: string
  color: CorEtiqueta
}

/**
 * Escolhidas para se distinguirem entre si (CIEDE2000 >= 21 entre qualquer par) e sobre os 7 fundos
 * de situação: todas têm pelo menos 3:1 contra o contorno branco da marquinha. Tons saturados de
 * propósito (monitores fracos misturam cores claras).
 */
export const PALETA_ETIQUETAS: Record<CorEtiqueta, { hex: string; nome: string }> = {
  vermelho: { hex: '#C4161C', nome: 'Vermelho' },
  laranja: { hex: '#E66A00', nome: 'Laranja' },
  ouro: { hex: '#946C00', nome: 'Amarelo-ouro' },
  verde: { hex: '#15803D', nome: 'Verde' },
  azul: { hex: '#0B63CE', nome: 'Azul' },
  roxo: { hex: '#8B2FD9', nome: 'Roxo' },
  rosa: { hex: '#D61F7A', nome: 'Rosa' },
  grafite: { hex: '#2B2F33', nome: 'Grafite' },
}

export const CORES_ETIQUETA: CorEtiqueta[] = ['vermelho', 'laranja', 'ouro', 'verde', 'azul', 'roxo', 'rosa', 'grafite']

/** Etiquetas criadas para toda clínica nova, nesta ordem. */
export const ETIQUETAS_PADRAO: { name: string; color: CorEtiqueta }[] = [
  { name: 'Cirurgia', color: 'vermelho' },
  { name: 'Urgência', color: 'rosa' },
  { name: 'Encaixe', color: 'laranja' },
  { name: 'Primeira consulta', color: 'azul' },
  { name: 'Retorno', color: 'verde' },
  { name: 'Ligar', color: 'roxo' },
  { name: 'Prótese', color: 'ouro' },
]

export const MAX_ETIQUETAS = 10
export const MAX_NOME_ETIQUETA = 30

const porNome = (a: Etiqueta, b: Etiqueta) => a.name.localeCompare(b.name, 'pt-BR')

/** Etiquetas da consulta em ordem alfabética; ids desconhecidos são ignorados. */
export function etiquetasDaConsulta(apt: Pick<Appointment, 'tag_ids'>, porId: Map<string, Etiqueta>): Etiqueta[] {
  return (apt.tag_ids ?? [])
    .map((id) => porId.get(id))
    .filter((e): e is Etiqueta => !!e)
    .sort(porNome)
}

/** Até 3 marquinhas no bloco da agenda; o resto vira "+N". */
export function marcasDoBloco(lista: Etiqueta[]): { visiveis: Etiqueta[]; resto: number } {
  return { visiveis: lista.slice(0, 3), resto: Math.max(0, lista.length - 3) }
}

/** Texto das etiquetas para leitores de tela e para a dica do bloco ("Etiquetas: A, B"). */
export function rotuloEtiquetas(lista: Pick<Etiqueta, 'name'>[]): string {
  return lista.length ? `Etiquetas: ${lista.map((e) => e.name).join(', ')}` : ''
}

/**
 * Espaço (px) a reservar à direita do nome para ele não passar por baixo das marquinhas:
 * 1 px (as marquinhas ficam a 7 px da borda, mas o nome já termina no recuo interno do bloco),
 * marquinhas de 7 px com 3 px entre elas, "+N" (4 px antes, ~7 px por caractere em 11 px) e 4 px
 * para o contorno branco de 2 px e a folga. Acompanha o CSS de `.ev-marcas` em globals.css.
 */
export function reservaDasMarcas(visiveis: number, resto: number): number {
  if (visiveis <= 0) return 0
  const marcas = visiveis * 7 + (visiveis - 1) * 3
  const mais = resto > 0 ? 4 + `+${resto}`.length * 7 : 0
  return 1 + marcas + mais + 4
}

/**
 * Mensagem para o erro do banco ao salvar as etiquetas da consulta (gatilho normalizar_tag_ids);
 * `null` se o erro não é das etiquetas.
 */
export function mensagemErroEtiquetas(msg: string): string | null {
  if (msg.includes('etiquetas_demais')) return `Use até ${MAX_ETIQUETAS} etiquetas por consulta.`
  if (msg.includes('etiqueta_de_outra_clinica')) return 'Uma das etiquetas não é desta clínica. Recarregue a agenda e tente de novo.'
  return null
}

/** Filtro de uma etiqueta; `null` mantém tudo. */
export function filtrarPorEtiqueta<T extends Pick<Appointment, 'tag_ids'>>(apts: T[], tagId: string | null): T[] {
  if (!tagId) return apts
  return apts.filter((a) => a.tag_ids?.includes(tagId))
}

/** Volta para `null` ("Todas") se a etiqueta filtrada não existe mais. */
export function filtroValido(tagId: string | null, etiquetas: Etiqueta[]): string | null {
  return tagId && etiquetas.some((e) => e.id === tagId) ? tagId : null
}

/** Valida o nome (1 a 30 caracteres, único por clínica sem diferenciar caixa/espaços). */
export function validarNomeEtiqueta(
  nome: string,
  existentes: Etiqueta[],
  ignorarId?: string,
): { ok: true; nome: string } | { ok: false; erro: string } {
  const limpo = nome.trim()
  if (!limpo) return { ok: false, erro: 'Informe o nome da etiqueta.' }
  if (limpo.length > MAX_NOME_ETIQUETA) return { ok: false, erro: `Use até ${MAX_NOME_ETIQUETA} caracteres.` }
  const chave = limpo.toLowerCase()
  if (existentes.some((e) => e.id !== ignorarId && e.name.trim().toLowerCase() === chave)) {
    return { ok: false, erro: 'Já existe uma etiqueta com esse nome.' }
  }
  return { ok: true, nome: limpo }
}

/** Marca ou desmarca uma etiqueta; passar de 10 devolve erro e mantém os ids. */
export function alternarEtiqueta(ids: string[], id: string): { ids: string[]; erro?: string } {
  if (ids.includes(id)) return { ids: ids.filter((x) => x !== id) }
  if (ids.length >= MAX_ETIQUETAS) return { ids, erro: `Use até ${MAX_ETIQUETAS} etiquetas por consulta.` }
  return { ids: [...ids, id] }
}

/** Cor sugerida para uma etiqueta nova: a primeira ainda não usada; se todas já foram, a menos usada. */
export function corPadraoNova(etiquetas: Pick<Etiqueta, 'color'>[]): CorEtiqueta {
  const uso = new Map<CorEtiqueta, number>(CORES_ETIQUETA.map((c) => [c, 0]))
  for (const e of etiquetas) uso.set(e.color, (uso.get(e.color) ?? 0) + 1)
  return CORES_ETIQUETA.reduce((melhor, c) => ((uso.get(c) ?? 0) < (uso.get(melhor) ?? 0) ? c : melhor))
}

/**
 * Marca ou desmarca `id` sem perder os ids que a tela não conhece (etiqueta criada em outra aba,
 * ou lista que não carregou). O limite conta só os conhecidos (o próprio `id` conta como conhecido);
 * ids de etiquetas excluídas o banco descarta antes de contar.
 */
export function alternarPreservando(valor: string[], conhecidos: Set<string>, id: string): { ids: string[]; erro?: string } {
  const conhece = (x: string) => conhecidos.has(x) || x === id
  const r = alternarEtiqueta(valor.filter(conhece), id)
  if (r.erro) return { ids: valor, erro: r.erro }
  return { ids: [...valor.filter((x) => !conhece(x)), ...r.ids] }
}
