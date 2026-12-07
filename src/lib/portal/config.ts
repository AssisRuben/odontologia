import { normalizeAgentConfig } from '@/lib/agente/config'

export type PortalConfig = {
  enabled: boolean
  booking_enabled: boolean
  tipos_liberados: string[]
  horas_minimas_alterar: number
}

export const PORTAL_CONFIG_PADRAO: PortalConfig = {
  enabled: false,
  booking_enabled: false,
  tipos_liberados: [],
  horas_minimas_alterar: 24,
}

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
}
function inRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}
function strings(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) return null
  return [...new Set(v as string[])]
}

export function normalizePortalConfig(raw: unknown): PortalConfig {
  const o = asObj(raw)
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : PORTAL_CONFIG_PADRAO.enabled,
    booking_enabled: typeof o.booking_enabled === 'boolean' ? o.booking_enabled : PORTAL_CONFIG_PADRAO.booking_enabled,
    tipos_liberados: strings(o.tipos_liberados) ?? [],
    horas_minimas_alterar: inRange(o.horas_minimas_alterar, 0, 168)
      ? o.horas_minimas_alterar
      : PORTAL_CONFIG_PADRAO.horas_minimas_alterar,
  }
}

export function validatePortalConfig(
  raw: unknown,
  idsTipos: Set<string>,
): { ok: true; config: PortalConfig } | { ok: false; error: string } {
  const o = asObj(raw)
  if (typeof o.enabled !== 'boolean' || typeof o.booking_enabled !== 'boolean') {
    return { ok: false, error: 'Configuração do portal inválida' }
  }
  if (!inRange(o.horas_minimas_alterar, 0, 168)) {
    return { ok: false, error: 'Antecedência mínima deve ser de 0 a 168 horas' }
  }
  const tipos = strings(o.tipos_liberados)
  if (!tipos) return { ok: false, error: 'Configuração do portal inválida' }
  if (!tipos.every((t) => idsTipos.has(t))) return { ok: false, error: 'Tipo de consulta inexistente' }
  return {
    ok: true,
    config: {
      enabled: o.enabled,
      booking_enabled: o.booking_enabled,
      tipos_liberados: tipos,
      horas_minimas_alterar: o.horas_minimas_alterar,
    },
  }
}

/** Ids dos tipos ativos da agenda online (agent_config.tipos). */
export function idsTiposAtivos(atualAgent: unknown): Set<string> {
  return new Set(normalizeAgentConfig(atualAgent).tipos.filter((t) => t.ativo).map((t) => t.id))
}

/** Mantém só os ids que ainda são tipos ativos (tipo desativado/removido some em silêncio). */
export function filtrarTiposAtivos(tipos: string[], ids: Set<string>): string[] {
  return tipos.filter((t) => ids.has(t))
}

/**
 * Valida o corpo do PUT contra os tipos ativos da agenda online (agent_config.tipos).
 * Ids que deixaram de ser tipos ativos são descartados antes da validação, para que
 * desativar um tipo no agente nunca trave o salvamento (nem o desligar) do portal.
 */
export function salvarPortalConfig(
  atualAgent: unknown,
  body: unknown,
): { status: number; body: { config: PortalConfig } | { error: string } } {
  const ids = idsTiposAtivos(atualAgent)
  const o = asObj(body)
  const tipos = strings(o.tipos_liberados)
  const corpo = tipos ? { ...o, tipos_liberados: filtrarTiposAtivos(tipos, ids) } : body
  const v = validatePortalConfig(corpo, ids)
  if (!v.ok) return { status: 422, body: { error: v.error } }
  return { status: 200, body: { config: v.config } }
}
