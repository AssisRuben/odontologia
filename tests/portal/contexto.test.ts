import { describe, it, expect } from 'vitest'
import { abrirSessao } from '@/lib/portal/contexto'
import { assinarSessao } from '@/lib/portal/sessao'
import { TEXTO_ESPERA, TEXTO_BLOQUEADO, TEXTO_INDISPONIVEL } from '@/lib/portal/acesso'
import { TOKEN, SEGREDO, linkFalso, depsFalsas } from './fakeDeps'

const agora = new Date('2026-12-04T12:00:00Z')
const cookie = (l: string, v = 1, segredo = SEGREDO) => assinarSessao({ l, v, e: agora.getTime() + 1e9 }, segredo)

describe('abrirSessao', () => {
  it('sem segredo, ou com segredo curto, fica indisponível', async () => {
    const { deps } = depsFalsas(linkFalso())
    expect((await abrirSessao(TOKEN, undefined, agora, deps, undefined)).kind).toBe('indisponivel')
    expect((await abrirSessao(TOKEN, undefined, agora, deps, 'curto')).kind).toBe('indisponivel')
  })
  it('token inválido, inexistente ou revogado fica indisponível', async () => {
    const { deps } = depsFalsas(linkFalso())
    expect((await abrirSessao('abc', undefined, agora, deps, SEGREDO)).kind).toBe('indisponivel')
    const nulo = depsFalsas(null)
    expect((await abrirSessao(TOKEN, undefined, agora, nulo.deps, SEGREDO)).kind).toBe('indisponivel')
    const rev = depsFalsas(linkFalso({ revoked_at: '2026-12-01T00:00:00Z' }))
    expect((await abrirSessao(TOKEN, cookie('link-1'), agora, rev.deps, SEGREDO)).kind).toBe('indisponivel')
  })
  it('portal desligado ou módulo fora do plano fica indisponível', async () => {
    const off = depsFalsas(linkFalso({}, { portal_config: { enabled: false, booking_enabled: false, tipos_liberados: [], horas_minimas_alterar: 24 } }))
    expect(await abrirSessao(TOKEN, undefined, agora, off.deps, SEGREDO)).toEqual({ kind: 'indisponivel', texto: TEXTO_INDISPONIVEL })
    const plano = depsFalsas(linkFalso({}, { modulo_liberado: false }))
    expect((await abrirSessao(TOKEN, undefined, agora, plano.deps, SEGREDO)).kind).toBe('indisponivel')
  })
  it('sem cookie pede acesso, com aviso de espera ou bloqueio', async () => {
    const ok = depsFalsas(linkFalso())
    expect(await abrirSessao(TOKEN, undefined, agora, ok.deps, SEGREDO)).toEqual({ kind: 'acesso', primeiroNome: 'Maria', clinica: 'Clínica Sorriso', aviso: null })
    const esp = depsFalsas(linkFalso({ locked_until: '2026-12-04T12:10:00Z' }))
    expect(await abrirSessao(TOKEN, undefined, agora, esp.deps, SEGREDO)).toMatchObject({ kind: 'acesso', aviso: TEXTO_ESPERA })
    const blo = depsFalsas(linkFalso({ blocked_at: '2026-12-04T11:00:00Z' }))
    expect(await abrirSessao(TOKEN, undefined, agora, blo.deps, SEGREDO)).toMatchObject({ kind: 'acesso', aviso: TEXTO_BLOQUEADO })
  })
  it('cookie válido do link abre a sessão', async () => {
    const { deps } = depsFalsas(linkFalso())
    const r = await abrirSessao(TOKEN, cookie('link-1'), agora, deps, SEGREDO)
    expect(r).toMatchObject({ kind: 'sessao', sessao: { linkId: 'link-1', clinicId: 'cli-1', patientId: 'pac-1', primeiroNome: 'Maria', somenteLeitura: false } })
  })
  it('cookie de outro link, versão antiga ou assinatura de outro segredo não valem', async () => {
    const { deps } = depsFalsas(linkFalso({ id: 'link-filho' }))
    expect((await abrirSessao(TOKEN, cookie('link-mae'), agora, deps, SEGREDO)).kind).toBe('acesso')
    const v2 = depsFalsas(linkFalso({ session_version: 2 }))
    expect((await abrirSessao(TOKEN, cookie('link-1', 1), agora, v2.deps, SEGREDO)).kind).toBe('acesso')
    const ok = depsFalsas(linkFalso())
    expect((await abrirSessao(TOKEN, cookie('link-1', 1, 'x'.repeat(40)), agora, ok.deps, SEGREDO)).kind).toBe('acesso')
  })
  it('clínica suspensa abre somente leitura', async () => {
    const { deps } = depsFalsas(linkFalso({}, { status: 'suspensa' }))
    const r = await abrirSessao(TOKEN, cookie('link-1'), agora, deps, SEGREDO)
    expect(r).toMatchObject({ kind: 'sessao', sessao: { somenteLeitura: true } })
  })
  it('link bloqueado não abre sessão nem com cookie válido', async () => {
    const { deps } = depsFalsas(linkFalso({ blocked_at: '2026-12-04T11:00:00Z' }))
    expect(await abrirSessao(TOKEN, cookie('link-1'), agora, deps, SEGREDO)).toMatchObject({ kind: 'acesso', aviso: TEXTO_BLOQUEADO })
  })
  it('link em espera mantém o cookie válido funcionando', async () => {
    const { deps } = depsFalsas(linkFalso({ locked_until: '2026-12-04T12:10:00Z' }))
    expect((await abrirSessao(TOKEN, cookie('link-1'), agora, deps, SEGREDO)).kind).toBe('sessao')
  })
})
