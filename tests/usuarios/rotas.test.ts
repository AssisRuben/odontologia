import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeAdmin, type Query } from '../fakeSupabase'
import type { Acesso } from '@/lib/auth/currentClinic'
import { acessoFalso } from '../acessoFalso'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

const CLINIC = '00000000-0000-4000-8000-0000000000c1'
const OUTRA = '00000000-0000-4000-8000-0000000000c2'
const R_DONO = '44444444-4444-4444-8444-000000000001'
const R_DENT = '44444444-4444-4444-8444-000000000002'
const R_RECEP = '44444444-4444-4444-8444-000000000003'
const R_OUTRA = '44444444-4444-4444-8444-000000000009'
const U_DONO = 'u-dono'
const V_DONO = '55555555-5555-4555-8555-000000000001'
const V_BIA = '55555555-5555-4555-8555-000000000002'
const P_ANA = '11111111-1111-4111-8111-000000000001'
const P_LIVRE = '11111111-1111-4111-8111-000000000002'
const P_OUTRA = '11111111-1111-4111-8111-000000000009'

type Linha = Record<string, unknown>
let db: Record<string, Linha[]>
let falhas: Record<string, { code?: string; message: string }>
let acessoAtual: Acesso
let seq = 0
const rpc = vi.fn()
const inviteUserByEmail = vi.fn()
const deleteUser = vi.fn()
const getUserById = vi.fn()
const resetPasswordForEmail = vi.fn()

const ok = (data: unknown) => ({ data, error: null })

