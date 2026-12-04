import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.fn()
const getUser = vi.fn()
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser }, rpc }),
}))

import { getAcesso } from '@/lib/auth/currentClinic'

const bruto = {
  clinic_id: 'c1', clinic_name: 'Clínica Teste', role_id: 'r1', role_name: 'Dono', is_owner: true,
  active: true, professional_id: null, professional_name: null, permissoes: { agenda: 'read' },
  status: 'ativa', trial_ends_at: null, somente_leitura: false, plano: null, modulos_plano: null, suporte: null,
}

beforeEach(() => {
  getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } } })
  rpc.mockReset()
})

describe('getAcesso', () => {
  it('mapeia situação, plano, módulos do plano, suporte e somente leitura', async () => {
    rpc.mockResolvedValue({
      data: {
        ...bruto,
        role_id: null, role_name: 'Suporte',
        status: 'suspensa', trial_ends_at: '2026-12-10', somente_leitura: true,
        plano: { id: 'p1', name: 'Básico' }, modulos_plano: ['estoque', 'xyz'],
        suporte: { expires_at: '2026-12-01T20:00:00Z' },
      },
      error: null,
    })
    const a = (await getAcesso())!
    expect(a.roleId).toBeNull()
    expect(a.situacao).toBe('suspensa')
    expect(a.trialEndsAt).toBe('2026-12-10')
    expect(a.somenteLeitura).toBe(true)
    expect(a.plano).toEqual({ id: 'p1', nome: 'Básico' })
    expect(a.modulosPlano).toContain('estoque')
    expect(a.modulosPlano).toContain('agenda')
    expect(a.modulosPlano).not.toContain('protese')
    expect(a.modulosPlano).not.toContain('xyz')
    expect(a.suporte).toEqual({ expiresAt: '2026-12-01T20:00:00Z' })
  })

  it('chaves ausentes: ativa, sem restrição de plano, sem suporte', async () => {
    rpc.mockResolvedValue({ data: { ...bruto, status: undefined, somente_leitura: undefined, plano: undefined, modulos_plano: undefined, suporte: undefined }, error: null })
    const a = (await getAcesso())!
    expect(a.situacao).toBe('ativa')
    expect(a.somenteLeitura).toBe(false)
    expect(a.plano).toBeNull()
    expect(a.modulosPlano).toHaveLength(12)
    expect(a.suporte).toBeNull()
  })
})
