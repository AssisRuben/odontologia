import { describe, it, expect } from 'vitest'
import { chaveVoz, lerVozAtiva, gravarVozAtiva, limparPreferenciaVoz } from '@/lib/voz/preferencia'

function memoria() {
  const m = new Map<string, string>()
  return {
    m,
    get length() { return m.size },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    removeItem: (k: string) => { m.delete(k) },
  }
}

describe('preferência do Ok Dental', () => {
  it('chave por clínica e usuário', () => {
    expect(chaveVoz('c1', 'u1')).toBe('okdental:c1:u1')
  })
  it('usuário B não herda o ativo do usuário A', () => {
    const s = memoria()
    gravarVozAtiva(s, 'c1', 'uA', true)
    expect(lerVozAtiva(s, 'c1', 'uA')).toBe(true)
    expect(lerVozAtiva(s, 'c1', 'uB')).toBe(false)
    expect(lerVozAtiva(s, 'c2', 'uA')).toBe(false)
  })
  it('desligar remove a chave', () => {
    const s = memoria()
    gravarVozAtiva(s, 'c1', 'uA', true)
    gravarVozAtiva(s, 'c1', 'uA', false)
    expect(lerVozAtiva(s, 'c1', 'uA')).toBe(false)
  })
  it('limpar remove só chaves okdental:', () => {
    const s = memoria()
    gravarVozAtiva(s, 'c1', 'uA', true)
    gravarVozAtiva(s, 'c1', 'uB', true)
    s.setItem('outra', 'x')
    limparPreferenciaVoz(s)
    expect(s.m.has('okdental:c1:uA')).toBe(false)
    expect(s.m.has('okdental:c1:uB')).toBe(false)
    expect(s.m.get('outra')).toBe('x')
  })
  it('ids nulos → false', () => {
    const s = memoria()
    gravarVozAtiva(s, 'c1', 'uA', true)
    expect(lerVozAtiva(s, null, 'uA')).toBe(false)
    expect(lerVozAtiva(s, 'c1', null)).toBe(false)
  })
})
