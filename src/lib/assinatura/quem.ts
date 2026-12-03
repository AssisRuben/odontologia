import type { SupabaseClient } from '@supabase/supabase-js'
import type { Acesso } from '@/lib/auth/currentClinic'
import type { Quem } from '@/lib/assinatura/cobranca'

/**
 * Autor de uma ação do Dono na cobrança: em sessão de suporte é o Admin da plataforma (id e nome de
 * `platform_admins`), para o serviço auditar; fora dela, a própria clínica (sem Admin).
 */
export async function quemDaSessao(admin: SupabaseClient, acesso: Pick<Acesso, 'userId' | 'suporte'>): Promise<Quem> {
  if (!acesso.suporte) return { adminUserId: null, nome: null }
  const { data, error } = await admin.from('platform_admins').select('name').eq('user_id', acesso.userId).maybeSingle()
  if (error) throw new Error(`quemDaSessao: ${error.message}`)
  return { adminUserId: acesso.userId, nome: ((data as { name?: string } | null)?.name ?? null) || null }
}
