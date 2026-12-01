import { describe, it, expect, vi } from 'vitest'
import { entrarComo, sairDeSuporte } from '@/lib/plataforma/suporte'

const agora = new Date('2026-12-01T12:00:00.000Z')

function mkDeps(existe = true) {
  const ordem: string[] = []
  const deps = {
    clinicaExiste: vi.fn(async () => existe),
    encerrarSessoesAtivas: vi.fn(async () => { ordem.push('encerrar'); return { clinicIds: [] as string[] } }),
    criarSessao: vi.fn(async () => { ordem.push('criar'); return 'sess-1' }),
    registrar: vi.fn(async (r: { clinicId: string; acao: string }) => { void r; ordem.push('registrar') }),
  }
  return { deps, ordem }
}

describe('entrarComo', () => {
  it('clínica inexistente: 404 e nada gravado', async () => {
    const { deps } = mkDeps(false)
    expect(await entrarComo(deps, 'adm', 'cli', agora)).toEqual({ ok: false, status: 404 })
    expect(deps.encerrarSessoesAtivas).not.toHaveBeenCalled()
    expect(deps.criarSessao).not.toHaveBeenCalled()
    expect(deps.registrar).not.toHaveBeenCalled()
  })
  it('encerra antes de criar, expira em 2 h e registra a entrada na clínica alvo', async () => {
    const { deps, ordem } = mkDeps()
    expect(await entrarComo(deps, 'adm', 'cli', agora)).toEqual({ ok: true, sessionId: 'sess-1' })
    expect(ordem).toEqual(['encerrar', 'criar', 'registrar'])
    expect(deps.criarSessao).toHaveBeenCalledWith({ adminId: 'adm', clinicId: 'cli', startedAt: agora.toISOString(), expiresAt: '2026-12-01T14:00:00.000Z' })
    expect(deps.registrar).toHaveBeenCalledWith(expect.objectContaining({ clinicId: 'cli', acao: 'suporte.entrar' }))
  })
  it('com sessão aberta em outra clínica: registra a saída dela antes da entrada', async () => {
    const { deps, ordem } = mkDeps()
    deps.encerrarSessoesAtivas.mockImplementation(async () => { ordem.push('encerrar'); return { clinicIds: ['antiga'] } })
    await entrarComo(deps, 'adm', 'nova', agora)
    expect(ordem).toEqual(['encerrar', 'registrar', 'criar', 'registrar'])
    expect(deps.registrar.mock.calls.map((c) => [c[0].clinicId, c[0].acao])).toEqual([['antiga', 'suporte.sair'], ['nova', 'suporte.entrar']])
  })
})

describe('sairDeSuporte', () => {
  it('encerra e registra a saída de cada sessão', async () => {
    const deps = { encerrarSessoesAtivas: vi.fn(async () => ({ clinicIds: ['a', 'b'] })), registrar: vi.fn(async (r: { clinicId: string; acao: string }) => { void r }) }
    await sairDeSuporte(deps, 'adm', agora)
    expect(deps.encerrarSessoesAtivas).toHaveBeenCalledWith('adm', agora.toISOString())
    expect(deps.registrar.mock.calls.map((c) => [c[0].clinicId, c[0].acao])).toEqual([['a', 'suporte.sair'], ['b', 'suporte.sair']])
  })
  it('sem sessão: não registra', async () => {
    const deps = { encerrarSessoesAtivas: vi.fn(async () => ({ clinicIds: [] as string[] })), registrar: vi.fn(async (r: { clinicId: string; acao: string }) => { void r }) }
    await sairDeSuporte(deps, 'adm', agora)
    expect(deps.registrar).not.toHaveBeenCalled()
  })
})
