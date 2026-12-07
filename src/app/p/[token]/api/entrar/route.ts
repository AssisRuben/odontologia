import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalDeps } from '@/lib/portal/repo'
import { entrar } from '@/lib/portal/contexto'
import { nomeCookie, SESSAO_DIAS } from '@/lib/portal/sessao'
import { TEXTO_INDISPONIVEL } from '@/lib/portal/acesso'
import { publicJson, INTERNAL_ERROR } from '@/lib/orcamentos/publicoHttp'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: RouteContext<'/p/[token]/api/entrar'>) {
  try {
    const { token } = await ctx.params
    const body = (await req.json().catch(() => null)) as { data?: unknown } | null
    const segredo = process.env.PORTAL_SECRET
    if (!segredo || segredo.length < 32) return publicJson({ error: TEXTO_INDISPONIVEL }, 404)
    const data = typeof body?.data === 'string' ? body.data.slice(0, 30) : ''
    const r = await entrar(token, data, new Date(), createPortalDeps(createAdminClient()), segredo)
    if (r.status !== 200) return publicJson({ error: r.error }, r.status)
    const jar = await cookies()
    jar.set(nomeCookie(), r.cookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: `/p/${token}`,
      maxAge: SESSAO_DIAS * 24 * 60 * 60,
    })
    return publicJson({ ok: true })
  } catch (e) {
    console.error('[portal/entrar] falha:', (e as Error).message)
    return publicJson({ error: INTERNAL_ERROR }, 500)
  }
}
