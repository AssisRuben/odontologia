import { describe, expect, it } from 'vitest'
import { exibirCpfCnpj, exibirTelefone, mascaraCnpj, mascaraCpf, mascaraCpfCnpj, mascaraTelefone, soDigitos } from '@/lib/mascaras'

describe('soDigitos', () => {
  it('tira tudo que não é número', () => {
    expect(soDigitos('(85) 98686-4204')).toBe('85986864204')
    expect(soDigitos('013.041.173-67')).toBe('01304117367')
  })

  it('vazio, nulo e indefinido viram texto vazio', () => {
    expect(soDigitos('')).toBe('')
    expect(soDigitos(null)).toBe('')
    expect(soDigitos(undefined)).toBe('')
  })
})

describe('mascaraCpf', () => {
  it('formata o CPF completo', () => {
    expect(mascaraCpf('01304117367')).toBe('013.041.173-67')
  })

  it('formata aos poucos, enquanto a pessoa digita', () => {
    expect(mascaraCpf('0')).toBe('0')
    expect(mascaraCpf('013')).toBe('013')
    expect(mascaraCpf('0130')).toBe('013.0')
    expect(mascaraCpf('0130411')).toBe('013.041.1')
    expect(mascaraCpf('0130411736')).toBe('013.041.173-6')
  })

  it('ignora o que passa de 11 dígitos e o que não é número', () => {
    expect(mascaraCpf('013041173679999')).toBe('013.041.173-67')
    expect(mascaraCpf('013.041.173-67')).toBe('013.041.173-67')
    expect(mascaraCpf('abc')).toBe('')
  })
})

describe('mascaraCnpj', () => {
  it('formata o CNPJ completo', () => {
    expect(mascaraCnpj('12345678000190')).toBe('12.345.678/0001-90')
  })

  it('formata aos poucos', () => {
    expect(mascaraCnpj('12')).toBe('12')
    expect(mascaraCnpj('123')).toBe('12.3')
    expect(mascaraCnpj('123456')).toBe('12.345.6')
    expect(mascaraCnpj('123456789')).toBe('12.345.678/9')
    expect(mascaraCnpj('1234567800019')).toBe('12.345.678/0001-9')
  })

  it('ignora o que passa de 14 dígitos', () => {
    expect(mascaraCnpj('123456780001909')).toBe('12.345.678/0001-90')
  })
})

describe('mascaraCpfCnpj', () => {
  it('até 11 dígitos é CPF', () => {
    expect(mascaraCpfCnpj('01304117367')).toBe('013.041.173-67')
  })

  it('a partir de 12 dígitos é CNPJ', () => {
    expect(mascaraCpfCnpj('013041173670')).toBe('01.304.117/3670')
    expect(mascaraCpfCnpj('12345678000190')).toBe('12.345.678/0001-90')
  })
})

describe('mascaraTelefone', () => {
  it('celular com 11 dígitos', () => {
    expect(mascaraTelefone('85986864204')).toBe('(85) 98686-4204')
  })

  it('fixo com 10 dígitos', () => {
    expect(mascaraTelefone('8532221100')).toBe('(85) 3222-1100')
  })

  it('formata aos poucos', () => {
    expect(mascaraTelefone('8')).toBe('(8')
    expect(mascaraTelefone('85')).toBe('(85')
    expect(mascaraTelefone('859')).toBe('(85) 9')
    expect(mascaraTelefone('859868')).toBe('(85) 9868')
    expect(mascaraTelefone('8598686')).toBe('(85) 9868-6')
  })

  it('tira o 55 do país quando vem colado com ele', () => {
    expect(mascaraTelefone('+55 85 98686-4204')).toBe('(85) 98686-4204')
    expect(mascaraTelefone('5585986864204')).toBe('(85) 98686-4204')
  })

  it('ignora o que passa de 11 dígitos e aceita o número já formatado', () => {
    expect(mascaraTelefone('859868642049')).toBe('(85) 98686-4204')
    expect(mascaraTelefone('(85) 98686-4204')).toBe('(85) 98686-4204')
  })

  it('vazio fica vazio', () => {
    expect(mascaraTelefone('')).toBe('')
    expect(mascaraTelefone(null)).toBe('')
  })
})

describe('exibirTelefone', () => {
  it('formata o número completo, com ou sem o 55', () => {
    expect(exibirTelefone('85986864204')).toBe('(85) 98686-4204')
    expect(exibirTelefone('8532221100')).toBe('(85) 3222-1100')
    expect(exibirTelefone('5585986864204')).toBe('(85) 98686-4204')
  })

  it('número incompleto ou com texto aparece como foi gravado', () => {
    expect(exibirTelefone('3222-1100')).toBe('3222-1100')
    expect(exibirTelefone('(11) 3333-4444 ramal 2')).toBe('(11) 3333-4444 ramal 2')
  })

  it('vazio fica vazio', () => {
    expect(exibirTelefone(null)).toBe('')
    expect(exibirTelefone('  ')).toBe('')
  })
})

describe('exibirCpfCnpj', () => {
  it('formata CPF com 11 dígitos e CNPJ com 14', () => {
    expect(exibirCpfCnpj('01304117367')).toBe('013.041.173-67')
    expect(exibirCpfCnpj('12345678000190')).toBe('12.345.678/0001-90')
  })

  it('outro tamanho aparece como foi gravado', () => {
    expect(exibirCpfCnpj('1234')).toBe('1234')
    expect(exibirCpfCnpj(null)).toBe('')
  })
})
