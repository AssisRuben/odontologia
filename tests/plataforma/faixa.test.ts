import { describe, it, expect } from 'vitest'
import { msAteFimDoSuporte, textoFaixa } from '@/lib/plataforma/faixa'

const agora = new Date('2026-12-01T15:00:00Z')
const base = { situacao: 'ativa' as const, trialEndsAt: null, somenteLeitura: false, isOwner: true }

describe('textoFaixa', () => {
  it('ativa não mostra faixa', () => {
    expect(textoFaixa(base, agora)).toBeNull()
  })
  it('teste com vários dias', () => {
    expect(textoFaixa({ ...base, situacao: 'em_teste', trialEndsAt: '2026-12-05' }, agora))
      .toEqual({ tom: 'info', texto: 'Teste grátis: faltam 4 dias.' })
  })
  it('teste com 1 dia', () => {
    expect(textoFaixa({ ...base, situacao: 'em_teste', trialEndsAt: '2026-12-02' }, agora))
      .toEqual({ tom: 'info', texto: 'Teste grátis: falta 1 dia.' })
  })
  it('último dia do teste', () => {
    expect(textoFaixa({ ...base, situacao: 'em_teste', trialEndsAt: '2026-12-01' }, agora))
      .toEqual({ tom: 'info', texto: 'Último dia do teste grátis.' })
  })
  it('teste aparece para quem não é dono', () => {
    expect(textoFaixa({ ...base, isOwner: false, situacao: 'em_teste', trialEndsAt: '2026-12-05' }, agora)?.tom).toBe('info')
  })
  it('teste vencido', () => {
    expect(textoFaixa({ ...base, situacao: 'em_teste', trialEndsAt: '2026-11-30', somenteLeitura: true }, agora))
      .toEqual({ tom: 'bloqueio', texto: 'O teste grátis terminou. O sistema está em modo somente leitura.' })
  })
  it('atrasada só para o dono', () => {
    expect(textoFaixa({ ...base, situacao: 'atrasada' }, agora))
      .toEqual({ tom: 'alerta', texto: 'Há uma mensalidade em atraso.' })
    expect(textoFaixa({ ...base, situacao: 'atrasada', isOwner: false }, agora)).toBeNull()
  })
  it('suspensa e cancelada', () => {
    expect(textoFaixa({ ...base, situacao: 'suspensa', somenteLeitura: true }, agora))
      .toEqual({ tom: 'bloqueio', texto: 'Conta suspensa. O sistema está em modo somente leitura; seus dados continuam disponíveis.' })
    expect(textoFaixa({ ...base, situacao: 'cancelada', somenteLeitura: true }, agora))
      .toEqual({ tom: 'bloqueio', texto: 'Conta cancelada. O sistema está em modo somente leitura; seus dados continuam disponíveis.' })
  })
})

describe('msAteFimDoSuporte', () => {
  const agoraMs = Date.parse('2026-12-01T15:00:00Z')
  it('tempo restante da sessão', () => {
    expect(msAteFimDoSuporte('2026-12-01T15:30:00Z', agoraMs)).toBe(30 * 60_000)
  })
  it('vencida ou data inválida: zero (encerrada)', () => {
    expect(msAteFimDoSuporte('2026-12-01T14:59:00Z', agoraMs)).toBe(0)
    expect(msAteFimDoSuporte('xyz', agoraMs)).toBe(0)
  })
})
