import { describe, expect, it } from 'vitest'
import { comandoLocal, normalizarFala, separarAtivacao } from '@/lib/voz/texto'

describe('normalizarFala', () => {
  it('minúsculas, sem acento, sem pontuação, espaços únicos', () => {
    expect(normalizarFala('  OK,  Dental!  Opção   3. ')).toBe('ok dental opcao 3')
  })
})

describe('separarAtivacao', () => {
  it('separa antes e depois da ativação', () => {
    expect(separarAtivacao('OK, Dental. Agendar retorno da Ana')).toEqual({ antes: '', ativou: true, depois: 'Agendar retorno da Ana' })
    expect(separarAtivacao('toma losartana ok dental salvar')).toEqual({ antes: 'toma losartana', ativou: true, depois: 'salvar' })
    expect(separarAtivacao('Okay Dental')).toEqual({ antes: '', ativou: true, depois: '' })
  })
  it('aceita variantes', () => {
    expect(separarAtivacao('o que dental salvar').ativou).toBe(true)
    expect(separarAtivacao('oque dental salvar').ativou).toBe(true)
    expect(separarAtivacao('ok dentau salvar').depois).toBe('salvar')
  })
  it('não ativa sem a frase inteira', () => {
    expect(separarAtivacao('o dentista chegou').ativou).toBe(false)
    expect(separarAtivacao('ok dentalmente').ativou).toBe(false)
  })
  it('só a primeira ocorrência conta', () => {
    expect(separarAtivacao('ok dental a ok dental b').depois).toBe('a ok dental b')
  })
})

describe('comandoLocal', () => {
  it('números', () => {
    expect(comandoLocal('Dois.')).toEqual({ tipo: 'numero', n: 2 })
    expect(comandoLocal('opção 3')).toEqual({ tipo: 'numero', n: 3 })
  })
  it('confirmar, negar, salvar, cancelar, parar', () => {
    expect(comandoLocal('Confirma')).toEqual({ tipo: 'confirmar' })
    expect(comandoLocal('não')).toEqual({ tipo: 'negar' })
    expect(comandoLocal('salve')).toEqual({ tipo: 'salvar' })
    expect(comandoLocal('descartar')).toEqual({ tipo: 'cancelar' })
    expect(comandoLocal('parar de ouvir')).toEqual({ tipo: 'parar' })
  })
  it('trocar modelo', () => {
    expect(comandoLocal('usar modelo infantil')).toEqual({ tipo: 'trocarModelo', nome: 'infantil' })
    expect(comandoLocal('trocar para o modelo adulto')).toEqual({ tipo: 'trocarModelo', nome: 'adulto' })
  })
  it('qualquer outra coisa é null', () => {
    expect(comandoLocal('não, não salvei o remédio')).toBeNull()
    expect(comandoLocal('dois comprimidos por dia')).toBeNull()
  })
})

describe('comandoLocal com comAtivacao: false', () => {
  it('"sim"/"pode" não confirmam sem ativação; confirma/negar/número sim', () => {
    expect(comandoLocal('Sim.', { comAtivacao: false })).toBeNull()
    expect(comandoLocal('pode', { comAtivacao: false })).toBeNull()
    expect(comandoLocal('confirma', { comAtivacao: false })).toEqual({ tipo: 'confirmar' })
    expect(comandoLocal('não', { comAtivacao: false })).toEqual({ tipo: 'negar' })
    expect(comandoLocal('dois', { comAtivacao: false })).toEqual({ tipo: 'numero', n: 2 })
    expect(comandoLocal('sim', { comAtivacao: true })).toEqual({ tipo: 'confirmar' })
  })
})
