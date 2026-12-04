import { describe, it, expect } from 'vitest'
import { estadoOrganizacao } from '@/lib/ia/anamnese/modelo'

describe('estadoOrganizacao', () => {
  it('nunca organizado com ditado precisa', () => {
    expect(estadoOrganizacao('tenho alergia', null, 't1', null).precisaOrganizar).toBe(true)
  })
  it('organizado e sem mudança não precisa', () => {
    expect(estadoOrganizacao('tenho alergia', 'tenho alergia', 't1', 't1').precisaOrganizar).toBe(false)
  })
  it('ditado mudou precisa', () => {
    expect(estadoOrganizacao('tenho alergia e asma', 'tenho alergia', 't1', 't1').precisaOrganizar).toBe(true)
  })
  it('modelo mudou precisa', () => {
    expect(estadoOrganizacao('tenho alergia', 'tenho alergia', 't2', 't1').precisaOrganizar).toBe(true)
  })
  it('ditado vazio não precisa', () => {
    expect(estadoOrganizacao('  ', null, 't1', null).precisaOrganizar).toBe(false)
  })
})

import { linhasNovas } from '@/lib/ia/anamnese/respostas'
describe('linhasNovas', () => {
  it('ignora linhas já presentes nas notas', () => {
    expect(linhasNovas('a\nb', 'b\nc')).toBe('c')
    expect(linhasNovas('a', 'a')).toBeNull()
    expect(linhasNovas('', null)).toBeNull()
    expect(linhasNovas('', 'x')).toBe('x')
  })
})
