import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalAgendaDeps, createPortalDeps, type PortalDeps } from './repo'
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

/**
 * Ids dos tipos de consulta ativos no agente, para a regra do "Marcar consulta".
 * Só lê o agent_config quando a marcação pode estar disponível (evita a leitura extra).
 */
export async function idsTiposAtivosParaMarcar(sessao: SessaoPortal): Promise<Set<string>> {
  const cfg = sessao.clinica.portal_config
  if (sessao.somenteLeitura || !cfg.booking_enabled || cfg.tipos_liberados.length === 0) return new Set()
  const agenda = await createPortalAgendaDeps(createAdminClient()).configAgenda(sessao.clinicId)
  return new Set(agenda.tipos.filter((t) => t.ativo).map((t) => t.id))
}
