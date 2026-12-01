import type { Acesso } from '@/lib/auth/currentClinic'
import { PERMISSOES_DONO } from '@/lib/acesso/cargosProntos'
import { MODULOS } from '@/lib/acesso/modulos'

export function acessoFalso(over: Partial<Acesso> = {}): Acesso {
  return {
    userId: 'u1',
    clinicId: '00000000-0000-4000-8000-0000000000c1',
    clinicName: 'Clínica Teste',
    roleId: 'r1',
    roleName: 'Dono',
    isOwner: true,
    active: true,
    professionalId: null,
    professionalName: null,
    permissoes: { ...PERMISSOES_DONO },
    situacao: 'ativa',
    trialEndsAt: null,
    somenteLeitura: false,
    plano: null,
    modulosPlano: [...MODULOS],
    suporte: null,
    ...over,
  }
}
