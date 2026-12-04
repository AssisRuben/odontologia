import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getAcesso, type Acesso } from '@/lib/auth/currentClinic'
import { mensagemDeRecusa, permitido, type Exigencia } from '@/lib/acesso/rota'
import { createAdminClient } from '@/lib/supabase/admin'
import { isUuid } from './uuid'
import { AiError, aiErrorResponse } from './erros'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }

export { isUuid }

/** Autentica, exige módulo e nível, entrega clínica/usuário/admin e padroniza 401, 403, 500 e erros de IA. */
export async function withClinic(
  label: string,
  exige: Exigencia,
  run: (ctx: { clinicId: string; userId: string; admin: SupabaseClient; acesso: Acesso }) => Promise<{ status: number; body: unknown }>,
): Promise<NextResponse> {
  let current: Acesso | null
  try {
    current = await getAcesso()
  } catch (e) {
    console.error(`[ia/${label}] falha ao identificar a clínica:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
  if (!current) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  if (!permitido(current, exige)) {
    return NextResponse.json({ error: mensagemDeRecusa(current, exige) }, { status: 403 })
  }
  try {
    const r = await run({ clinicId: current.clinicId, userId: current.userId, admin: createAdminClient(), acesso: current })
    return NextResponse.json(r.body, { status: r.status })
  } catch (e) {
    if (e instanceof AiError) {
      const r = aiErrorResponse(e.kind)
      return NextResponse.json({ error: r.error }, { status: r.status })
    }
    console.error(`[ia/${label}] falha:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}
