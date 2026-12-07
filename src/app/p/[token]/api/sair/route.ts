import { cookies } from 'next/headers'
import { nomeCookie } from '@/lib/portal/sessao'
import { TOKEN_RE } from '@/lib/portal/links'
import { publicJson, INTERNAL_ERROR } from '@/lib/orcamentos/publicoHttp'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, ctx: RouteContext<'/p/[token]/api/sair'>) {
  try {
    const { token } = await ctx.params
    if (!TOKEN_RE.test(token)) return publicJson({ error: 'Link inválido' }, 404)
    const jar = await cookies()
    jar.set(nomeCookie(), '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: `/p/${token}`,
      maxAge: 0,
    })
    return publicJson({ ok: true })
  } catch (e) {
    console.error('[portal/sair] falha:', (e as Error).message)
    return publicJson({ error: INTERNAL_ERROR }, 500)
  }
}
