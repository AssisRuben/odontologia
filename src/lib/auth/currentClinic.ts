import { createClient } from '@/lib/supabase/server'
import { MODULOS, type Modulo, type Permissoes } from '@/lib/acesso/modulos'
import { modulosDoPlano, SITUACOES, type Situacao } from '@/lib/plataforma/situacao'

export type Acesso = {
  userId: string
  clinicId: string
  clinicName: string
  /** Nulo durante a sessão de suporte (o Admin não tem cargo na clínica). */
  roleId: string | null
  roleName: string
  isOwner: boolean
  active: boolean
  professionalId: string | null
  professionalName: string | null
  permissoes: Permissoes
  situacao: Situacao
  trialEndsAt: string | null
  somenteLeitura: boolean
  plano: { id: string; nome: string } | null
  modulosPlano: Modulo[]
  suporte: { expiresAt: string } | null
}

type Bruto = {
  clinic_id: string
  clinic_name: string
  role_id: string | null
  role_name: string
  is_owner: boolean
  active: boolean
  professional_id: string | null
  professional_name: string | null
  permissoes: Partial<Record<Modulo, Permissoes[Modulo]>> | null
  status?: string | null
  trial_ends_at?: string | null
  somente_leitura?: boolean | null
  plano?: { id: string; name: string } | null
  modulos_plano?: string[] | null
  suporte?: { expires_at: string } | null
}

// Usuário logado, sua clínica, cargo e permissões (RPC meu_acesso).
export async function getAcesso(): Promise<Acesso | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data, error } = await supabase.rpc('meu_acesso')
  if (error) throw new Error(`Falha ao buscar o acesso do usuário: ${error.message}`)
  if (!data) return null

  const b = data as Bruto
  const permissoes = {} as Permissoes
  for (const m of MODULOS) permissoes[m] = b.permissoes?.[m] ?? 'none'
  return {
    userId: user.id,
    clinicId: b.clinic_id,
    clinicName: b.clinic_name,
    roleId: b.role_id ?? null,
    roleName: b.role_name,
    isOwner: b.is_owner,
    active: b.active,
    professionalId: b.professional_id ?? null,
    professionalName: b.professional_name ?? null,
    permissoes,
    situacao: SITUACOES.find((s) => s === b.status) ?? 'ativa',
    trialEndsAt: b.trial_ends_at ?? null,
    somenteLeitura: b.somente_leitura === true,
    plano: b.plano ? { id: b.plano.id, nome: b.plano.name } : null,
    modulosPlano: modulosDoPlano(b.modulos_plano ?? null),
    suporte: b.suporte ? { expiresAt: b.suporte.expires_at } : null,
  }
}
