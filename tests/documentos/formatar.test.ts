import { describe, it, expect } from 'vitest'
import {
  formatarCro, porExtenso, dataPorExtenso, dataCurta, cidadeDoEndereco, localEData, horarioDaConsulta,
} from '@/lib/documentos/formatar'

describe('formatarCro', () => {
  it('formata', () => {
    expect(formatarCro('12345')).toBe('CRO 12345')
    expect(formatarCro('CRO-SP 12345')).toBe('CRO-SP 12345')
    expect(formatarCro('cro/sp 1')).toBe('cro/sp 1')
    expect(formatarCro('  ')).toBeNull()
    expect(formatarCro(null)).toBeNull()
    expect(formatarCro(undefined)).toBeNull()
  })
})

describe('porExtenso', () => {
  it('casos', () => {
    expect(porExtenso(1)).toBe('um')
    expect(porExtenso(2)).toBe('dois')
    expect(porExtenso(15)).toBe('quinze')
    expect(porExtenso(21)).toBe('vinte e um')
    expect(porExtenso(100)).toBe('cem')
    expect(porExtenso(120)).toBe('cento e vinte')
    expect(porExtenso(200)).toBe('duzentos')
    expect(porExtenso(999)).toBe('novecentos e noventa e nove')
    expect(porExtenso(30)).toBe('trinta')
  })
})

describe('datas', () => {
  it('por extenso e curta', () => {
    expect(dataPorExtenso('2026-12-04')).toBe('4 de dezembro de 2026')
    expect(dataCurta('2026-12-04')).toBe('04/12/2026')
  })
})

describe('cidadeDoEndereco', () => {
  it('extrai', () => {
    expect(cidadeDoEndereco('Rua X, 123 - Centro, São Paulo - SP')).toBe('São Paulo')
    expect(cidadeDoEndereco('Av. Brasil, 10, Campinas/SP, 13000-000')).toBe('Campinas')
    expect(cidadeDoEndereco('Rua sem cidade, 5')).toBeNull()
    expect(cidadeDoEndereco(null)).toBeNull()
    expect(cidadeDoEndereco('Rua X, 123 - Centro - São Paulo/SP')).toBe('São Paulo')
    expect(cidadeDoEndereco('Rua X, 123 - Centro - São Paulo - SP')).toBe('São Paulo')
    expect(cidadeDoEndereco('Rua X 123 - SP')).toBeNull()
    expect(cidadeDoEndereco('Rua 7 de Setembro, 45/SP')).toBeNull()
  })
})

describe('localEData', () => {
  it('com e sem cidade', () => {
    expect(localEData('São Paulo', '2026-12-04')).toBe('São Paulo, 4 de dezembro de 2026')
    expect(localEData(null, '2026-12-04')).toBe('4 de dezembro de 2026')
    expect(localEData('  ', '2026-12-04')).toBe('4 de dezembro de 2026')
  })
})

describe('horarioDaConsulta', () => {
  it('pega a primeira não cancelada', () => {
    const c = [
      { start_time: '2026-12-04T12:00:00Z', end_time: '2026-12-04T13:00:00Z', status: 'cancelled' },
      { start_time: '2026-12-04T17:00:00Z', end_time: '2026-12-04T18:30:00Z', status: 'scheduled' },
    ]
    expect(horarioDaConsulta(c, '2026-12-04')).toEqual({ inicio: '14:00', fim: '15:30' })
  })
  it('só cancelada/falta', () => {
    const c = [
      { start_time: '2026-12-04T12:00:00Z', end_time: '2026-12-04T13:00:00Z', status: 'cancelled' },
      { start_time: '2026-12-04T17:00:00Z', end_time: '2026-12-04T18:00:00Z', status: 'no_show' },
    ]
    expect(horarioDaConsulta(c, '2026-12-04')).toBeNull()
  })
  it('outro dia', () => {
    const c = [{ start_time: '2026-12-05T17:00:00Z', end_time: '2026-12-05T18:00:00Z', status: 'scheduled' }]
    expect(horarioDaConsulta(c, '2026-12-04')).toBeNull()
  })
  it('23:30 de SP conta no dia de SP', () => {
    const c = [{ start_time: '2026-12-05T02:30:00Z', end_time: '2026-12-05T03:30:00Z', status: 'scheduled' }]
    expect(horarioDaConsulta(c, '2026-12-04')).toEqual({ inicio: '23:30', fim: '00:30' })
  })
  it('ordena por início', () => {
    const c = [
      { start_time: '2026-12-04T19:00:00Z', end_time: '2026-12-04T20:00:00Z', status: 'scheduled' },
      { start_time: '2026-12-04T13:00:00Z', end_time: '2026-12-04T14:00:00Z', status: 'confirmed' },
    ]
    expect(horarioDaConsulta(c, '2026-12-04')?.inicio).toBe('10:00')
  })
})
