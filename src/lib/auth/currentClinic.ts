import { createClient } from '@/lib/supabase/server'
import { MODULOS, type Modulo, type Permissoes } from '@/lib/acesso/modulos'

export type Acesso = {
  userId: string
  clinicId: string
  clinicName: string
  roleId: string
  roleName: string
  isOwner: boolean
  active: boolean
  professionalId: string | null
  professionalName: string | null
  permissoes: Permissoes
}

type Bruto = {
  clinic_id: string
  clinic_name: string
  role_id: string
  role_name: string
  is_owner: boolean
  active: boolean
  professional_id: string | null
  professional_name: string | null
  permissoes: Partial<Record<Modulo, Permissoes[Modulo]>> | null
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
    roleId: b.role_id,
    roleName: b.role_name,
    isOwner: b.is_owner,
    active: b.active,
    professionalId: b.professional_id ?? null,
    professionalName: b.professional_name ?? null,
    permissoes,
  }
}
