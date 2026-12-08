import { describe, it, expect } from 'vitest'
import { salvarPortalConfig, PORTAL_CONFIG_PADRAO } from '@/lib/portal/config'

const agent = {
  tipos: [
    { id: 'avaliacao', nome: 'Avaliação', duracao_min: 30, profissionais: null, ativo: true },
    { id: 'limpeza', nome: 'Limpeza', duracao_min: 45, profissionais: null, ativo: true },
    { id: 'antigo', nome: 'Antigo', duracao_min: 30, profissionais: null, ativo: false },
  ],
}

describe('salvarPortalConfig', () => {
  it('tipo inexistente é descartado em silêncio → 200', () => {
    const r = salvarPortalConfig(agent, { ...PORTAL_CONFIG_PADRAO, tipos_liberados: ['nao-existe', 'limpeza'] })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ config: { ...PORTAL_CONFIG_PADRAO, tipos_liberados: ['limpeza'] } })
  })
  it('tipo desativado no agente não trava o salvamento (dá para desligar o portal)', () => {
    const r = salvarPortalConfig(agent, {
      enabled: false, booking_enabled: true, tipos_liberados: ['antigo', 'avaliacao'], horas_minimas_alterar: 24,
    })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({
      config: { enabled: false, booking_enabled: true, tipos_liberados: ['avaliacao'], horas_minimas_alterar: 24 },
    })
  })
  it('tipos_liberados que não é lista de strings → 422', () => {
    expect(salvarPortalConfig(agent, { ...PORTAL_CONFIG_PADRAO, tipos_liberados: 'avaliacao' }).status).toBe(422)
  })
  it('ok → 200 com tipos_liberados sem duplicados', () => {
    const r = salvarPortalConfig(agent, {
      enabled: true, booking_enabled: true, tipos_liberados: ['avaliacao', 'avaliacao', 'limpeza'], horas_minimas_alterar: 12,
    })
    expect(r.status).toBe(200)
    expect(r.body).toEqual({
      config: { enabled: true, booking_enabled: true, tipos_liberados: ['avaliacao', 'limpeza'], horas_minimas_alterar: 12 },
    })
  })
  it('corpo inválido → 422', () => {
    expect(salvarPortalConfig(agent, null).status).toBe(422)
  })
})
