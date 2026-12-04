// Usuários (clinic_users) e cargos (clinic_roles) da clínica, com service role.
// Toda leitura e escrita de tabela filtra por clinic_id; as chamadas de auth.admin ficam aqui também.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Permissoes } from '@/lib/acesso/modulos'

/** Erro com resposta pronta (status + mensagem) para as rotas. */
export class FalhaUsuarios extends Error {
  constructor(readonly status: number, readonly error: string) {
    super(error)
  }
}

export const MSG = {
  JA_DESTA: 'Este e-mail já é usuário desta clínica.',
  JA_OUTRA: 'Este e-mail já usa o sistema em outra clínica.',
  PROF_LIGADO: 'Este profissional já está ligado a outro usuário.',
  PROPRIO: 'Você não pode alterar o seu próprio acesso.',
  ULTIMO_DONO: 'A clínica precisa de pelo menos um Dono ativo.',
  CARGO_DONO: 'O cargo Dono sempre tem acesso a tudo.',
  CARGO_NOME: 'Já existe um cargo com esse nome.',
  CARGO_EM_USO: 'Mude o cargo dos usuários antes de apagar.',
} as const

type Erro = { code?: string; message: string }

function lancar(error: Erro): never {
  throw { code: error.code, message: error.message }
}

/** Erros conhecidos de clinic_users (trava do último Dono e índices únicos). */
function erroVinculo(error: Erro): never {
  if (error.message?.includes('ULTIMO_DONO')) throw new FalhaUsuarios(422, MSG.ULTIMO_DONO)
  if (error.code === '23505' && error.message?.includes('professional')) throw new FalhaUsuarios(409, MSG.PROF_LIGADO)
  if (error.code === '23505' && error.message?.includes('user_id')) throw new FalhaUsuarios(409, MSG.JA_OUTRA)
  lancar(error)
}

export type Vinculo = {
  id: string
  clinic_id: string
  user_id: string
  name: string | null
  role_id: string
  active: boolean
  professional_id: string | null
  invited_at: string | null
}
export type CargoLinha = { id: string; name: string; is_owner: boolean; permissions: Partial<Permissoes> | null }

const VINCULO = 'id, clinic_id, user_id, name, role_id, active, professional_id, invited_at'
const CARGO = 'id, name, is_owner, permissions'

