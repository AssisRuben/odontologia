import { describe, it, expect } from 'vitest'
import { foraDoPlano } from '@/components/usuarios/grade'
import { MODULOS } from '@/lib/acesso/modulos'

describe('foraDoPlano', () => {
  it('módulo fora de modulosPlano fica desabilitado', () => {
    const plano = MODULOS.filter((m) => m !== 'estoque')
    expect(foraDoPlano('estoque', plano)).toBe(true)
    expect(foraDoPlano('agenda', plano)).toBe(false)
  })
  it('sem lista (nulo) nada fica desabilitado', () => {
    expect(foraDoPlano('estoque', undefined)).toBe(false)
  })
})