/** Interpreta as chamadas gravadas pelo fakeAdmin sobre as tabelas em memória. */
function interpretar(q: Query) {
  const op = q.calls.find((c) => c[0] === 'insert' || c[0] === 'update' || c[0] === 'delete')
  const falha = falhas[`${q.table}:${op?.[0] ?? 'select'}`]
  if (falha) return { data: null, error: falha }
  const filtros = q.calls.filter((c) => c[0] === 'eq') as [string, string, unknown][]
  const casa = (r: Linha) => filtros.every(([, k, v]) => r[k] === v)
  const unico = q.calls.some((c) => c[0] === 'maybeSingle' || c[0] === 'single')
  const tabela = (db[q.table] ??= [])
  if (!op) {
    // Cópias: o banco de verdade não devolve objetos que mudam depois.
    const rows = tabela.filter(casa).map((r) => ({ ...r }))
    return ok(unico ? (rows[0] ?? null) : rows)
  }
  if (op[0] === 'insert') {
    const row = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`, ...(op[1] as Linha) }
    tabela.push(row)
    return ok(unico ? { ...row } : [{ ...row }])
  }
  const alvo = tabela.filter(casa)
  if (op[0] === 'update') alvo.forEach((r) => Object.assign(r, op[1] as Linha))
  else db[q.table] = tabela.filter((r) => !alvo.includes(r))
  return ok(null)
}

let queriesVistas: Query[] = []

vi.mock('@/lib/auth/currentClinic', () => ({ getAcesso: async () => acessoAtual }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    const f = fakeAdmin((q) => {
      queriesVistas.push(q)
      return interpretar(q)
    })
    return {
      ...f.admin,
      rpc,
      auth: { admin: { inviteUserByEmail, deleteUser, getUserById }, resetPasswordForEmail },
    }
  },
}))

import { GET as listarUsuarios, POST as convidar } from '@/app/api/usuarios/route'
import { PATCH as editarUsuario } from '@/app/api/usuarios/[id]/route'
import { POST as reenviar } from '@/app/api/usuarios/[id]/reenviar/route'
import { GET as listarCargos, POST as criarCargo } from '@/app/api/cargos/route'
import { PATCH as editarCargo, DELETE as apagarCargo } from '@/app/api/cargos/[id]/route'

const req = (method: string, body?: unknown) =>
  new Request('http://x', { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never

const eventos = (tipo?: string) => (db.clinic_events ?? []).filter((e) => !tipo || e.tipo === tipo)

describe('somente leitura e eventos', () => {
  const somenteLeitura = () => { acessoAtual = acessoFalso({ clinicId: CLINIC, userId: U_DONO, somenteLeitura: true }) }
  it('escritas de Dono com somenteLeitura → 403, sem gravar nada', async () => {
    somenteLeitura()
    const corpoConvite = { email: 'nova@exemplo.test', nome: 'Nova', cargoId: R_DENT }
    expect((await criarCargo(req('POST', { nome: 'Auxiliar', permissoes: {} }))).status).toBe(403)
    expect((await editarCargo(req('PATCH', { nome: 'X' }), ctx(R_DENT))).status).toBe(403)
    expect((await apagarCargo(req('DELETE'), ctx(R_DENT))).status).toBe(403)
    expect((await convidar(req('POST', corpoConvite))).status).toBe(403)
    expect((await editarUsuario(req('PATCH', { ativo: false }), ctx(V_BIA))).status).toBe(403)
    expect((await reenviar(req('POST'), ctx(V_BIA))).status).toBe(403)
    expect(eventos()).toEqual([])
    expect(db.clinic_roles).toHaveLength(4)
  })
  it('somenteLeitura ainda lista usuários e cargos', async () => {
    somenteLeitura()
    expect((await listarUsuarios()).status).toBe(200)
    expect((await listarCargos()).status).toBe(200)
  })
  it('POST /api/cargos grava cargo_criado', async () => {
    const r = await criarCargo(req('POST', { nome: 'Auxiliar', permissoes: {} }))
    const { id } = await r.json()
    expect(eventos('cargo_criado')).toEqual([
      expect.objectContaining({ clinic_id: CLINIC, quem_user_id: U_DONO, detalhe: { cargoId: id, nome: 'Auxiliar' } }),
    ])
  })
  it('PATCH e DELETE de cargo gravam cargo_alterado e cargo_apagado', async () => {
    await editarCargo(req('PATCH', { nome: 'Novo' }), ctx(R_DENT))
    await apagarCargo(req('DELETE'), ctx(R_DENT))
    expect(eventos('cargo_alterado')[0].detalhe).toMatchObject({ cargoId: R_DENT })
    expect(eventos('cargo_apagado')[0].detalhe).toMatchObject({ cargoId: R_DENT, nome: 'Novo' })
  })
  it('convite grava usuario_convidado; edição grava usuario_alterado', async () => {
    await convidar(req('POST', { email: 'nova@exemplo.test', nome: 'Nova', cargoId: R_DENT }))
    expect(eventos('usuario_convidado')[0].detalhe).toMatchObject({ email: 'nova@exemplo.test', cargoId: R_DENT, cargoNome: 'Dentista' })
    await editarUsuario(req('PATCH', { cargoId: R_DENT }), ctx(V_BIA))
    expect(eventos('usuario_alterado')[0].detalhe).toMatchObject({ vinculoId: V_BIA, cargoId: R_DENT })
  })
  it('falha ao gravar o evento não derruba a rota', async () => {
    falhas['clinic_events:insert'] = { code: 'XX000', message: 'falhou' }
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await criarCargo(req('POST', { nome: 'Auxiliar', permissoes: {} }))).status).toBe(201)
    erro.mockRestore()
  })
  it('suporte (roleId nulo) convidando o próprio login → 422', async () => {
    acessoAtual = acessoFalso({ clinicId: CLINIC, userId: U_DONO, roleId: null, roleName: 'Suporte' })
    login(U_DONO, true)
    db.platform_admins = []
    const r = await convidar(req('POST', { email: 'admin@exemplo.test', nome: 'Adm', cargoId: R_DENT }))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Este e-mail não pode ser convidado.' })
    expect(db.clinic_users.filter((v) => v.user_id === U_DONO)).toHaveLength(1)
  })
  it('e-mail de outro admin da plataforma → 422', async () => {
    db.platform_admins = [{ user_id: 'u-admin2', name: 'Adm' }]
    login('u-admin2', true)
    const r = await convidar(req('POST', { email: 'adm2@exemplo.test', nome: 'Adm', cargoId: R_DENT }))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Este e-mail não pode ser convidado.' })
    expect(vinculoDe('u-admin2')).toBeUndefined()
    expect(inviteUserByEmail).not.toHaveBeenCalled()
  })
})

const dent = CARGOS_PRONTOS[0].permissoes
const recep = CARGOS_PRONTOS[1].permissoes

beforeEach(() => {
  vi.stubEnv('APP_URL', 'https://app.exemplo.test')
  seq = 0
  queriesVistas = []
  falhas = {}
  acessoAtual = acessoFalso({ clinicId: CLINIC, userId: U_DONO, roleId: R_DONO })
  db = {
    clinic_roles: [
      { id: R_DONO, clinic_id: CLINIC, name: 'Dono', is_owner: true, permissions: {} },
      { id: R_DENT, clinic_id: CLINIC, name: 'Dentista', is_owner: false, permissions: dent },
      { id: R_RECEP, clinic_id: CLINIC, name: 'Recepcionista', is_owner: false, permissions: recep },
      { id: R_OUTRA, clinic_id: OUTRA, name: 'Dentista', is_owner: false, permissions: dent },
    ],
    clinic_users: [
      { id: V_DONO, clinic_id: CLINIC, user_id: U_DONO, role_id: R_DONO, name: 'Ana', active: true, professional_id: P_ANA, invited_at: null },
      { id: V_BIA, clinic_id: CLINIC, user_id: 'u-bia', role_id: R_RECEP, name: 'Bia', active: true, professional_id: null, invited_at: '2026-11-01T00:00:00Z' },
      { id: 'v-outra', clinic_id: OUTRA, user_id: 'u-outra', role_id: R_OUTRA, name: 'Caio', active: true, professional_id: null, invited_at: null },
    ],
    professionals: [
      { id: P_ANA, clinic_id: CLINIC, name: 'Ana', user_id: U_DONO },
      { id: P_LIVRE, clinic_id: CLINIC, name: 'Duda', user_id: null },
      { id: P_OUTRA, clinic_id: OUTRA, name: 'Caio', user_id: 'u-outra' },
    ],
  }
  rpc.mockReset().mockResolvedValue(ok([]))
  inviteUserByEmail.mockReset().mockResolvedValue({ data: { user: { id: 'u-novo' } }, error: null })
  deleteUser.mockReset().mockResolvedValue({ data: {}, error: null })
  getUserById.mockReset().mockImplementation(async (id: string) =>
    ok({ user: { id, email: `${id}@exemplo.test`, last_sign_in_at: id === 'u-bia' ? null : '2026-11-02T00:00:00Z' } }),
  )
  resetPasswordForEmail.mockReset().mockResolvedValue({ data: {}, error: null })
})
afterEach(() => vi.unstubAllEnvs())

const login = (id: string, confirmed: boolean) => rpc.mockResolvedValue(ok([{ id, confirmed }]))
const vinculoDe = (userId: string) => db.clinic_users.find((v) => v.user_id === userId)

describe('acesso', () => {
  it('Recepcionista em GET /api/usuarios → 403', async () => {
    acessoAtual = acessoFalso({ clinicId: CLINIC, isOwner: false, roleName: 'Recepcionista', permissoes: { ...recep } })
    const r = await listarUsuarios()
    expect(r.status).toBe(403)
  })
  it('Dono inativo → 403 em cargos', async () => {
    acessoAtual = acessoFalso({ clinicId: CLINIC, active: false })
    expect((await listarCargos()).status).toBe(403)
  })
})

describe('GET /api/usuarios', () => {
  it('lista com e-mail, cargo, profissional e convite pendente; só da clínica', async () => {
    const r = await listarUsuarios()
    expect(r.status).toBe(200)
    const { usuarios } = await r.json()
    expect(usuarios).toEqual([
      {
        id: V_DONO, userId: U_DONO, nome: 'Ana', email: 'u-dono@exemplo.test', cargoId: R_DONO, cargoNome: 'Dono',
        ehDono: true, ativo: true, profissionalId: P_ANA, profissionalNome: 'Ana', convitePendente: false,
      },
      {
        id: V_BIA, userId: 'u-bia', nome: 'Bia', email: 'u-bia@exemplo.test', cargoId: R_RECEP, cargoNome: 'Recepcionista',
        ehDono: false, ativo: true, profissionalId: null, profissionalNome: null, convitePendente: true,
      },
    ])
    for (const q of queriesVistas) expect(q.calls).toContainEqual(['eq', 'clinic_id', CLINIC])
  })
})

describe('POST /api/usuarios', () => {
  const corpo = { email: ' Nova@Exemplo.TEST ', nome: 'Nova', cargoId: R_DENT }

  it('convite novo: inviteUserByEmail com convite e /definir-senha → 201 convidado:true', async () => {
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(201)
    const body = await r.json()
    expect(body.convidado).toBe(true)
    expect(rpc).toHaveBeenCalledWith('auth_user_by_email_any', { p_email: 'nova@exemplo.test' })
    expect(inviteUserByEmail).toHaveBeenCalledTimes(1)
    const [email, opts] = inviteUserByEmail.mock.calls[0]
    expect(email).toBe('nova@exemplo.test')
    expect(opts.data.convite).toBe('true')
    expect(opts.data.name).toBe('Nova')
    expect(opts.redirectTo).toBe('https://app.exemplo.test/definir-senha')
    const v = vinculoDe('u-novo')!
    expect(v).toMatchObject({ id: body.id, clinic_id: CLINIC, role_id: R_DENT, name: 'Nova', professional_id: null })
    expect(typeof v.invited_at).toBe('string')
  })

  it('e-mail de outra clínica → 409 com a mensagem exata', async () => {
    login('u-outra', true)
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este e-mail já usa o sistema em outra clínica.' })
    expect(inviteUserByEmail).not.toHaveBeenCalled()
  })

  it('e-mail desta clínica (mesmo com convite pendente, não confirmado) → 409', async () => {
    login('u-bia', false)
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este e-mail já é usuário desta clínica.' })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(inviteUserByEmail).not.toHaveBeenCalled()
  })

  it('cadastro não confirmado de outra clínica → 409 e não apaga', async () => {
    login('u-outra', false)
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este e-mail já usa o sistema em outra clínica.' })
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('conta confirmada sem vínculo → 201 convidado:false, sem inviteUserByEmail', async () => {
    login('u-solto', true)
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(201)
    expect((await r.json()).convidado).toBe(false)
    expect(inviteUserByEmail).not.toHaveBeenCalled()
    expect(vinculoDe('u-solto')).toMatchObject({ clinic_id: CLINIC, role_id: R_DENT, invited_at: null })
  })

  it('pré-cadastro não confirmado sem vínculo → apaga o login e convida do zero', async () => {
    login('u-pre', false)
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(201)
    expect((await r.json()).convidado).toBe(true)
    expect(deleteUser).toHaveBeenCalledWith('u-pre')
    expect(deleteUser.mock.invocationCallOrder[0]).toBeLessThan(inviteUserByEmail.mock.invocationCallOrder[0])
    expect(vinculoDe('u-pre')).toBeUndefined()
    expect(vinculoDe('u-novo')).toBeDefined()
  })

  it('profissional já ligado a outro usuário → 409', async () => {
    const r = await convidar(req('POST', { ...corpo, profissionalId: P_ANA }))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este profissional já está ligado a outro usuário.' })
    expect(inviteUserByEmail).not.toHaveBeenCalled()
  })

  it('profissional ou cargo de outra clínica → 404 sem convidar', async () => {
    expect((await convidar(req('POST', { ...corpo, profissionalId: P_OUTRA }))).status).toBe(404)
    expect((await convidar(req('POST', { ...corpo, cargoId: R_OUTRA }))).status).toBe(404)
    expect(inviteUserByEmail).not.toHaveBeenCalled()
  })

  it('com profissional livre: liga o vínculo e professionals.user_id', async () => {
    const r = await convidar(req('POST', { ...corpo, profissionalId: P_LIVRE }))
    expect(r.status).toBe(201)
    expect(vinculoDe('u-novo')!.professional_id).toBe(P_LIVRE)
    expect(db.professionals.find((p) => p.id === P_LIVRE)!.user_id).toBe('u-novo')
  })

  it('vínculo falha depois do convite → apaga o login convidado', async () => {
    falhas['clinic_users:insert'] = { code: 'XX000', message: 'falhou' }
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(500)
    expect(deleteUser).toHaveBeenCalledWith('u-novo')
  })

  it('falha ao ligar o profissional depois do vínculo → apaga o login convidado', async () => {
    falhas['professionals:update'] = { code: 'XX000', message: 'falhou' }
    const r = await convidar(req('POST', { ...corpo, profissionalId: P_LIVRE }))
    expect(r.status).toBe(500)
    expect(deleteUser).toHaveBeenCalledWith('u-novo')
  })

  it('convite simultâneo devolve login já ligado → 409 e não apaga esse login', async () => {
    inviteUserByEmail.mockResolvedValue({ data: { user: { id: 'u-outra' } }, error: null })
    falhas['clinic_users:insert'] = { code: '23505', message: 'duplicate key value violates unique constraint "clinic_users_user_id_key"' }
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este e-mail já usa o sistema em outra clínica.' })
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('sem APP_URL → 500 sem enviar convite', async () => {
    vi.stubEnv('APP_URL', '')
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await convidar(req('POST', corpo))
    expect(r.status).toBe(500)
    expect(inviteUserByEmail).not.toHaveBeenCalled()
    expect(erro).toHaveBeenCalled()
    erro.mockRestore()
  })

  it('corpo inválido → 422', async () => {
    const r = await convidar(req('POST', { ...corpo, email: 'x' }))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'E-mail inválido.' })
  })
})

describe('PATCH /api/usuarios/[id]', () => {
  it('Dono alterando o próprio cargo → 422', async () => {
    const r = await editarUsuario(req('PATCH', { cargoId: R_DENT }), ctx(V_DONO))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Você não pode alterar o seu próprio acesso.' })
    expect(vinculoDe(U_DONO)!.role_id).toBe(R_DONO)
  })
  it('Dono se desativando → 422', async () => {
    const r = await editarUsuario(req('PATCH', { ativo: false }), ctx(V_DONO))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Você não pode alterar o seu próprio acesso.' })
  })
  it('erro ULTIMO_DONO do banco → 422 com a mensagem', async () => {
    vinculoDe('u-bia')!.role_id = R_DONO
    falhas['clinic_users:update'] = { code: 'P0001', message: 'ULTIMO_DONO' }
    const r = await editarUsuario(req('PATCH', { ativo: false }), ctx(V_BIA))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'A clínica precisa de pelo menos um Dono ativo.' })
  })
  it('profissional já ligado a outro usuário → 409', async () => {
    const r = await editarUsuario(req('PATCH', { profissionalId: P_ANA }), ctx(V_BIA))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Este profissional já está ligado a outro usuário.' })
  })
  it('muda cargo e liga profissional; professionals.user_id acompanha', async () => {
    const r = await editarUsuario(req('PATCH', { cargoId: R_DENT, profissionalId: P_LIVRE }), ctx(V_BIA))
    expect(r.status).toBe(200)
    expect(vinculoDe('u-bia')).toMatchObject({ role_id: R_DENT, professional_id: P_LIVRE })
    expect(db.professionals.find((p) => p.id === P_LIVRE)!.user_id).toBe('u-bia')
  })
  it('desligar o profissional limpa professionals.user_id', async () => {
    vinculoDe('u-bia')!.professional_id = P_LIVRE
    db.professionals.find((p) => p.id === P_LIVRE)!.user_id = 'u-bia'
    const r = await editarUsuario(req('PATCH', { profissionalId: null }), ctx(V_BIA))
    expect(r.status).toBe(200)
    expect(vinculoDe('u-bia')!.professional_id).toBeNull()
    expect(db.professionals.find((p) => p.id === P_LIVRE)!.user_id).toBeNull()
  })
  it('vínculo de outra clínica → 404; id inválido → 422', async () => {
    expect((await editarUsuario(req('PATCH', { ativo: false }), ctx('55555555-5555-4555-8555-000000000099'))).status).toBe(404)
    expect((await editarUsuario(req('PATCH', { ativo: false }), ctx('v-outra'))).status).toBe(422)
    expect(db.clinic_users.find((v) => v.id === 'v-outra')!.active).toBe(true)
  })
  it('cargo de outra clínica → 404', async () => {
    expect((await editarUsuario(req('PATCH', { cargoId: R_OUTRA }), ctx(V_BIA))).status).toBe(404)
  })
})

describe('POST /api/usuarios/[id]/reenviar', () => {
  it('convite pendente: chama inviteUserByEmail de novo', async () => {
    const r = await reenviar(req('POST'), ctx(V_BIA))
    expect(r.status).toBe(200)
    expect(inviteUserByEmail).toHaveBeenCalledWith('u-bia@exemplo.test', expect.objectContaining({ redirectTo: 'https://app.exemplo.test/definir-senha' }))
  })
  it('Supabase recusa por já existir → resetPasswordForEmail', async () => {
    inviteUserByEmail.mockResolvedValue({ data: { user: null }, error: { code: 'email_exists', status: 422, message: 'A user with this email address has already been registered' } })
    const r = await reenviar(req('POST'), ctx(V_BIA))
    expect(r.status).toBe(200)
    expect(resetPasswordForEmail).toHaveBeenCalledWith('u-bia@exemplo.test', { redirectTo: 'https://app.exemplo.test/definir-senha' })
  })
  it('convite pendente devolve o e-mail para o aviso', async () => {
    const r = await reenviar(req('POST'), ctx(V_BIA))
    expect(await r.json()).toEqual({ ok: true, email: 'u-bia@exemplo.test' })
    expect(resetPasswordForEmail).not.toHaveBeenCalled()
  })
  it('usuário que já entrou (ou abriu o link sem definir senha) → link de senha, sem convite', async () => {
    getUserById.mockImplementation(async (id: string) =>
      ok({ user: { id, email: `${id}@exemplo.test`, last_sign_in_at: '2026-11-03T00:00:00Z' } }),
    )
    const r = await reenviar(req('POST'), ctx(V_BIA))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, email: 'u-bia@exemplo.test' })
    expect(inviteUserByEmail).not.toHaveBeenCalled()
    expect(resetPasswordForEmail).toHaveBeenCalledWith('u-bia@exemplo.test', { redirectTo: 'https://app.exemplo.test/definir-senha' })
  })
  it('outro Dono que já entrou também recebe o link de senha', async () => {
    vinculoDe('u-bia')!.role_id = R_DONO
    getUserById.mockImplementation(async (id: string) =>
      ok({ user: { id, email: `${id}@exemplo.test`, last_sign_in_at: '2026-11-03T00:00:00Z' } }),
    )
    expect((await reenviar(req('POST'), ctx(V_BIA))).status).toBe(200)
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1)
  })
  it('o próprio Dono logado → 422 sem enviar nada', async () => {
    const r = await reenviar(req('POST'), ctx(V_DONO))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'Você não pode alterar o seu próprio acesso.' })
    expect(inviteUserByEmail).not.toHaveBeenCalled()
    expect(resetPasswordForEmail).not.toHaveBeenCalled()
  })
  it('vínculo de outra clínica → 404', async () => {
    const r = await reenviar(req('POST'), ctx('55555555-5555-4555-8555-000000000099'))
    expect(r.status).toBe(404)
    expect(resetPasswordForEmail).not.toHaveBeenCalled()
  })
})

describe('cargos', () => {
  it('GET lista com permissões completas e número de usuários', async () => {
    const { cargos } = await (await listarCargos()).json()
    expect(cargos.map((c: { nome: string; usuarios: number }) => [c.nome, c.usuarios])).toEqual([['Dono', 1], ['Dentista', 0], ['Recepcionista', 1]])
    expect(cargos[0].ehDono).toBe(true)
    expect(Object.values(cargos[0].permissoes).every((n) => n === 'write')).toBe(true)
  })
  it('POST cria cargo da clínica, não Dono', async () => {
    const r = await criarCargo(req('POST', { nome: 'Auxiliar', permissoes: { estoque: 'write' } }))
    expect(r.status).toBe(201)
    const { id } = await r.json()
    expect(db.clinic_roles.find((c) => c.id === id)).toMatchObject({ clinic_id: CLINIC, name: 'Auxiliar', is_owner: false })
  })
  it('nome repetido → 409', async () => {
    falhas['clinic_roles:insert'] = { code: '23505', message: 'duplicate key value violates unique constraint "clinic_roles_clinic_name_uidx"' }
    const r = await criarCargo(req('POST', { nome: 'dentista', permissoes: {} }))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Já existe um cargo com esse nome.' })
  })
  it('PATCH /api/cargos/<dono> → 422', async () => {
    const r = await editarCargo(req('PATCH', { nome: 'Chefe' }), ctx(R_DONO))
    expect(r.status).toBe(422)
    expect(await r.json()).toEqual({ error: 'O cargo Dono sempre tem acesso a tudo.' })
  })
  it('PATCH muda permissões de cargo da clínica', async () => {
    const r = await editarCargo(req('PATCH', { permissoes: { agenda: 'read' } }), ctx(R_DENT))
    expect(r.status).toBe(200)
    expect((db.clinic_roles.find((c) => c.id === R_DENT)!.permissions as Record<string, string>).prontuario).toBe('none')
  })
  it('DELETE de cargo com usuários → 409', async () => {
    const r = await apagarCargo(req('DELETE'), ctx(R_RECEP))
    expect(r.status).toBe(409)
    expect(await r.json()).toEqual({ error: 'Mude o cargo dos usuários antes de apagar.' })
    expect(db.clinic_roles.some((c) => c.id === R_RECEP)).toBe(true)
  })
  it('DELETE do Dono → 422; sem usuários → 200; de outra clínica → 404', async () => {
    expect((await apagarCargo(req('DELETE'), ctx(R_DONO))).status).toBe(422)
    expect((await apagarCargo(req('DELETE'), ctx(R_OUTRA))).status).toBe(404)
    expect((await apagarCargo(req('DELETE'), ctx(R_DENT))).status).toBe(200)
    expect(db.clinic_roles.some((c) => c.id === R_DENT)).toBe(false)
  })
})
