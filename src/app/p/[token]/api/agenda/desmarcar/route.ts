import { rotaAcao } from '@/lib/portal/rotasAgenda'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: RouteContext<'/p/[token]/api/agenda/desmarcar'>) {
  const { token } = await ctx.params
  return rotaAcao('desmarcar', req, token)
}
