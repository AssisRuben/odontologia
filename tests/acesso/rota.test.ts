import { describe, it, expect, vi, beforeEach } from 'vitest'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

const getAcesso = vi.fn()
vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: () => getAcesso() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

import { withClinic } from '@/lib/ia/rotas'
import { exigirAcesso, mensagemDeRecusa, permitido } from '@/lib/acesso/rota'
import type { Exigencia } from '@/lib/acesso/rota'

const cargo = (nome: string) => CARGOS_PRONTOS.find((c) => c.nome === nome)!.permissoes
const recep = () => acessoFalso({ isOwner: false, roleName: 'Recepcionista', permissoes: cargo('Recepcionista') })
const dent = () => acessoFalso({ isOwner: false, roleName: 'Dentista', permissoes: cargo('Dentista') })
const MSG = { error: 'Sem permissão para este módulo.' }

beforeEach(() => getAcesso.mockReset())

const casos: [string, () => ReturnType<typeof acessoFalso> | null, Exigencia, number][] = [
  ['recepcionista le financeiro', recep, { modulo: 'financeiro', nivel: 'read' }, 200],
  ['dentista sem financeiro', dent, { modulo: 'financeiro', nivel: 'read' }, 403],
  ['dentista so le convenios', dent, { modulo: 'convenios', nivel: 'write' }, 403],
  ['dono exigido, recepcionista', recep, { dono: true }, 403],
  ['dono exigido, dono', () => acessoFalso(), { dono: true }, 200],
  ['dono inativo', () => acessoFalso({ active: false }), { modulo: 'agenda', nivel: 'read' }, 403],
  ['sem acesso', () => null, { modulo: 'agenda', nivel: 'read' }, 401],
]

describe('withClinic', () => {
  it.each(casos)('%s', async (_n, quem, exige, status) => {
    getAcesso.mockResolvedValue(quem())
    const run = vi.fn(async () => ({ status: 200, body: { ok: true } }))
    const res = await withClinic('t', exige, run)
    expect(res.status).toBe(status)
    expect(run).toHaveBeenCalledTimes(status === 200 ? 1 : 0)
    if (status === 403) expect(await res.json()).toEqual(MSG)
  })

  it('entrega o acesso ao run', async () => {
    getAcesso.mockResolvedValue(acessoFalso())
    let visto: unknown
    await withClinic('t', { modulo: 'agenda', nivel: 'read' }, async (ctx) => {
      visto = ctx.acesso.clinicId
      return { status: 200, body: {} }
    })
    expect(visto).toBe('00000000-0000-4000-8000-0000000000c1')
  })
})

describe('permitido: somente leitura e Dono', () => {
  const tudoRead = Object.fromEntries(Object.keys(acessoFalso().permissoes).map((m) => [m, 'read'])) as ReturnType<typeof acessoFalso>['permissoes']
  it('somente leitura recusa {dono, write}, aceita {dono} e {dono, read}', () => {
    const a = acessoFalso({ somenteLeitura: true })
    expect(permitido(a, { dono: true, nivel: 'write' })).toBe(false)
    expect(permitido(a, { dono: true })).toBe(true)
    expect(permitido(a, { dono: true, nivel: 'read' })).toBe(true)
    expect(permitido(acessoFalso(), { dono: true, nivel: 'write' })).toBe(true)
  })
  it('Dono sem write no módulo não escreve (sem atalho)', () => {
    const a = acessoFalso({ isOwner: true, permissoes: tudoRead })
    expect(permitido(a, { modulo: 'agenda', nivel: 'write' })).toBe(false)
    expect(permitido(a, { modulo: 'agenda', nivel: 'read' })).toBe(true)
  })
})

describe('exigirAcesso', () => {
  it.each(casos)('%s', async (_n, quem, exige, status) => {
    getAcesso.mockResolvedValue(quem())
    const r = await exigirAcesso(exige)
    if (status === 200) expect(r.ok).toBe(true)
    else {
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.response.status).toBe(status)
    }
  })
})

describe('recusa por modo somente leitura', () => {
  const LEITURA = { error: 'A clínica está em modo somente leitura.' }
  const tudoRead = Object.fromEntries(Object.keys(acessoFalso().permissoes).map((m) => [m, 'read'])) as ReturnType<typeof acessoFalso>['permissoes']
  const bloqueada = () => acessoFalso({ somenteLeitura: true, permissoes: tudoRead })

  it('mensagemDeRecusa: somente leitura só quando a escrita é que foi barrada pela situação', () => {
    expect(mensagemDeRecusa(bloqueada(), { modulo: 'agenda', nivel: 'write' })).toBe(LEITURA.error)
    expect(mensagemDeRecusa(bloqueada(), { dono: true, nivel: 'write' })).toBe(LEITURA.error)
    // sem leitura no módulo, ou sem ser Dono, ou inativo: mensagem genérica
    const semEstoque = acessoFalso({ somenteLeitura: true, permissoes: { ...tudoRead, estoque: 'none' } })
    expect(mensagemDeRecusa(semEstoque, { modulo: 'estoque', nivel: 'write' })).toBe(MSG.error)
    expect(mensagemDeRecusa(acessoFalso({ somenteLeitura: true, isOwner: false, permissoes: tudoRead }), { dono: true, nivel: 'write' })).toBe(MSG.error)
    expect(mensagemDeRecusa(acessoFalso({ somenteLeitura: true, active: false, permissoes: tudoRead }), { modulo: 'agenda', nivel: 'write' })).toBe(MSG.error)
    // clínica liberada: genérica
    expect(mensagemDeRecusa(acessoFalso({ permissoes: tudoRead }), { modulo: 'agenda', nivel: 'write' })).toBe(MSG.error)
  })

  it('withClinic responde 403 com a mensagem de somente leitura', async () => {
    getAcesso.mockResolvedValue(bloqueada())
    const res = await withClinic('t', { modulo: 'agenda', nivel: 'write' }, vi.fn())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual(LEITURA)
  })

  it('exigirAcesso responde 403 com a mensagem de somente leitura', async () => {
    getAcesso.mockResolvedValue(bloqueada())
    const r = await exigirAcesso({ dono: true, nivel: 'write' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.response.status).toBe(403)
      expect(await r.response.json()).toEqual(LEITURA)
    }
  })

  it('exigirAcesso mantém a mensagem genérica nas outras recusas', async () => {
    getAcesso.mockResolvedValue(dent())
    const r = await exigirAcesso({ modulo: 'financeiro', nivel: 'read' })
    if (!r.ok) expect(await r.response.json()).toEqual(MSG)
  })
})
