import { rotaAcao } from '@/lib/portal/rotasAgenda'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: RouteContext<'/p/[token]/api/agenda/confirmar'>) {
  const { token } = await ctx.params
  return rotaAcao('confirmar', req, token)
}
