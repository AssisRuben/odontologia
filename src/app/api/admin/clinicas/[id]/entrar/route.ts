import type { NextRequest } from 'next/server'
import { isUuid } from '@/lib/ia/uuid'
import { withPlatformAdmin } from '@/lib/plataforma/admin'
import { criarDepsSuporte, entrarComo } from '@/lib/plataforma/suporte'

export const dynamic = 'force-dynamic'

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/admin/clinicas/[id]/entrar'>) {
  const { id } = await ctx.params
  return withPlatformAdmin('clinicas/[id]/entrar POST', async ({ admin, userId, nome }) => {
    const naoEncontrada = { status: 404, body: { error: 'Clínica não encontrada.' } }
    if (!isUuid(id)) return naoEncontrada
    const r = await entrarComo(criarDepsSuporte(admin, userId, nome), userId, id, new Date())
    return r.ok ? { status: 200, body: { redirect: '/agenda' } } : naoEncontrada
  })
}
