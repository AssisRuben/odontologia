import type { SupabaseClient } from '@supabase/supabase-js'
import type { Appointment } from '@/types'
import { validarNomeEtiqueta, type CorEtiqueta, type Etiqueta } from './etiquetas'

const POR_PAGINA = 50
const ERRO_DUPLICADO = 'Já existe uma etiqueta com esse nome.'
const ERRO_SALVAR = 'Não foi possível salvar a etiqueta. Tente de novo.'
const ERRO_EXCLUIR = 'Não foi possível excluir a etiqueta. Tente de novo.'
// Mesmo formato da agenda, para o card da consulta abrir completo a partir da lista.
const SELECT_CONSULTA = '*, patient:patients(*, insurance_plan:insurance_plans(*)), professional:professionals(*)'

const normalizar = (s: string) => s.trim().toLowerCase()

const porNome = (a: Etiqueta, b: Etiqueta) => a.name.localeCompare(b.name, 'pt-BR')

export async function carregarEtiquetas(sb: SupabaseClient, clinicId: string): Promise<Etiqueta[]> {
  const { data, error } = await sb.from('appointment_tags').select('id, clinic_id, name, color').eq('clinic_id', clinicId)
  if (error) throw error
  return ((data ?? []) as Etiqueta[]).slice().sort(porNome)
}

export async function criarEtiqueta(
  sb: SupabaseClient,
  clinicId: string,
  nome: string,
  cor: CorEtiqueta,
  existentes: Etiqueta[],
): Promise<{ ok: true; etiqueta: Etiqueta } | { ok: false; erro: string; existente?: Etiqueta }> {
  const chave = normalizar(nome)
  const achar = (lista: Etiqueta[]) => lista.find((e) => normalizar(e.name) === chave)

  const v = validarNomeEtiqueta(nome, existentes)
  if (!v.ok) {
    return v.erro === ERRO_DUPLICADO ? { ...v, existente: achar(existentes) } : v
  }

  const { data, error } = await sb
    .from('appointment_tags')
    .insert({ clinic_id: clinicId, name: v.nome, color: cor })
    .select('id, clinic_id, name, color')
    .single()
  if (error) {
    if (error.code === '23505') {
      // A lista local pode estar desatualizada (outra aba criou); busca de novo para achar a existente.
      let existente = achar(existentes)
      if (!existente) {
        try {
          existente = achar(await carregarEtiquetas(sb, clinicId))
        } catch {
          existente = undefined
        }
      }
      return { ok: false, erro: ERRO_DUPLICADO, existente }
    }
    console.error('[agenda] criar etiqueta', error)
    return { ok: false, erro: ERRO_SALVAR }
  }
  return { ok: true, etiqueta: data as Etiqueta }
}

export async function atualizarEtiqueta(
  sb: SupabaseClient,
  id: string,
  campos: { name?: string; color?: CorEtiqueta },
  existentes: Etiqueta[],
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const patch: { name?: string; color?: CorEtiqueta } = {}
  if (campos.name !== undefined) {
    const v = validarNomeEtiqueta(campos.name, existentes, id)
    if (!v.ok) return v
    patch.name = v.nome
  }
  if (campos.color !== undefined) patch.color = campos.color

  const { error } = await sb.from('appointment_tags').update(patch).eq('id', id)
  if (error) {
    if (error.code === '23505') return { ok: false, erro: ERRO_DUPLICADO }
    console.error('[agenda] atualizar etiqueta', error)
    return { ok: false, erro: ERRO_SALVAR }
  }
  return { ok: true }
}

export async function contarUsoEtiqueta(sb: SupabaseClient, id: string): Promise<number | null> {
  const { data, error } = await sb.rpc('contar_uso_etiqueta', { p_id: id })
  if (error) {
    console.error('[agenda] contar uso da etiqueta', error)
    return null
  }
  return typeof data === 'number' ? data : null
}

export async function excluirEtiqueta(
  sb: SupabaseClient,
  id: string,
): Promise<{ ok: true; consultas: number } | { ok: false; erro: string }> {
  const { data, error } = await sb.rpc('excluir_etiqueta', { p_id: id })
  if (error || !data) {
    if (error) console.error('[agenda] excluir etiqueta', error)
    return { ok: false, erro: ERRO_EXCLUIR }
  }
  const r = data as { ok: boolean; consultas?: number; motivo?: string }
  if (r.ok) return { ok: true, consultas: r.consultas ?? 0 }
  if (r.motivo === 'sem_permissao') return { ok: false, erro: 'Você não tem permissão para excluir etiquetas.' }
  if (r.motivo === 'nao_encontrado') return { ok: false, erro: 'Etiqueta não encontrada.' }
  return { ok: false, erro: ERRO_EXCLUIR }
}

export async function buscarConsultasComEtiqueta(
  sb: SupabaseClient,
  p: { clinicId: string; tagId: string; desdeIso: string; professionalId?: string | null; pagina: number },
): Promise<{ itens: Appointment[]; temMais: boolean }> {
  let q = sb
    .from('appointments')
    .select(SELECT_CONSULTA)
    .eq('clinic_id', p.clinicId)
    .contains('tag_ids', [p.tagId])
    .gte('start_time', p.desdeIso)
    .neq('status', 'cancelled')
  if (p.professionalId) q = q.eq('professional_id', p.professionalId)
  const ini = p.pagina * POR_PAGINA
  // Pede 51 linhas (range inclusivo): a 51ª só indica que há próxima página.
  const { data, error } = await q.order('start_time').range(ini, ini + POR_PAGINA)
  if (error) throw error
  const linhas = (data ?? []) as unknown as Appointment[]
  return { itens: linhas.slice(0, POR_PAGINA), temMais: linhas.length > POR_PAGINA }
}

export function textoConfirmacaoExcluir(nome: string, n: number): string {
  return n === 0
    ? `Excluir ${nome}? Nenhuma consulta usa esta etiqueta.`
    : `Excluir ${nome}? Ela sai de ${n} consultas.`
}
