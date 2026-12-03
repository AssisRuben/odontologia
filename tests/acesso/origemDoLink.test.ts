import { describe, it, expect } from 'vitest'
import { origemDoLink } from '@/lib/auth/origemDoLink'

describe('origemDoLink', () => {
  it('reconhece code, token, erro e ausencia de link', () => {
    expect(origemDoLink('?code=abc', '')).toBe('code')
    expect(origemDoLink('', '#access_token=a&refresh_token=b&type=invite')).toBe('token')
    expect(origemDoLink('', '#error=access_denied&error_code=otp_expired')).toBe('erro')
    expect(origemDoLink('?error_description=expired', '')).toBe('erro')
    expect(origemDoLink('', '')).toBe('nenhum')
    expect(origemDoLink('', '#access_token=a')).toBe('nenhum')
  })
  it('erro vence code/token', () => {
    expect(origemDoLink('?code=abc&error=x', '')).toBe('erro')
  })
})
