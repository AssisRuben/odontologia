import { describe, expect, it } from 'vitest'
import { diaDaLista, inicioDeHojeIso, juntarPaginas } from '@/lib/agenda/lista-etiqueta'

const SP = 'America/Sao_Paulo'

describe('diaDaLista', () => {
  it('dia da semana curto, dia e mês curto ("qui, 3 dez")', () => {
    expect(diaDaLista('2026-12-03T13:00:00Z', SP)).toBe('qui, 3 dez')
  })

  it('sábado com acento', () => {
    expect(diaDaLista('2026-12-05T13:00:00Z', SP)).toBe('sáb, 5 dez')
  })

  it('usa o fuso da clínica, não o do navegador', () => {
    // 01:30 UTC do dia 4 ainda é dia 3 em São Paulo.
    expect(diaDaLista('2026-12-04T01:30:00Z', SP)).toBe('qui, 3 dez')
    expect(diaDaLista('2026-12-04T01:30:00Z', 'UTC')).toBe('sex, 4 dez')
  })
})

describe('inicioDeHojeIso', () => {
  it('meia-noite de hoje no fuso da clínica', () => {
    expect(inicioDeHojeIso(new Date('2026-12-04T15:00:00Z'), SP)).toBe('2026-12-04T03:00:00.000Z')
  })

  it('perto da meia-noite UTC ainda é o dia anterior na clínica', () => {
    expect(inicioDeHojeIso(new Date('2026-12-05T01:00:00Z'), SP)).toBe('2026-12-04T03:00:00.000Z')
  })
})

describe('juntarPaginas', () => {
  it('acrescenta a página nova sem repetir ids (consulta que andou de posição entre as páginas)', () => {
    const a = [{ id: '1' }, { id: '2' }]
    const b = [{ id: '2' }, { id: '3' }]
    expect(juntarPaginas(a, b).map((x) => x.id)).toEqual(['1', '2', '3'])
  })

  it('página vazia mantém a lista', () => {
    const a = [{ id: '1' }]
    expect(juntarPaginas(a, [])).toEqual(a)
  })
})