export function createUsuariosRepo(admin: SupabaseClient) {
  return {
    // ── Vínculos ───────────────────────────────────────────
    async vinculos(clinicId: string): Promise<Vinculo[]> {
      const { data, error } = await admin.from('clinic_users').select(VINCULO).eq('clinic_id', clinicId).order('created_at')
      if (error) lancar(error)
      return (data ?? []) as Vinculo[]
    },
    async vinculo(clinicId: string, id: string): Promise<Vinculo | null> {
      const { data, error } = await admin.from('clinic_users').select(VINCULO).eq('clinic_id', clinicId).eq('id', id).maybeSingle()
      if (error) lancar(error)
      return data as Vinculo | null
    },
    /** Vínculo do login em qualquer clínica (user_id é único). */
    async vinculoDoLogin(userId: string): Promise<{ id: string; clinic_id: string } | null> {
      const { data, error } = await admin.from('clinic_users').select('id, clinic_id').eq('user_id', userId).maybeSingle()
      if (error) lancar(error)
      return data as { id: string; clinic_id: string } | null
    },
    /** Quem está ligado ao profissional (o profissional já foi conferido como da clínica). */
    async vinculoDoProfissional(clinicId: string, professionalId: string): Promise<{ id: string } | null> {
      const { data, error } = await admin
        .from('clinic_users')
        .select('id')
        .eq('clinic_id', clinicId)
        .eq('professional_id', professionalId)
        .maybeSingle()
      if (error) lancar(error)
      return data as { id: string } | null
    },
    async criarVinculo(v: Omit<Vinculo, 'id' | 'active'>): Promise<string> {
      const { data, error } = await admin.from('clinic_users').insert(v).select('id').single()
      if (error) erroVinculo(error)
      return (data as { id: string }).id
    },
    async atualizarVinculo(
      clinicId: string,
      id: string,
      patch: Partial<Pick<Vinculo, 'role_id' | 'active' | 'professional_id'>>,
    ): Promise<void> {
      const { error } = await admin.from('clinic_users').update(patch).eq('clinic_id', clinicId).eq('id', id)
      if (error) erroVinculo(error)
    },

    // ── Profissionais ──────────────────────────────────────
    async profissionais(clinicId: string): Promise<{ id: string; name: string }[]> {
      const { data, error } = await admin.from('professionals').select('id, name').eq('clinic_id', clinicId)
      if (error) lancar(error)
      return (data ?? []) as { id: string; name: string }[]
    },
    async profissional(clinicId: string, id: string): Promise<{ id: string; name: string } | null> {
      const { data, error } = await admin.from('professionals').select('id, name').eq('clinic_id', clinicId).eq('id', id).maybeSingle()
      if (error) lancar(error)
      return data as { id: string; name: string } | null
    },
    /** professionals.user_id acompanha o vínculo (código antigo ainda procura o profissional por ele). */
    async ligarProfissional(clinicId: string, professionalId: string, userId: string): Promise<void> {
      const { error } = await admin.from('professionals').update({ user_id: userId }).eq('clinic_id', clinicId).eq('id', professionalId)
      if (error) lancar(error)
    },
    async soltarProfissional(clinicId: string, professionalId: string, userId: string): Promise<void> {
      const { error } = await admin
        .from('professionals')
        .update({ user_id: null })
        .eq('clinic_id', clinicId)
        .eq('id', professionalId)
        .eq('user_id', userId)
      if (error) lancar(error)
    },

    // ── Cargos ─────────────────────────────────────────────
    async cargos(clinicId: string): Promise<CargoLinha[]> {
      const { data, error } = await admin.from('clinic_roles').select(CARGO).eq('clinic_id', clinicId).order('created_at')
      if (error) lancar(error)
      return (data ?? []) as CargoLinha[]
    },
    async cargo(clinicId: string, id: string): Promise<CargoLinha | null> {
      const { data, error } = await admin.from('clinic_roles').select(CARGO).eq('clinic_id', clinicId).eq('id', id).maybeSingle()
      if (error) lancar(error)
      return data as CargoLinha | null
    },
    async cargoTemUsuarios(clinicId: string, roleId: string): Promise<boolean> {
      const { data, error } = await admin.from('clinic_users').select('id').eq('clinic_id', clinicId).eq('role_id', roleId).limit(1)
      if (error) lancar(error)
      return (data ?? []).length > 0
    },
    async criarCargo(clinicId: string, nome: string, permissoes: Permissoes): Promise<string> {
      const { data, error } = await admin
        .from('clinic_roles')
        .insert({ clinic_id: clinicId, name: nome, is_owner: false, permissions: permissoes })
        .select('id')
        .single()
      if (error?.code === '23505') throw new FalhaUsuarios(409, MSG.CARGO_NOME)
      if (error) lancar(error)
      return (data as { id: string }).id
    },
    async atualizarCargo(clinicId: string, id: string, patch: { name?: string; permissions?: Permissoes }): Promise<void> {
      const { error } = await admin.from('clinic_roles').update(patch).eq('clinic_id', clinicId).eq('id', id).eq('is_owner', false)
      if (error?.code === '23505') throw new FalhaUsuarios(409, MSG.CARGO_NOME)
      if (error) lancar(error)
    },
    async apagarCargo(clinicId: string, id: string): Promise<void> {
      const { error } = await admin.from('clinic_roles').delete().eq('clinic_id', clinicId).eq('id', id).eq('is_owner', false)
      if (error?.code === '23503') throw new FalhaUsuarios(409, MSG.CARGO_EM_USO)
      if (error) lancar(error)
    },

    // ── Logins (auth) ──────────────────────────────────────
    /** Login com o e-mail, confirmado ou não (RPC só do service role). */
    async loginPorEmail(email: string): Promise<{ id: string; confirmed: boolean } | null> {
      const { data, error } = await admin.rpc('auth_user_by_email_any', { p_email: email })
      if (error) lancar(error)
      const linhas = (data ?? []) as { id: string; confirmed: boolean }[]
      return linhas[0] ?? null
    },
    async login(userId: string): Promise<{ email: string; convitePendente: boolean }> {
      const { data, error } = await admin.auth.admin.getUserById(userId)
      if (error || !data.user) lancar({ code: error?.code, message: error?.message ?? 'login não encontrado' })
      return { email: data.user.email ?? '', convitePendente: !data.user.last_sign_in_at }
    },
    /** Envia o convite; devolve o id do login, ou 'existe' se o Supabase recusar por já existir. */
    async convidar(email: string, nome: string, redirectTo: string): Promise<{ userId: string } | 'existe'> {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { convite: 'true', name: nome },
        redirectTo,
      })
      if (error) {
        if (error.code === 'email_exists' || error.code === 'user_already_exists') return 'existe'
        lancar({ code: error.code, message: error.message })
      }
      return { userId: data.user!.id }
    },
    async redefinirSenha(email: string, redirectTo: string): Promise<void> {
      const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) lancar({ code: error.code, message: error.message })
    },
    async apagarLogin(userId: string): Promise<void> {
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) lancar({ code: error.code, message: error.message })
    },
  }
}

export type UsuariosRepo = ReturnType<typeof createUsuariosRepo>

/** Converte FalhaUsuarios em resposta; qualquer outro erro é relançado (vira 500). */
export async function tratar(
  fn: () => Promise<{ status: number; body: unknown }>,
): Promise<{ status: number; body: unknown }> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof FalhaUsuarios) return { status: e.status, body: { error: e.error } }
    throw e
  }
}

/** Destino do link do e-mail; sem APP_URL não envia link quebrado. */
export function destinoDefinirSenha(): string {
  const base = process.env.APP_URL?.replace(/\/+$/, '')
  if (!base) {
    console.error('[usuarios] APP_URL não definida: convite não enviado')
    throw new FalhaUsuarios(500, 'Erro interno. Tente novamente.')
  }
  return `${base}/definir-senha`
}
