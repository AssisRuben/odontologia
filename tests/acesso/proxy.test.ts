import { describe, it, expect } from 'vitest'
import { rotaSemLogin } from '@/lib/auth/rotaSemLogin'

describe('rotaSemLogin', () => {
  it('libera a página de definir senha e as rotas públicas do paciente', () => {
    expect(rotaSemLogin('/definir-senha')).toBe(true)
    expect(rotaSemLogin('/orcamento/abc')).toBe(true)
    expect(rotaSemLogin('/api/public/x')).toBe(true)
    expect(rotaSemLogin('/api/cron/x')).toBe(true)
    expect(rotaSemLogin('/api/webhooks/x')).toBe(true)
    expect(rotaSemLogin('/auth/confirmar')).toBe(true)
    expect(rotaSemLogin('/p/abc')).toBe(true)
    expect(rotaSemLogin('/p/abc/api/entrar')).toBe(true)
  })
  it('exige login nas demais', () => {
    expect(rotaSemLogin('/agenda')).toBe(false)
    expect(rotaSemLogin('/api/usuarios')).toBe(false)
    expect(rotaSemLogin('/definir-senha-x')).toBe(false)
    expect(rotaSemLogin('/login')).toBe(false)
    expect(rotaSemLogin('/pacientes')).toBe(false)
    expect(rotaSemLogin('/auth/outra')).toBe(false)
  })
})
