import type { NextRequest } from 'next/server'
import { rotaHorarios } from '@/lib/portal/rotasAgenda'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: RouteContext<'/p/[token]/api/agenda/horarios'>) {
  const { token } = await ctx.params
  return rotaHorarios(req, token)
}
