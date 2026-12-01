import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { rotaSemLogin } from '@/lib/auth/rotaSemLogin'
import { createAdminClient } from '@/lib/supabase/admin'
import { decidirAdmin } from '@/lib/plataforma/rotaAdmin'

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Páginas/APIs públicas (orçamento do paciente, definir senha), cron e webhooks: sem login e sem redirecionar
  if (rotaSemLogin(pathname)) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const publicPaths = ['/login', '/register']
  const isPublicPath = publicPaths.some((p) => pathname.startsWith(p))

  if (!user && pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  if (!user && !isPublicPath) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && isPublicPath) {
    return NextResponse.redirect(new URL('/agenda', request.url))
  }

  // Só as páginas /admin consultam platform_admins; /api/admin é protegida por withPlatformAdmin.
  if (user && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    const { data, error } = await createAdminClient()
      .from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle()
    const decisao = decidirAdmin(pathname, !error && !!data)
    if (decisao !== 'seguir') return NextResponse.redirect(new URL(decisao.redirect, request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
