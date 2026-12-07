import { portalDeps } from '@/lib/portal/pagina'
import { linkUsavel } from '@/lib/portal/contexto'
import { TOKEN_RE } from '@/lib/portal/links'
import { publicJson } from '@/lib/orcamentos/publicoHttp'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, ctx: RouteContext<'/p/[token]/manifest.webmanifest'>) {
  try {
    const { token } = await ctx.params
    if (!TOKEN_RE.test(token)) return publicJson({ error: 'Link inválido' }, 404)
    const link = await portalDeps().buscarLink(token)
    if (!linkUsavel(link, new Date())) return publicJson({ error: 'Link inválido' }, 404)
    const base = `/p/${token}`
    return new Response(
      JSON.stringify({
        name: `${link.clinic.name} · Dental`,
        short_name: 'Dental',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#F6F8F8',
        theme_color: '#173B47',
        icons: [{ src: '/p/icone.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      }),
      { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
    )
  } catch (e) {
    console.error('[portal/manifest] falha:', (e as Error).message)
    return publicJson({ error: 'Erro interno. Tente novamente.' }, 500)
  }
}
