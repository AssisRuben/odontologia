import { describe, it, expect } from 'vitest'
import {
  acoesDaConsulta, naSaida, rotuloEtapa, patchDaAcao, patchDesfazer, minutosDesde, corEspera, textoHa,
  patchAoFinalizar, proximoPassoAoFinalizar, acaoDoParametroFinalizar, dataDoRetorno, diaMesDoRetorno,
} from '@/lib/agenda/fluxo'
import type { Appointment } from '@/types'

const f = '2026-12-03T15:00:00.000Z'
const agora = new Date('2026-12-03T15:20:00.000Z')

describe('acoesDaConsulta', () => {
  it('segue a etapa da consulta', () => {
    expect(acoesDaConsulta({ status: 'scheduled' })).toEqual({ principal: 'confirmar', outras: ['chegou', 'iniciar'] })
    expect(acoesDaConsulta({ status: 'confirmed' })).toEqual({ principal: 'chegou', outras: ['iniciar'] })
    expect(acoesDaConsulta({ status: 'waiting' })).toEqual({ principal: 'iniciar', outras: [] })
    expect(acoesDaConsulta({ status: 'in_progress' })).toEqual({ principal: 'finalizar', outras: [] })
    expect(acoesDaConsulta({ status: 'completed', finished_at: f })).toEqual({ principal: 'saida', outras: [] })
  })
  it('sem ação quando não há o que fazer', () => {
    const nada = { principal: null, outras: [] }
    expect(acoesDaConsulta({ status: 'completed', finished_at: null })).toEqual(nada)
    expect(acoesDaConsulta({ status: 'completed', finished_at: f, checked_out_at: f })).toEqual(nada)
    expect(acoesDaConsulta({ status: 'no_show' })).toEqual(nada)
    expect(acoesDaConsulta({ status: 'cancelled' })).toEqual(nada)
  })
})

describe('naSaida / rotuloEtapa', () => {
  it('concluída antiga (sem finished_at) não está na saída', () => {
    expect(naSaida({ status: 'completed', finished_at: null })).toBe(false)
  })
  it('na saída só até concluir a saída', () => {
    expect(naSaida({ status: 'completed', finished_at: f })).toBe(true)
    expect(naSaida({ status: 'completed', finished_at: f, checked_out_at: f })).toBe(false)
  })
  it('rótulos', () => {
    expect(rotuloEtapa({ status: 'completed', finished_at: f })).toBe('Na saída')
    expect(rotuloEtapa({ status: 'completed', finished_at: f, checked_out_at: f })).toBe('Concluído')
    expect(rotuloEtapa({ status: 'cancelled', cancelled_by: 'patient' })).toBe('Cancelado pelo paciente')
  })
})

describe('patchDaAcao', () => {
  it('cada ação', () => {
    expect(patchDaAcao('confirmar', agora)).toEqual({ status: 'confirmed' })
    expect(patchDaAcao('chegou', agora)).toEqual({ status: 'waiting' })
    expect(patchDaAcao('iniciar', agora)).toEqual({ status: 'in_progress' })
    expect(patchDaAcao('finalizar', agora)).toEqual({ status: 'completed', finished_at: agora.toISOString() })
    expect(patchDaAcao('saida', agora)).toEqual({ checked_out_at: agora.toISOString() })
  })
})

describe('patchDesfazer', () => {
  const antes = (o: Partial<Appointment>) => ({ status: 'scheduled', ...o }) as Appointment
  it('volta a situação e limpa o carimbo novo', () => {
    expect(patchDesfazer('chegou', antes({ status: 'confirmed' }))).toEqual({ status: 'confirmed', arrived_at: null })
    expect(patchDesfazer('iniciar', antes({ status: 'waiting' }))).toEqual({ status: 'waiting', started_at: null })
    expect(patchDesfazer('finalizar', antes({ status: 'in_progress' }))).toEqual({ status: 'in_progress', finished_at: null })
    expect(patchDesfazer('saida', antes({ status: 'completed' }))).toEqual({ checked_out_at: null })
    expect(patchDesfazer('confirmar', antes({}))).toEqual({ status: 'scheduled' })
  })
  it('não limpa carimbo que já existia antes', () => {
    expect(patchDesfazer('iniciar', antes({ status: 'in_progress', started_at: f }))).toEqual({ status: 'in_progress' })
    expect(patchDesfazer('chegou', antes({ status: 'waiting', arrived_at: f }))).toEqual({ status: 'waiting' })
    expect(patchDesfazer('finalizar', antes({ status: 'completed', finished_at: f }))).toEqual({ status: 'completed' })
    expect(patchDesfazer('saida', antes({ status: 'completed', checked_out_at: f }))).toEqual({})
  })
})

