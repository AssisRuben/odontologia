import type { SupabaseClient } from '@supabase/supabase-js'
import { newToken } from '@/lib/orcamentos/links'

export { TOKEN_RE, newToken } from '@/lib/orcamentos/links'

/** Endereço que o celular do paciente abre: PUBLIC_APP_URL ou APP_URL. */
export function portalUrl(token: string): string {
  const base = process.env.PUBLIC_APP_URL || process.env.APP_URL || ''
  return `${base.replace(/\/+$/, '')}/p/${token}`
}

/** Devolve o link ativo do paciente, criando um se não houver. */
export async function garantirLinkPortal(
  admin: SupabaseClient,
  clinicId: string,
  patientId: string,
): Promise<{ id: string; token: string; url: string }> {
  const { data, error } = await admin.rpc('portal_garantir_link', {
    p_clinic: clinicId,
    p_patient: patientId,
    p_token: newToken(),
  })
  if (error) throw new Error(error.message)
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; token: string } | null
  if (!row) throw new Error('Não foi possível gerar o link do portal')
  return { id: row.id, token: row.token, url: portalUrl(row.token) }
}
