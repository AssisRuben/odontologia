import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { exigirAcesso } from '@/lib/acesso/rota'
import { createAdminClient } from '@/lib/supabase/admin'
import { changeDueDate } from '@/lib/payments/actions'
import { createActionDeps } from '@/lib/payments/repo'

export const dynamic = 'force-dynamic'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }

export async function POST(req: NextRequest, ctx: RouteContext<'/api/payments/[id]/due-date'>) {
  let current
  try {
    const guard = await exigirAcesso({ modulo: 'financeiro', nivel: 'write' })
    if (!guard.ok) return guard.response
    current = guard.acesso
  } catch (e) {
    console.error('[payments/due-date] falha ao identificar a clínica:', (e as Error).message)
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
    const dueDate = typeof j.dueDate === 'string' ? j.dueDate : ''
    const result = await changeDueDate(current.clinicId, id, dueDate, deps, new Date())
    return NextResponse.json(result.body, { status: result.status })
  } catch (e) {
    console.error('[payments/due-date] falha:', (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}