describe('minutosDesde / corEspera', () => {
  it('minutos', () => {
    expect(minutosDesde(null, agora)).toBeNull()
    expect(minutosDesde(undefined, agora)).toBeNull()
    expect(minutosDesde('2026-12-03T15:00:30.000Z', agora)).toBe(19)
    expect(minutosDesde(f, agora)).toBe(20)
  })
  it('cores', () => {
    expect(corEspera(null)).toBe('neutro')
    expect(corEspera(15)).toBe('neutro')
    expect(corEspera(16)).toBe('atencao')
    expect(corEspera(30)).toBe('atencao')
    expect(corEspera(31)).toBe('alerta')
  })
})

describe('textoHa', () => {
  it('formata a espera', () => {
    expect(textoHa(null)).toBe('—')
    expect(textoHa(0)).toBe('há 0 min')
    expect(textoHa(45)).toBe('há 45 min')
    expect(textoHa(60)).toBe('há 1 h')
    expect(textoHa(65)).toBe('há 1 h 5 min')
  })
})

describe('patchAoFinalizar', () => {
  it('sem finished_at: conclui e carimba', () => {
    expect(patchAoFinalizar({ status: 'in_progress', finished_at: null }, agora))
      .toEqual({ status: 'completed', finished_at: agora.toISOString() })
  })
  it('já finalizada antes: não carimba de novo', () => {
    expect(patchAoFinalizar({ status: 'completed', finished_at: f }, agora)).toBeNull()
    expect(patchAoFinalizar({ status: 'in_progress', finished_at: f }, agora)).toEqual({ status: 'completed' })
  })
})

describe('proximoPassoAoFinalizar', () => {
  it('pergunta a evolução só para quem escreve no prontuário e se ainda não há evolução', () => {
    expect(proximoPassoAoFinalizar({ temEvolucao: false, podeProntuario: true, podeFinanceiro: true })).toBe('perguntar_evolucao')
    expect(proximoPassoAoFinalizar({ temEvolucao: false, podeProntuario: true, podeFinanceiro: false })).toBe('perguntar_evolucao')
  })
  it('depois (ou sem pergunta): abre a saída para quem vê o Financeiro, senão só recarrega', () => {
    expect(proximoPassoAoFinalizar({ temEvolucao: true, podeProntuario: true, podeFinanceiro: true })).toBe('abrir_saida')
    expect(proximoPassoAoFinalizar({ temEvolucao: false, podeProntuario: false, podeFinanceiro: true })).toBe('abrir_saida')
    expect(proximoPassoAoFinalizar({ temEvolucao: true, podeProntuario: true, podeFinanceiro: false })).toBe('recarregar')
    expect(proximoPassoAoFinalizar({ temEvolucao: false, podeProntuario: false, podeFinanceiro: false })).toBe('recarregar')
  })
})

describe('acaoDoParametroFinalizar', () => {
  it('em atendimento: finaliza; na saída: abre a saída; outras situações: nada', () => {
    expect(acaoDoParametroFinalizar({ status: 'in_progress', finished_at: null, checked_out_at: null })).toBe('finalizar')
    expect(acaoDoParametroFinalizar({ status: 'completed', finished_at: f, checked_out_at: null })).toBe('saida')
    expect(acaoDoParametroFinalizar({ status: 'cancelled', finished_at: null, checked_out_at: null })).toBeNull()
    expect(acaoDoParametroFinalizar({ status: 'completed', finished_at: f, checked_out_at: f })).toBeNull()
  })
})

describe('retorno sugerido', () => {
  it('dataDoRetorno é a meia-noite local do dia', () => {
    const d = dataDoRetorno('2026-12-10')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 10, 0, 0])
  })
  it('diaMesDoRetorno mostra dd/mm', () => {
    expect(diaMesDoRetorno('2026-12-10')).toBe('10/12')
  })
})
