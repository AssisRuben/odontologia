import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fakeAdmin } from '../fakeSupabase'
import { createPortalDeps } from '@/lib/portal/repo'

function linha(messaging_config: unknown) {
  return {
    id: 'l1', clinic_id: 'c1', patient_id: 'p1', token: 'T', session_version: 1,
    revoked_at: null, blocked_at: null, locked_until: null,
    patients: { name: 'Ana Souza', birthdate: '1990-03-05' },
    clinics: { name: 'Clínica', status: 'ativa', trial_ends_at: null, portal_config: null, phone: null, messaging_config },
  }
}

function deps(messaging_config: unknown) {
  const { admin } = fakeAdmin(() => ({ data: linha(messaging_config), error: null }))
  const comRpc = { ...admin, rpc: async () => ({ data: true, error: null }) } as unknown as SupabaseClient
  return createPortalDeps(comRpc)
}

describe('createPortalDeps.buscarLink — fuso da clínica', () => {
  it('fuso válido é mantido', async () => {
    const l = await deps({ timezone: 'America/Manaus' }).buscarLink('T')
    expect(l?.clinic.timezone).toBe('America/Manaus')
  })
  it('fuso inválido guardado cai em America/Sao_Paulo', async () => {
    const l = await deps({ timezone: 'Marte/Olympus' }).buscarLink('T')
    expect(l?.clinic.timezone).toBe('America/Sao_Paulo')
  })
  it('sem messaging_config cai em America/Sao_Paulo', async () => {
    const l = await deps(null).buscarLink('T')
    expect(l?.clinic.timezone).toBe('America/Sao_Paulo')
  })
})
