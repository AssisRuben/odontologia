import type { SupabaseClient } from '@supabase/supabase-js'

export type TipoEvento =
  | 'cadastro' | 'plano' | 'situacao' | 'teste' | 'suporte_entrada' | 'suporte_saida'
  | 'usuario_convidado' | 'usuario_alterado' | 'cargo_criado' | 'cargo_alterado' | 'cargo_apagado'
  | 'cobranca' | 'email_confirmado'

/**
 * Linha do tempo da clínica (clinic_events, só service role). Nunca lança: o registro é
 * secundário e não pode derrubar a ação que já deu certo. detalhe nunca leva dado de paciente.
 */
export async function registrarEvento(
  admin: SupabaseClient,
  e: { clinicId: string; tipo: TipoEvento; quemUserId: string | null; quemNome: string | null; detalhe?: Record<string, unknown> },
): Promise<void> {
  try {
    const { error } = await admin.from('clinic_events').insert({
      clinic_id: e.clinicId,
      tipo: e.tipo,
      quem_user_id: e.quemUserId,
      quem_nome: e.quemNome,
      detalhe: e.detalhe ?? {},
    })
    if (error) console.error('[eventos] falha ao registrar', e.tipo, error.message)
  } catch (x) {
    console.error('[eventos] falha ao registrar', e.tipo, (x as Error).message)
  }
}
