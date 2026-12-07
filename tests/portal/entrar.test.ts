import { describe, it, expect } from 'vitest'
import { entrar } from '@/lib/portal/contexto'
import { lerSessao } from '@/lib/portal/sessao'
import { TEXTO_BLOQUEADO, TEXTO_DATA_ERRADA, TEXTO_DATA_FORMATO, TEXTO_ESPERA, TEXTO_INDISPONIVEL } from '@/lib/portal/acesso'
import { TOKEN, SEGREDO, linkFalso, depsFalsas } from './fakeDeps'

const agora = new Date('2026-12-04T12:00:00Z')

describe('entrar', () => {
  it('formato ruim dá 422 e não conta tentativa', async () => {
    const { deps } = depsFalsas(linkFalso())
    expect(await entrar(TOKEN, '31/02/1990', agora, deps, SEGREDO)).toEqual({ status: 422, error: TEXTO_DATA_FORMATO })
    expect(deps.registrarErro).not.toHaveBeenCalled()
  })
  it('link inexistente ou portal fora do ar dá 404', async () => {
    expect((await entrar(TOKEN, '15/02/1990', agora, depsFalsas(null).deps, SEGREDO)).status).toBe(404)
    expect((await entrar('abc', '15/02/1990', agora, depsFalsas(linkFalso()).deps, SEGREDO)).status).toBe(404)
    const off = depsFalsas(linkFalso({}, { modulo_liberado: false }))
    expect(await entrar(TOKEN, '15/02/1990', agora, off.deps, SEGREDO)).toEqual({ status: 404, error: TEXTO_INDISPONIVEL })
  })
  it('segredo curto recusa com indisponível', async () => {
    const { deps } = depsFalsas(linkFalso())
    expect(await entrar(TOKEN, '15/02/1990', agora, deps, 'curto')).toMatchObject({ status: 404, error: TEXTO_INDISPONIVEL })
  })
  it('em espera e bloqueado recusam antes de comparar a data', async () => {
    const esp = depsFalsas(linkFalso({ locked_until: '2026-12-04T12:10:00Z' }))
    expect(await entrar(TOKEN, '15/02/1990', agora, esp.deps, SEGREDO)).toEqual({ status: 403, error: TEXTO_ESPERA })
    expect(esp.deps.registrarAcerto).not.toHaveBeenCalled()
    expect(esp.deps.registrarErro).not.toHaveBeenCalled()
    const blo = depsFalsas(linkFalso({ blocked_at: '2026-12-04T11:00:00Z' }))
    expect(await entrar(TOKEN, '01/01/2000', agora, blo.deps, SEGREDO)).toEqual({ status: 403, error: TEXTO_BLOQUEADO })
    expect(blo.deps.registrarErro).not.toHaveBeenCalled()
    expect(blo.deps.registrarAcerto).not.toHaveBeenCalled()
  })
  it('paciente sem data de nascimento dá 403 indisponível', async () => {
    const { deps } = depsFalsas(linkFalso({ birthdate: null }))
    expect(await entrar(TOKEN, '15/02/1990', agora, deps, SEGREDO)).toEqual({ status: 403, error: TEXTO_INDISPONIVEL })
  })
  it('data errada conta erro e registra evento', async () => {
    const { deps, eventos } = depsFalsas(linkFalso())
    expect(await entrar(TOKEN, '16/02/1990', agora, deps, SEGREDO)).toEqual({ status: 401, error: TEXTO_DATA_ERRADA })
    expect(deps.registrarErro).toHaveBeenCalledTimes(1)
    expect(eventos.map((e) => e.kind)).toEqual(['acesso_erro'])
  })
  it('erro que bloqueia ou põe em espera registra travado e devolve o texto da trava', async () => {
    const b = depsFalsas(linkFalso(), 'bloqueado')
    expect(await entrar(TOKEN, '16/02/1990', agora, b.deps, SEGREDO)).toEqual({ status: 403, error: TEXTO_BLOQUEADO })
    expect(b.eventos.map((e) => e.kind)).toEqual(['acesso_erro', 'travado'])
    const e = depsFalsas(linkFalso(), 'espera')
    expect(await entrar(TOKEN, '16/02/1990', agora, e.deps, SEGREDO)).toEqual({ status: 403, error: TEXTO_ESPERA })
    expect(e.eventos.map((x) => x.kind)).toEqual(['acesso_erro', 'travado'])
  })
  it('data certa limpa tentativas e devolve cookie do link', async () => {
    const { deps, eventos } = depsFalsas(linkFalso())
    const r = await entrar(TOKEN, '15/02/1990', agora, deps, SEGREDO)
    expect(r.status).toBe(200)
    if (r.status !== 200) return
    expect(deps.registrarAcerto).toHaveBeenCalledTimes(1)
    expect(eventos.map((e) => e.kind)).toEqual(['acesso_ok'])
    const s = lerSessao(r.cookie, SEGREDO, agora)
    expect(s).toMatchObject({ l: 'link-1', v: 1 })
    expect(s!.e).toBe(agora.getTime() + 30 * 86_400_000)
  })
  it('acerto que o banco recusa (travou no meio) dá 403, sem cookie e sem acesso_ok', async () => {
    for (const [estado, texto] of [['espera', TEXTO_ESPERA], ['bloqueado', TEXTO_BLOQUEADO]] as const) {
      const { deps, eventos } = depsFalsas(linkFalso(), 'ok', estado)
      expect(await entrar(TOKEN, '15/02/1990', agora, deps, SEGREDO)).toEqual({ status: 403, error: texto })
      expect(eventos).toEqual([])
    }
  })
})
