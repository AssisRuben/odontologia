import { describe, expect, it } from 'vitest'
import { semAcento, contemTexto, padraoSemAcento } from '@/lib/busca/texto'

describe('semAcento', () => {
  it('tira acentos e cedilha e deixa minúsculo', () => {
    expect(semAcento('André Conceição')).toBe('andre conceicao')
  })
})

describe('contemTexto', () => {
  it('acha "André" digitando "andre" (e o contrário)', () => {
    expect(contemTexto('André Dias Nascimento', 'andre')).toBe(true)
    expect(contemTexto('Andre Dias', 'ANDRÉ')).toBe(true)
  })

  it('não acha o que não está lá', () => {
    expect(contemTexto('Ana Carolina', 'bia')).toBe(false)
  })
})

describe('padraoSemAcento', () => {
  const casa = (termo: string, nome: string) => new RegExp(padraoSemAcento(termo), 'i').test(nome)

  it('o padrão acha o nome com ou sem acento', () => {
    expect(casa('Andre', 'André Dias')).toBe(true)
    expect(casa('andré', 'Andre Dias')).toBe(true)
    expect(casa('conceicao', 'Maria Conceição')).toBe(true)
    expect(casa('JOAO', 'João')).toBe(true)
  })

  it('não acha nome diferente', () => {
    expect(casa('andre', 'Alexandra')).toBe(false)
    expect(casa('bia', 'Ana')).toBe(false)
  })

  it('caracteres especiais de expressão regular não quebram o padrão', () => {
    expect(() => new RegExp(padraoSemAcento('a.b+c?[d]{e}|^$'))).not.toThrow()
    expect(casa("d'avila", "Maria D'Ávila")).toBe(true)
  })
})
