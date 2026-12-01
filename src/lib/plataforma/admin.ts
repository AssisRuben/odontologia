import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export { decidirAdmin } from './rotaAdmin'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }

/** Usuário da sessão que consta em platform_admins (lido com a chave de serviço), ou null. */
export async function getPlatformAdmin(): Promise<{ userId: string; nome: string } | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await createAdminClient()
    .from('platform_admins').select('name').eq('user_id', user.id).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? { userId: user.id, nome: (data.name as string) ?? '' } : null
}

/** Exige admin da plataforma e padroniza 401 e 500. Toda rota de api/admin/** usa isto. */
export async function withPlatformAdmin(
  label: string,
  run: (ctx: { userId: string; nome: string; admin: SupabaseClient }) => Promise<{ status: number; body: unknown }>,
): Promise<NextResponse> {
  let adm: { userId: string; nome: string } | null
  try {
    adm = await getPlatformAdmin()
  } catch (e) {
    console.error(`[admin/${label}] falha ao identificar o administrador:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
  if (!adm) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  try {
    const r = await run({ ...adm, admin: createAdminClient() })
    return NextResponse.json(r.body, { status: r.status })
  } catch (e) {
    console.error(`[admin/${label}] falha:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}

/** Auditoria do admin é obrigatória: lança se não gravar. */
export async function registrarAuditoria(
  admin: SupabaseClient,
  e: { adminUserId: string; clinicId: string | null; acao: string; detalhes?: Record<string, unknown> },
): Promise<void> {
  const { error } = await admin.from('admin_audit_log').insert({
    admin_user_id: e.adminUserId, clinic_id: e.clinicId, action: e.acao, details: e.detalhes ?? {},
  })
  if (error) throw new Error(`registrarAuditoria: ${error.message}`)
}
