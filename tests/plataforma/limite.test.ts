import { describe, it, expect } from 'vitest'
import { mensagemLimiteDentistas } from '@/lib/plataforma/limite'

describe('mensagemLimiteDentistas', () => {
  it('usa o número do hint', () => {
    expect(mensagemLimiteDentistas({ message: 'LIMITE_PROFISSIONAIS', hint: 'O plano permite até 3 dentistas.' }))
      .toBe('Seu plano permite até 3 dentistas. Fale com o suporte para mudar de plano.')
  })
  it('sem número, mensagem genérica', () => {
    expect(mensagemLimiteDentistas({ message: 'LIMITE_PROFISSIONAIS' }))
      .toBe('Seu plano atingiu o limite de dentistas. Fale com o suporte para mudar de plano.')
  })
  it('outros erros não são limite', () => {
    expect(mensagemLimiteDentistas({ message: 'duplicate key' })).toBeNull()
  })
})
