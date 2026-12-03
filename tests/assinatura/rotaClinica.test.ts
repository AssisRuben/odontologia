import { beforeEach, describe, expect, it, vi } from 'vitest'
import { acessoFalso } from '../acessoFalso'
import { fakeAdmin, type Query } from '../fakeSupabase'

const getAcesso = vi.fn()
const banco = vi.hoisted(() => ({ admin: {} as unknown }))
vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: () => getAcesso() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => banco.admin }))

const deps = {
  carregar: vi.fn(),
  cobrancas: vi.fn(),
  salvar: vi.fn(),
  evento: vi.fn(),
  auditoria: vi.fn(),
  asaas: vi.fn(),
  marcarAusentesExcluidas: vi.fn(),
}
vi.mock('@/lib/assinatura/repo', () => ({ createCobrancaDeps: () => deps }))

import { GET, PATCH } from '@/app/api/assinatura/route'
import { POST } from '@/app/api/assinatura/cancelar/route'

const clinica = (over: Record<string, unknown> = {}) => ({
  id: 'c1', nome: 'Clínica Teste', status: 'ativa', trialEndsAt: null, cancelAt: null, manualSuspension: false,
  forma: 'pix_boleto', assinaturaId: null, plano: { id: 'p1', nome: 'Básico', precoCentavos: 9900 }, ...over,
})
const cob = (n: number, over: Record<string, unknown> = {}) => ({
  asaasId: `pay_${n}`, vencimento: `2026-${String(n).padStart(2, '0')}-10`, valorCentavos: 9900, status: 'RECEIVED',
  link: `https://www.asaas.com/i/${n}`, pagaEm: null, excluida: false, ...over,
})
const patch = (body: unknown) => PATCH(new Request('http://x/api/assinatura', { method: 'PATCH', body: JSON.stringify(body) }))

let consultas: Query[] = []
beforeEach(() => {
  const f = fakeAdmin((q) => (q.table === 'platform_admins' ? { data: { name: 'Ana Suporte' }, error: null } : { data: null, error: null }))
  banco.admin = f.admin
  consultas = f.queries
  getAcesso.mockReset()
  Object.values(deps).forEach((f) => f.mockReset())
  deps.cobrancas.mockResolvedValue([])
  getAcesso.mockResolvedValue(acessoFalso())
})

describe('GET /api/assinatura', () => {
  it('não Dono → 403', async () => {
    getAcesso.mockResolvedValue(acessoFalso({ isOwner: false, roleName: 'Recepcionista' }))
    expect((await GET()).status).toBe(403)
    expect(deps.carregar).not.toHaveBeenCalled()
  })

  it('Dono de clínica suspensa abre (sem mensagem de somente leitura)', async () => {
    getAcesso.mockResolvedValue(acessoFalso({ somenteLeitura: true, situacao: 'suspensa' }))
    deps.carregar.mockResolvedValue(clinica({ status: 'suspensa', assinaturaId: 'sub_1' }))
    deps.cobrancas.mockResolvedValue([cob(1, { status: 'OVERDUE' })])
    const r = await GET()
    expect(r.status).toBe(200)
    const b = await r.json()
    expect(b.situacao).toBe('suspensa')
    expect(b.plano).toEqual({ nome: 'Básico', precoCentavos: 9900 })
    expect(b.emAberto).toEqual({ vencimento: '2026-01-10', valorCentavos: 9900, link: 'https://www.asaas.com/i/1' })
  })

  it('12 mais recentes, sem excluídas, links só https', async () => {
    deps.carregar.mockResolvedValue(clinica())
    const lista = Array.from({ length: 12 }, (_, i) => cob(i + 1))
    deps.cobrancas.mockResolvedValue([...lista, cob(13, { excluida: true }), cob(0, { vencimento: '2025-12-10', link: 'http://inseguro.exemplo.com/x' })])
    const b = await (await GET()).json()
    expect(b.cobrancas).toHaveLength(12)
    expect(b.cobrancas[0].vencimento).toBe('2026-12-10')
    expect(b.cobrancas.some((c: { vencimento: string }) => c.vencimento === '2025-12-10')).toBe(false)
    expect(b.emAberto).toBeNull()
  })

  it('link http da fatura em aberto vira null', async () => {
    deps.carregar.mockResolvedValue(clinica())
    deps.cobrancas.mockResolvedValue([cob(1, { status: 'PENDING', link: 'http://inseguro.exemplo.com/x' })])
    expect((await (await GET()).json()).emAberto.link).toBeNull()
  })
})

