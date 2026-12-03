import type { SupabaseClient } from '@supabase/supabase-js'
import { clinicaBloqueada, type Situacao } from './situacao'

/**
 * A clínica está bloqueada (somente leitura)? Para código com cliente de serviço que não lê `clinics`
 * por outro motivo. Erro de leitura → false (e log): uma falha momentânea não deve parar clínica ativa.
 */
export async function clinicaBloqueadaNoBanco(admin: SupabaseClient, clinicId: string, agora: Date): Promise<boolean> {
  const { data, error } = await admin.from('clinics').select('status, trial_ends_at').eq('id', clinicId).maybeSingle()
  if (error) {
    console.error('[bloqueio] leitura da situação falhou:', error.message)
    return false
  }
  if (!data) return false
  const c = data as { status: Situacao; trial_ends_at: string | null }
  return clinicaBloqueada({ status: c.status, trialEndsAt: c.trial_ends_at }, agora)
}
