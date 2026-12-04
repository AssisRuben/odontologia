import { create } from 'zustand'
import type { Modulo, Permissoes } from '@/lib/acesso/modulos'
import type { Situacao } from '@/lib/plataforma/situacao'

interface ClinicState {
  clinicId: string | null
  userId: string | null
  clinicName: string | null
  professionalId: string | null
  professionalName: string | null
  permissoes: Permissoes | null
  isOwner: boolean
  roleName: string | null
  situacao: Situacao
  trialEndsAt: string | null
  somenteLeitura: boolean
  plano: { id: string; nome: string } | null
  modulosPlano: Modulo[]
  suporte: { expiresAt: string } | null
  loading: boolean
  setClinic: (data: {
    clinicId: string
    userId: string
    clinicName: string
    professionalId: string | null
    professionalName: string | null
    permissoes: Permissoes
    isOwner: boolean
    roleName: string | null
    situacao: Situacao
    trialEndsAt: string | null
    somenteLeitura: boolean
    plano: { id: string; nome: string } | null
    modulosPlano: Modulo[]
    suporte: { expiresAt: string } | null
  }) => void
  setLoading: (v: boolean) => void
}

export const useClinicStore = create<ClinicState>((set) => ({
  clinicId: null,
  userId: null,
  clinicName: null,
  professionalId: null,
  professionalName: null,
  permissoes: null,
  isOwner: false,
  roleName: null,
  situacao: 'ativa',
  trialEndsAt: null,
  somenteLeitura: false,
  plano: null,
  modulosPlano: [],
  suporte: null,
  loading: true,
  setClinic: (data) => set({ ...data, loading: false }),
  setLoading: (v) => set({ loading: v }),
}))
