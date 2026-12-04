import { describe, it, expect, vi } from 'vitest'
import { fakeAdmin } from '../fakeSupabase'
import { registrarEvento } from '@/lib/plataforma/eventos'

const CLINIC = '00000000-0000-4000-8000-0000000000c1'

describe('registrarEvento', () => {
  it('insere em clinic_events com as colunas do banco', async () => {
    const { admin, queries } = fakeAdmin()
    await registrarEvento(admin, { clinicId: CLINIC, tipo: 'cargo_criado', quemUserId: 'u1', quemNome: 'Ana', detalhe: { cargoId: 'r1' } })
    expect(queries[0].table).toBe('clinic_events')
    expect(queries[0].calls[0]).toEqual(['insert', {
      clinic_id: CLINIC, tipo: 'cargo_criado', quem_user_id: 'u1', quem_nome: 'Ana', detalhe: { cargoId: 'r1' },
    }])
  })

  it('detalhe omitido vira objeto vazio', async () => {
    const { admin, queries } = fakeAdmin()
    await registrarEvento(admin, { clinicId: CLINIC, tipo: 'plano', quemUserId: null, quemNome: null })
    expect(queries[0].calls[0][1]).toMatchObject({ quem_user_id: null, quem_nome: null, detalhe: {} })
  })

  it('engole erro retornado pelo insert', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { message: 'falhou' } }))
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(registrarEvento(admin, { clinicId: CLINIC, tipo: 'plano', quemUserId: null, quemNome: null })).resolves.toBeUndefined()
    expect(erro).toHaveBeenCalled()
    erro.mockRestore()
  })

  it('engole exceção lançada', async () => {
    const { admin } = fakeAdmin(() => { throw new Error('rede') })
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(registrarEvento(admin, { clinicId: CLINIC, tipo: 'plano', quemUserId: null, quemNome: null })).resolves.toBeUndefined()
    erro.mockRestore()
  })
})
