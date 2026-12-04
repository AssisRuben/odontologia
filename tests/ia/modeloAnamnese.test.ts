import { describe, it, expect } from 'vitest'
import { modeloPadrao, acharModelo } from '@/lib/ia/anamnese/modelo'

const ts = [
  { id: 'a', name: 'Infantil' },
  { id: 'b', name: 'Adulto', is_default: true },
  { id: 'c', name: 'Adulto completo' },
]

describe('modeloPadrao', () => {
  it('prefere o marcado como padrão', () => {
    expect(modeloPadrao(ts)?.id).toBe('b')
  })
  it('sem padrão, o primeiro por nome', () => {
    expect(modeloPadrao([{ id: 'x', name: 'Zeta' }, { id: 'y', name: 'Alfa' }])?.id).toBe('y')
  })
  it('vazio devolve null', () => {
    expect(modeloPadrao([])).toBeNull()
  })
})

describe('acharModelo', () => {
  it('ignora a palavra "modelo"', () => {
    expect(acharModelo(ts, 'modelo infantil')?.id).toBe('a')
  })
  it('ignora maiúsculas e escolhe o nome mais curto', () => {
    expect(acharModelo(ts, 'ADULTO')?.id).toBe('b')
  })
  it('ignora acento', () => {
    expect(acharModelo([{ id: 'p', name: 'Pediátrico' }], 'pediatrico')?.id).toBe('p')
  })
  it('sem casamento devolve null', () => {
    expect(acharModelo(ts, 'ortodontia')).toBeNull()
  })
})
