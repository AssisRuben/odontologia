import { describe, expect, it, vi } from 'vitest'
import { clinicaBloqueadaNoBanco } from '@/lib/plataforma/bloqueio'
import { fakeAdmin } from '../fakeSupabase'

const agora = new Date('2026-12-01T15:00:00Z')

describe('clinicaBloqueadaNoBanco', () => {
  it('suspensa bloqueia; ativa não', async () => {
    const a = fakeAdmin(() => ({ data: { status: 'suspensa', trial_ends_at: null }, error: null }))
    expect(await clinicaBloqueadaNoBanco(a.admin, 'c1', agora)).toBe(true)
    const b = fakeAdmin(() => ({ data: { status: 'ativa', trial_ends_at: null }, error: null }))
    expect(await clinicaBloqueadaNoBanco(b.admin, 'c1', agora)).toBe(false)
  })

  it('teste vencido bloqueia', async () => {
    const a = fakeAdmin(() => ({ data: { status: 'em_teste', trial_ends_at: '2026-11-30' }, error: null }))
    expect(await clinicaBloqueadaNoBanco(a.admin, 'c1', agora)).toBe(true)
  })

  it('erro de leitura devolve false e registra log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const a = fakeAdmin(() => ({ data: null, error: { message: 'falhou' } }))
    expect(await clinicaBloqueadaNoBanco(a.admin, 'c1', agora)).toBe(false)
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })

  it('clínica não encontrada devolve false', async () => {
    const a = fakeAdmin(() => ({ data: null, error: null }))
    expect(await clinicaBloqueadaNoBanco(a.admin, 'c1', agora)).toBe(false)
  })
})
