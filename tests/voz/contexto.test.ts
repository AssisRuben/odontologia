import { describe, it, expect } from 'vitest'
import { idadeDe, montarContexto, pacienteDaRota, urlDoAbrir } from '@/lib/voz/contexto'
import type { AlvoVoz } from '@/store/vozStore'

const UUID = '3f1c2a4e-1b2c-4d5e-8f90-123456789abc'

function alvo(o: Partial<AlvoVoz> = {}): AlvoVoz {
  return {
    tipo: 'anamnese', pacienteId: 'p1',
    sujo: () => true, precisaOrganizar: () => false,
    ditar: () => {}, organizar: async () => ({ ok: true }), salvar: async () => ({ ok: true }), cancelar: () => {},
    ...o,
  }
}

describe('idadeDe', () => {
  const hoje = new Date(2026, 11, 3, 10) // 03/12/2026, horário local
  it('anos completos até hoje', () => {
    expect(idadeDe('1990-12-03', hoje)).toBe(36)
    expect(idadeDe('1990-12-04', hoje)).toBe(35)
    expect(idadeDe('1990-01-15', hoje)).toBe(36)
  })
  it('aceita data com horário', () => {
    expect(idadeDe('1990-12-04T00:00:00', hoje)).toBe(35)
  })
  it('sem data ou inválida → null', () => {
    expect(idadeDe(null, hoje)).toBeNull()
    expect(idadeDe(undefined, hoje)).toBeNull()
    expect(idadeDe('', hoje)).toBeNull()
    expect(idadeDe('abc', hoje)).toBeNull()
    expect(idadeDe('1990-13-40', hoje)).toBeNull()
  })
  it('data futura → null', () => {
    expect(idadeDe('2030-01-01', hoje)).toBeNull()
  })
})

describe('pacienteDaRota', () => {
  it('id da ficha do paciente', () => {
    expect(pacienteDaRota(`/pacientes/${UUID}`)).toBe(UUID)
    expect(pacienteDaRota(`/pacientes/${UUID}/`)).toBe(UUID)
  })
  it('outras rotas → null', () => {
    expect(pacienteDaRota('/pacientes')).toBeNull()
    expect(pacienteDaRota('/agenda')).toBeNull()
    expect(pacienteDaRota('/pacientes/novo')).toBeNull()
    expect(pacienteDaRota(`/pacientes/${UUID}/outra`)).toBeNull()
    expect(pacienteDaRota(null)).toBeNull()
  })
})

describe('montarContexto', () => {
  const base = { agora: 5, alvo: null, pacienteNaTela: null, professionalId: null, professionalName: null, dentistas: [], pendencias: [] }

  it('sem alvo nem dentista', () => {
    expect(montarContexto(base)).toEqual({
      agora: 5, tela: null, pacienteNaTela: null, dentistaDoUsuario: null, dentistas: [], pendenciaRetorno: null,
    })
  })
  it('tela a partir do alvo, lendo sujo e precisaOrganizar na hora', () => {
    const c = montarContexto({ ...base, alvo: alvo({ tipo: 'evolucao', pacienteId: 'p9', sujo: () => false, precisaOrganizar: () => true }) })
    expect(c.tela).toEqual({ tipo: 'evolucao', pacienteId: 'p9', sujo: false, precisaOrganizar: true })
  })
  it('dentista do usuário a partir da clínica', () => {
    const c = montarContexto({ ...base, professionalId: 'd1', professionalName: 'Dra. Ana' })
    expect(c.dentistaDoUsuario).toEqual({ id: 'd1', nome: 'Dra. Ana' })
  })
  it('dentista do usuário sem nome usa o da lista; sem id → null', () => {
    const dentistas = [{ id: 'd1', nome: 'Dra. Ana' }]
    expect(montarContexto({ ...base, professionalId: 'd1', dentistas }).dentistaDoUsuario).toEqual({ id: 'd1', nome: 'Dra. Ana' })
    expect(montarContexto({ ...base, professionalName: 'Dra. Ana', dentistas }).dentistaDoUsuario).toBeNull()
  })
  it('repassa paciente na tela e dentistas', () => {
    const p = { id: 'p1', nome: 'Maria', idade: 30 }
    const dentistas = [{ id: 'd1', nome: 'Ana' }]
    const c = montarContexto({ ...base, pacienteNaTela: p, dentistas })
    expect(c.pacienteNaTela).toBe(p)
    expect(c.dentistas).toBe(dentistas)
  })
  it('pendência de retorno vem das pendências da evolução', () => {
    const pendencias = { pacienteId: 'p1', pacienteNome: 'Maria', baixas: ['t1'], retorno: { data: '2027-06-01', motivo: 'limpeza', professionalId: 'd1' } }
    expect(montarContexto({ ...base, pendencias: [pendencias] }).pendenciaRetorno).toEqual({
      paciente: { id: 'p1', nome: 'Maria', idade: null }, dataAlvo: '2027-06-01', dentistaId: 'd1', motivo: 'limpeza',
    })
    expect(montarContexto({ ...base, pendencias: [{ ...pendencias, retorno: null }] }).pendenciaRetorno).toBeNull()
  })
  it('várias pendências: prefere a do paciente na tela; senão a mais recente com retorno', () => {
    const maria = { pacienteId: 'p1', pacienteNome: 'Maria', baixas: [], retorno: { data: '2027-06-01', motivo: 'limpeza', professionalId: 'd1' } }
    const joao = { pacienteId: 'p2', pacienteNome: 'João', baixas: [], retorno: { data: '2027-07-01', motivo: 'canal', professionalId: 'd2' } }
    const ze = { pacienteId: 'p3', pacienteNome: 'Zé', baixas: ['t1'], retorno: null }
    const pendencias = [maria, joao, ze]
    expect(montarContexto({ ...base, pendencias }).pendenciaRetorno?.paciente.id).toBe('p2')
    expect(montarContexto({ ...base, pendencias, pacienteNaTela: { id: 'p1', nome: 'Maria', idade: 30 } }).pendenciaRetorno?.paciente.id).toBe('p1')
    // Paciente na tela sem retorno pendente: cai na mais recente com retorno.
    expect(montarContexto({ ...base, pendencias, pacienteNaTela: { id: 'p3', nome: 'Zé', idade: 30 } }).pendenciaRetorno?.paciente.id).toBe('p2')
  })
})

describe('urlDoAbrir', () => {
  const paciente = { id: 'p1', nome: 'Maria', idade: null }
  it('ficha', () => {
    expect(urlDoAbrir({ tipo: 'abrir', paciente, destino: 'ficha', modelo: null, dentistaId: null })).toBe('/pacientes/p1')
  })
  it('anamnese com e sem modelo', () => {
    expect(urlDoAbrir({ tipo: 'abrir', paciente, destino: 'anamnese', modelo: null, dentistaId: null }))
      .toBe('/pacientes/p1?aba=anamneses&voz=anamnese')
    expect(urlDoAbrir({ tipo: 'abrir', paciente, destino: 'anamnese', modelo: 'Infantil & cia', dentistaId: null }))
      .toBe('/pacientes/p1?aba=anamneses&voz=anamnese&modelo=Infantil+%26+cia')
  })
  it('evolução com o dentista', () => {
    expect(urlDoAbrir({ tipo: 'abrir', paciente, destino: 'evolucao', modelo: null, dentistaId: 'd1' }))
      .toBe('/pacientes/p1?aba=evolucoes&voz=evolucao&prof=d1')
  })
})
