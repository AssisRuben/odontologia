import { describe, it, expect } from 'vitest'
import { normalizePortalConfig, validatePortalConfig, PORTAL_CONFIG_PADRAO } from '@/lib/portal/config'

describe('normalizePortalConfig', () => {
  it('null vira padrão', () => {
    expect(normalizePortalConfig(null)).toEqual(PORTAL_CONFIG_PADRAO)
  })
  it('horas inválidas voltam ao padrão', () => {
    expect(normalizePortalConfig({ horas_minimas_alterar: 'x' }).horas_minimas_alterar).toBe(24)
  })
})

describe('validatePortalConfig', () => {
  it('rejeita tipo inexistente', () => {
    const r = validatePortalConfig({ ...PORTAL_CONFIG_PADRAO, tipos_liberados: ['a', 'a', 'zz'] }, new Set(['a']))
    expect(r.ok).toBe(false)
  })
  it('remove duplicados', () => {
    const r = validatePortalConfig({ ...PORTAL_CONFIG_PADRAO, tipos_liberados: ['a', 'a'] }, new Set(['a']))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.config.tipos_liberados).toEqual(['a'])
  })
  it('rejeita horas fora de 0-168', () => {
    const r = validatePortalConfig({ ...PORTAL_CONFIG_PADRAO, horas_minimas_alterar: 200 }, new Set())
    expect(r.ok).toBe(false)
  })
})
