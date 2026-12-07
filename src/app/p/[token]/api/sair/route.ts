import { cookies } from 'next/headers'
import { nomeCookie } from '@/lib/portal/sessao'
import { publicJson } from '@/lib/orcamentos/publicoHttp'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, ctx: RouteContext<'/p/[token]/api/sair'>) {
  const { token } = await ctx.params
  const jar = await cookies()
  jar.set(nomeCookie(), '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/p/${token}`,
    maxAge: 0,
  })
  return publicJson({ ok: true })
}
