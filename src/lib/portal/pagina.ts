import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalDeps, type PortalDeps } from './repo'
import { abrirSessao, type SessaoPortal } from './contexto'
import { nomeCookie } from './sessao'

export function portalDeps(): PortalDeps {
  return createPortalDeps(createAdminClient())
}

/** Sessão do paciente para as páginas internas; sem sessão volta para a tela de acesso. */
export async function exigirSessao(token: string): Promise<{ sessao: SessaoPortal; deps: PortalDeps }> {
  const jar = await cookies()
  const deps = portalDeps()
  const r = await abrirSessao(token, jar.get(nomeCookie())?.value, new Date(), deps, process.env.PORTAL_SECRET)
  if (r.kind !== 'sessao') redirect(`/p/${token}`)
  return { sessao: r.sessao, deps }
}
