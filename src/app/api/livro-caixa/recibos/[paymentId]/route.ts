import { NextResponse } from 'next/server'
import { exigirAcesso } from '@/lib/acesso/rota'
import { createClient } from '@/lib/supabase/server'
import { markReceipt, unmarkReceipt } from '@/lib/livro-caixa/recibos'
import { createReceiptDeps } from '@/lib/livro-caixa/repo'

export const dynamic = 'force-dynamic'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }

async function handle(
  ctx: RouteContext<'/api/livro-caixa/recibos/[paymentId]'>,
  action: 'mark' | 'unmark',
) {
  try {
    const guard = await exigirAcesso({ modulo: 'financeiro', nivel: 'write' })
    if (!guard.ok) return guard.response
    const current = guard.acesso
    const { paymentId } = await ctx.params
    const deps = createReceiptDeps(await createClient())
    const result =
      action === 'mark'
        ? await markReceipt(current.clinicId, current.userId, paymentId, deps)
        : await unmarkReceipt(current.clinicId, paymentId, deps)
    return NextResponse.json(result.body, { status: result.status })
  } catch (e) {
    console.error('[livro-caixa/recibos] falha:', (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}

export async function POST(_req: Request, ctx: RouteContext<'/api/livro-caixa/recibos/[paymentId]'>) {
  return handle(ctx, 'mark')
}

export async function DELETE(_req: Request, ctx: RouteContext<'/api/livro-caixa/recibos/[paymentId]'>) {
  return handle(ctx, 'unmark')
}
