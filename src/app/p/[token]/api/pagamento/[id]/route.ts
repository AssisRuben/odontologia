import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { nomeCookie } from '@/lib/portal/sessao'
import { portalDeps } from '@/lib/portal/pagina'
import { resolverPagamento } from '@/lib/portal/pagamento'
import { PUBLIC_HEADERS, publicJson, INTERNAL_ERROR } from '@/lib/orcamentos/publicoHttp'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: RouteContext<'/p/[token]/api/pagamento/[id]'>) {
  try {
    const { token, id } = await ctx.params
    const jar = await cookies()
    const r = await resolverPagamento(token, id, jar.get(nomeCookie())?.value, new Date(), portalDeps(), process.env.PORTAL_SECRET)
    if (r.status === 404) return publicJson({ error: 'Pagamento não encontrado' }, 404)
    return NextResponse.redirect(r.url, { status: 302, headers: PUBLIC_HEADERS })
  } catch (e) {
    console.error('[portal/pagamento] falha:', (e as Error).message)
    return publicJson({ error: INTERNAL_ERROR }, 500)
  }
}
