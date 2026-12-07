import { rotaAcao } from '@/lib/portal/rotasAgenda'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: RouteContext<'/p/[token]/api/agenda/remarcar'>) {
  const { token } = await ctx.params
  return rotaAcao('remarcar', req, token)
}
