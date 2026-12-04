import type { SupabaseClient } from '@supabase/supabase-js'
import type { Cabecalho, TipoDocumento } from '@/lib/documentos/tipos'

export interface DocumentoEmitido {
  id: string
  kind: TipoDocumento
  title: string
  body: string
  header: Cabecalho
  copies: 1 | 2
  professional_id: string | null
  created_at: string
}

export interface NovoDocumento {
  clinicId: string
  patientId: string
  professionalId: string
  appointmentId: string | null
  kind: TipoDocumento
  title: string
  body: string
  header: Cabecalho
  copies: 1 | 2
}

const COLUNAS = 'id, kind, title, body, header, copies, professional_id, created_at'

/** Documentos emitidos do paciente, do mais recente para o mais antigo. Lança em caso de erro. */
export async function listarEmitidos(supabase: SupabaseClient, patientId: string): Promise<DocumentoEmitido[]> {
  const { data, error } = await supabase
    .from('issued_documents')
    .select(COLUNAS)
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as DocumentoEmitido[]
}

export async function emitirDocumento(
  supabase: SupabaseClient,
  novo: NovoDocumento,
): Promise<{ ok: true; doc: DocumentoEmitido } | { ok: false; erro: string }> {
  const { data, error } = await supabase
    .from('issued_documents')
    .insert({
      clinic_id: novo.clinicId,
      patient_id: novo.patientId,
      professional_id: novo.professionalId,
      appointment_id: novo.appointmentId,
      kind: novo.kind,
      title: novo.title,
      body: novo.body,
      header: novo.header,
      copies: novo.copies,
    })
    .select(COLUNAS)
    .single()
  if (error) return { ok: false, erro: mensagemErroEmissao(error.message) }
  return { ok: true, doc: data as DocumentoEmitido }
}

export function mensagemErroEmissao(message: string): string {
  if (message.includes('row-level security')) {
    return 'Você não tem permissão para emitir este documento em nome deste dentista.'
  }
  if (message.includes('paciente_de_outra_clinica') || message.includes('profissional_de_outra_clinica')) {
    return 'Dados de outra clínica. Recarregue a página e tente de novo.'
  }
  if (message.includes('consulta_invalida')) return 'A consulta escolhida não é deste paciente.'
  return 'Não foi possível emitir o documento. Tente novamente.'
}
