import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

let acessoAtual: Acesso
const organize = vi.fn()
const recordUsage = vi.fn()
const getAiForClinic = vi.fn()
const getStored = vi.fn()

const admin = {
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { messaging_config: null }, error: null }) }) }),
  }),
}

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin }))
vi.mock('@/lib/ia/repo', () => ({
  createAiDeps: () => ({ getStored: (...a: unknown[]) => getStored(...a) }),
  recordUsage: (...a: unknown[]) => recordUsage(...a),
}))
vi.mock('@/lib/ia/conexao', () => ({ getAiForClinic: (...a: unknown[]) => getAiForClinic(...a) }))

import { POST } from '@/app/api/ia/comando/route'
import { NO_KEY_ERROR } from '@/lib/ia/erros'

const req = (body: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) }) as never
const [, recepcionista] = CARGOS_PRONTOS

beforeEach(() => {
  acessoAtual = acessoFalso()
  organize.mockReset()
  recordUsage.mockReset().mockResolvedValue(undefined)
  getAiForClinic.mockReset().mockResolvedValue({ model: 'm', client: { organize } })
  getStored.mockReset().mockResolvedValue({ api_key: 'k', api_key_last4: '1234', model_tier: 'economico', voice_commands: true })
})

describe('/api/ia/comando', () => {
  it('Recepcionista sem prontuário → 403', async () => {
    acessoAtual = acessoFalso({ isOwner: false, roleName: 'Recepcionista', permissoes: { ...recepcionista.permissoes } })
    expect((await POST(req({ texto: 'abrir Ana' }))).status).toBe(403)
    expect(organize).not.toHaveBeenCalled()
  })
  it('texto inválido → 422', async () => {
    expect((await POST(req({ texto: ' ' }))).status).toBe(422)
  })
  it('clínica com comando de voz desligado → 403 sem chamar a IA', async () => {
    getStored.mockResolvedValue({ api_key: 'k', api_key_last4: '1234', model_tier: 'economico', voice_commands: false })
    const r = await POST(req({ texto: 'abrir Ana' }))
    expect(r.status).toBe(403)
    expect(await r.json()).toEqual({ error: 'Comando de voz desativado na clínica' })
    expect(organize).not.toHaveBeenCalled()
    expect(recordUsage).not.toHaveBeenCalled()
  })
  it('sem chave de IA → NO_KEY_ERROR', async () => {
    getStored.mockResolvedValue(null)
    getAiForClinic.mockResolvedValue(null)
    const r = await POST(req({ texto: 'abrir Ana' }))
    expect(r.status).toBe(NO_KEY_ERROR.status)
    expect(await r.json()).toEqual({ error: NO_KEY_ERROR.error })
  })
  it('feliz → 200 com dataAlvo calculado e uso registrado', async () => {
    organize.mockResolvedValue({
      inputTokens: 10, outputTokens: 5,
      data: { acao: 'agendar_retorno', paciente: ' Ana ', modelo: null, dentista: null, prazo: { quantidade: 1, unidade: 'dias' }, data: null, periodo: null },
    })
    const r = await POST(req({ texto: 'retorno da Ana amanhã' }))
    expect(r.status).toBe(200)
    const b = await r.json()
    expect(b).toMatchObject({ acao: 'agendar_retorno', paciente: 'Ana', periodo: null })
    expect(b.dataAlvo).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(organize.mock.calls[0][0].user).toMatch(/^Hoje: \d{4}-\d{2}-\d{2} \(/)
    expect(recordUsage).toHaveBeenCalledWith(admin, expect.any(String), expect.any(String),
      expect.objectContaining({ kind: 'comando', ok: true, input_tokens: 10, output_tokens: 5 }))
  })
  it('falha da IA registra ok:false e vira erro', async () => {
    organize.mockRejectedValue(new Error('boom'))
    const r = await POST(req({ texto: 'abrir Ana' }))
    expect(r.status).toBe(500)
    expect(recordUsage).toHaveBeenCalledWith(admin, expect.any(String), expect.any(String),
      expect.objectContaining({ kind: 'comando', ok: false }))
  })
})
