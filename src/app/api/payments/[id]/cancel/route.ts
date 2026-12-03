import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { exigirAcesso } from '@/lib/acesso/rota'
import { createAdminClient } from '@/lib/supabase/admin'
import { cancelPayment } from '@/lib/payments/actions'
import { createActionDeps } from '@/lib/payments/repo'

export const dynamic = 'force-dynamic'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }

export async function POST(req: NextRequest, ctx: RouteContext<'/api/payments/[id]/cancel'>) {
  let current
  try {
    const guard = await exigirAcesso({ modulo: 'financeiro', nivel: 'write' })
    if (!guard.ok) return guard.response
    current = guard.acesso
  } catch (e) {
    console.error('[payments/cancel] falha ao identificar a clínica:', (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }

  let j: Record<string, unknown> = {}
  try {
    const parsed = await req.json()
    if (parsed && typeof parsed === 'object') j = parsed as Record<string, unknown>
  } catch {
    // corpo inválido cai na validação (422)
  }

  try {
    const { id } = await ctx.params
    const deps = createActionDeps(createAdminClient())
    if (j.scope !== 'one' && j.scope !== 'remaining') {
      return NextResponse.json({ error: 'Opção de cancelamento inválida' }, { status: 422 })
    }
    const result = await cancelPayment(current.clinicId, id, j.scope, deps)
    return NextResponse.json(result.body, { status: result.status })
  } catch (e) {
    console.error('[payments/cancel] falha:', (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}
