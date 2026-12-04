import { describe, it, expect } from 'vitest'
import { MODELOS_RECEITA, textoReceita, ehAntimicrobiano, type ItemReceita } from '@/lib/documentos/receitas'

const item = (o: Partial<ItemReceita>): ItemReceita => ({
  uso: 'interno', medicamento: 'X', quantidade: '', posologia: '', ...o,
})

describe('textoReceita', () => {
  it('separa usos, numera em sequência e ordena interno primeiro', () => {
    const t = textoReceita([
      item({ uso: 'externo', medicamento: 'Clorexidina', quantidade: '1 frasco', posologia: 'Bochechar.' }),
      item({ medicamento: 'Dipirona', quantidade: '12 comprimidos', posologia: 'Tomar 1.' }),
      item({ medicamento: 'Amoxicilina', quantidade: '21 cápsulas', posologia: 'Tomar 1 cápsula.' }),
    ])
    expect(t).toBe(
      [
        'Uso interno',
        '',
        '1. Dipirona — 12 comprimidos',
        '   Tomar 1.',
        '',
        '2. Amoxicilina — 21 cápsulas',
        '   Tomar 1 cápsula.',
        '',
        'Uso externo',
        '',
        '3. Clorexidina — 1 frasco',
        '   Bochechar.',
      ].join('\n'),
    )
  })
  it('ignora medicamento vazio', () => {
    expect(textoReceita([item({ medicamento: '  ' })])).toBe('')
  })
  it('omite separador e posologia vazios', () => {
    expect(textoReceita([item({ medicamento: 'Dipirona' })])).toBe('Uso interno\n\n1. Dipirona')
  })
  it('bloco sem itens não aparece', () => {
    expect(textoReceita([item({ uso: 'externo', medicamento: 'A' })])).toBe('Uso externo\n\n1. A')
  })
})

describe('ehAntimicrobiano', () => {
  it('reconhece sem acento e sem caixa', () => {
    expect(ehAntimicrobiano('AMOXICILINA 500mg')).toBe(true)
    expect(ehAntimicrobiano('Clindamicina')).toBe(true)
    expect(ehAntimicrobiano('Cefalexína')).toBe(true)
    expect(ehAntimicrobiano('Dipirona')).toBe(false)
  })
})

describe('MODELOS_RECEITA', () => {
  it('é consistente', () => {
    expect(new Set(MODELOS_RECEITA.map((m) => m.id)).size).toBe(MODELOS_RECEITA.length)
    for (const m of MODELOS_RECEITA) {
      expect(m.item.medicamento.trim()).not.toBe('')
      expect(m.item.posologia.trim()).not.toBe('')
    }
  })
  it('antibióticos são reconhecidos e os demais não', () => {
    const atb = ['amoxicilina', 'amox-clav', 'clindamicina', 'azitromicina']
    for (const m of MODELOS_RECEITA) {
      expect(ehAntimicrobiano(m.item.medicamento), m.id).toBe(atb.includes(m.id))
    }
  })
})
