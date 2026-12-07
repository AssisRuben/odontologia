import { describe, it, expect } from 'vitest'
import { assinarSessao, lerSessao, nomeCookie, SESSAO_DIAS } from '@/lib/portal/sessao'

const K = 'segredo-teste'
const agora = new Date('2026-12-04T12:00:00Z')
const s = { l: 'link-1', v: 1, e: agora.getTime() + 1000 * 60 }

describe('sessao', () => {
  it('constantes', () => {
    expect(nomeCookie()).toBe('portal_sessao')
    expect(SESSAO_DIAS).toBe(30)
  })
  it('ida e volta', () => {
    expect(lerSessao(assinarSessao(s, K), K, agora)).toEqual(s)
  })
  it('outro segredo -> null', () => {
    expect(lerSessao(assinarSessao(s, K), 'outro', agora)).toBeNull()
  })
  it('payload adulterado -> null', () => {
    const v = assinarSessao(s, K)
    const trocado = (v[0] === 'A' ? 'B' : 'A') + v.slice(1)
    expect(lerSessao(trocado, K, agora)).toBeNull()
  })
  it('vencida -> null', () => {
    const v = assinarSessao({ ...s, e: agora.getTime() - 1 }, K)
    expect(lerSessao(v, K, agora)).toBeNull()
  })
  it('undefined e lixo -> null', () => {
    expect(lerSessao(undefined, K, agora)).toBeNull()
    expect(lerSessao('lixo', K, agora)).toBeNull()
  })
})
