import { create } from 'zustand'
import type { Permissoes } from '@/lib/acesso/modulos'

interface ClinicState {
  clinicId: string | null
  clinicName: string | null
  professionalId: string | null
  professionalName: string | null
  permissoes: Permissoes | null
  isOwner: boolean
  roleName: string | null
  loading: boolean
  setClinic: (data: {
    clinicId: string
    clinicName: string
    professionalId: string | null
    professionalName: string | null
    permissoes: Permissoes
    isOwner: boolean
    roleName: string | null
  }) => void
  setLoading: (v: boolean) => void
}

export const useClinicStore = create<ClinicState>((set) => ({
  clinicId: null,
  clinicName: null,
  professionalId: null,
  professionalName: null,
  permissoes: null,
  isOwner: false,
  roleName: null,
  loading: true,
  setClinic: (data) => set({ ...data, loading: false }),
  setLoading: (v) => set({ loading: v }),
}))
