import { vi } from 'vitest'
import type { PortalDeps, LinkPortal, EventoPortal } from '@/lib/portal/repo'
import { PORTAL_CONFIG_PADRAO } from '@/lib/portal/config'

export const TOKEN = 'A'.repeat(43)
export const SEGREDO = 's'.repeat(40)

export function linkFalso(over: Partial<LinkPortal> = {}, clinic: Partial<LinkPortal['clinic']> = {}): LinkPortal {
  return {
    id: 'link-1', clinic_id: 'cli-1', patient_id: 'pac-1', token: TOKEN, session_version: 1,
    revoked_at: null, blocked_at: null, locked_until: null, birthdate: '1990-02-15', patient_first_name: 'Maria',
    clinic: {
      name: 'Clínica Sorriso', status: 'ativa', trial_ends_at: null,
      portal_config: { ...PORTAL_CONFIG_PADRAO, enabled: true }, modulo_liberado: true,
      timezone: 'America/Sao_Paulo', whatsapp: null, ...clinic,
    },
    ...over,
  }
}

export function depsFalsas(link: LinkPortal | null, erro: 'ok' | 'espera' | 'bloqueado' = 'ok', acerto: 'ok' | 'espera' | 'bloqueado' = 'ok') {
  const eventos: EventoPortal[] = []
  const deps = {
    buscarLink: vi.fn(async () => link),
    registrarErro: vi.fn(async () => erro),
    registrarAcerto: vi.fn(async () => acerto),
    registrarEvento: vi.fn(async (e: EventoPortal) => { eventos.push(e) }),
    consultas: vi.fn(async () => []),
    tratamentos: vi.fn(async () => []),
    parcelas: vi.fn(async () => []),
    orcamentoPendente: vi.fn(async () => null),
  } satisfies PortalDeps
  return { deps: deps as PortalDeps & typeof deps, eventos }
}