describe('PATCH /api/assinatura', () => {
  it('não Dono → 403', async () => {
    getAcesso.mockResolvedValue(acessoFalso({ isOwner: false }))
    expect((await patch({ forma: 'cartao' })).status).toBe(403)
  })

  it('forma inválida → 422', async () => {
    const r = await patch({ forma: 'dinheiro' })
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Forma de pagamento inválida.' })
  })

  it('Dono de clínica suspensa troca a forma', async () => {
    getAcesso.mockResolvedValue(acessoFalso({ somenteLeitura: true, situacao: 'suspensa' }))
    deps.carregar.mockResolvedValue(clinica({ status: 'suspensa', forma: 'pix_boleto' }))
    const r = await patch({ forma: 'cartao' })
    expect(r.status).toBe(200)
    expect(deps.salvar).toHaveBeenCalledWith('00000000-0000-4000-8000-0000000000c1', { billing_method: 'cartao' })
  })
})

describe('sessão de suporte: o Admin fica registrado como autor', () => {
  const SUPORTE = { userId: 'adm-9', roleId: null, roleName: 'Suporte', suporte: { expiresAt: '2999-01-01T00:00:00Z' } }
  const CID = '00000000-0000-4000-8000-0000000000c1'

  it('PATCH em suporte: evento e auditoria com o id e o nome do Admin', async () => {
    getAcesso.mockResolvedValue(acessoFalso(SUPORTE))
    deps.carregar.mockResolvedValue(clinica({ forma: 'pix_boleto' }))
    expect((await patch({ forma: 'cartao' })).status).toBe(200)
    const quem = { adminUserId: 'adm-9', nome: 'Ana Suporte' }
    expect(deps.evento).toHaveBeenCalledWith(CID, 'cobranca', quem, { acao: 'forma', de: 'pix_boleto', para: 'cartao' })
    expect(deps.auditoria).toHaveBeenCalledWith(quem, CID, 'cobranca.forma', { de: 'pix_boleto', para: 'cartao' })
    expect(consultas.find((q) => q.table === 'platform_admins')?.calls).toContainEqual(['eq', 'user_id', 'adm-9'])
  })

  it('POST cancelar em suporte: auditado com o Admin', async () => {
    getAcesso.mockResolvedValue(acessoFalso(SUPORTE))
    deps.carregar.mockResolvedValue(clinica({ status: 'em_teste' }))
    expect((await POST()).status).toBe(200)
    expect(deps.auditoria).toHaveBeenCalledWith({ adminUserId: 'adm-9', nome: 'Ana Suporte' }, CID, 'cobranca.cancelar', { cancelaEm: null })
  })

  it('fora do suporte: a própria clínica (sem Admin), sem consultar platform_admins', async () => {
    deps.carregar.mockResolvedValue(clinica({ forma: 'pix_boleto' }))
    expect((await patch({ forma: 'cartao' })).status).toBe(200)
    expect(deps.auditoria).toHaveBeenCalledWith({ adminUserId: null, nome: null }, CID, 'cobranca.forma', expect.anything())
    expect(consultas.some((q) => q.table === 'platform_admins')).toBe(false)
  })
})

describe('POST /api/assinatura/cancelar', () => {
  it('não Dono → 403', async () => {
    getAcesso.mockResolvedValue(acessoFalso({ isOwner: false }))
    expect((await POST()).status).toBe(403)
  })

  it('cancela em teste na hora e uma segunda vez dá 409', async () => {
    deps.carregar.mockResolvedValueOnce(clinica({ status: 'em_teste' }))
    const r = await POST()
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, cancelaEm: null })
    deps.carregar.mockResolvedValueOnce(clinica({ status: 'cancelada' }))
    expect((await POST()).status).toBe(409)
  })

  it('com período pago, devolve a data', async () => {
    deps.carregar.mockResolvedValue(clinica())
    deps.cobrancas.mockResolvedValue([cob(1, { vencimento: '2999-01-10', status: 'RECEIVED' })])
    const b = await (await POST()).json()
    expect(b.ok).toBe(true)
    expect(b.cancelaEm).toBe('2999-02-09')
  })

  it('cancelamento já agendado → 409', async () => {
    deps.carregar.mockResolvedValue(clinica({ cancelAt: '2999-02-09' }))
    expect((await POST()).status).toBe(409)
  })
})
