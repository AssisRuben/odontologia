import { describe, it, expect } from 'vitest'
import { parseDataNascimento, situacaoDoLink } from '@/lib/portal/acesso'

describe('parseDataNascimento', () => {
  it.each(['05/03/1990', '5/3/1990', '05031990', '05-03-1990'])('aceita %s', (t) => {
    expect(parseDataNascimento(t)).toBe('1990-03-05')
  })
  it.each(['31/02/1990', '1990-03-05', '05/03/1890', ''])('rejeita %s', (t) => {
    expect(parseDataNascimento(t)).toBeNull()
  })
  it('rejeita amanhã e aceita hoje', () => {
    const agora = new Date(2026, 11, 4, 10, 0, 0)
    expect(parseDataNascimento('05/12/2026', agora)).toBeNull()
    expect(parseDataNascimento('04/12/2026', agora)).toBe('2026-12-04')
  })
})

describe('situacaoDoLink', () => {
  const agora = new Date('2026-12-04T12:00:00Z')
  const base = { revoked_at: null, blocked_at: null, locked_until: null }
  it('ok', () => expect(situacaoDoLink(base, agora)).toBe('ok'))
  it('revogado ganha de tudo', () => {
    expect(situacaoDoLink({ revoked_at: '2026-01-01T00:00:00Z', blocked_at: '2026-01-01T00:00:00Z', locked_until: '2027-01-01T00:00:00Z' }, agora)).toBe('revogado')
  })
  it('bloqueado', () => {
    expect(situacaoDoLink({ ...base, blocked_at: '2026-01-01T00:00:00Z', locked_until: '2027-01-01T00:00:00Z' }, agora)).toBe('bloqueado')
  })
  it('espera quando locked_until futuro', () => {
    expect(situacaoDoLink({ ...base, locked_until: '2026-12-04T12:10:00Z' }, agora)).toBe('espera')
  })
  it('ok quando locked_until passado', () => {
    expect(situacaoDoLink({ ...base, locked_until: '2026-12-04T11:00:00Z' }, agora)).toBe('ok')
  })
})
