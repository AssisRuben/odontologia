import { useEffect } from 'react'
import { create } from 'zustand'

export type AlvoVoz = {
  tipo: 'anamnese' | 'evolucao'
  pacienteId: string
  sujo(): boolean
  precisaOrganizar(): boolean
  ditar(texto: string): void
  organizar(): Promise<{ ok: boolean; mensagem?: string }>
  salvar(): Promise<{ ok: boolean; mensagem?: string }>
  cancelar(): void
  trocarModelo?(nome: string): boolean
}

/** O que a evolução salva por voz deixou para depois (o modal não abre baixa nem nova consulta), por paciente. */
export type PendenciasVoz = {
  pacienteId: string
  pacienteNome: string
  baixas: string[]
  retorno: { data: string; motivo: string; professionalId: string } | null
}

type VozState = {
  ativo: boolean // assistente escutando (não pausado)
  computadorAtivo: boolean // preferência "Ok Dental neste computador"
  alvo: AlvoVoz | null
  pendencias: PendenciasVoz[] // uma entrada por paciente, a mais recente no fim
  setAtivo(v: boolean): void
  setComputadorAtivo(v: boolean): void
  registrarAlvo(a: AlvoVoz): () => void
  setPendencias(p: VozState['pendencias']): void
}

export const useVozStore = create<VozState>((set, get) => ({
  ativo: false,
  computadorAtivo: false,
  alvo: null,
  pendencias: [],
  setAtivo: (v) => set({ ativo: v }),
  setComputadorAtivo: (v) => set({ computadorAtivo: v }),
  registrarAlvo: (a) => {
    set({ alvo: a })
    return () => {
      if (get().alvo === a) set({ alvo: null })
    }
  },
  setPendencias: (p) => set({ pendencias: p }),
}))

/** Registra o alvo no mount/mudança e desregistra no unmount. */
export function useAlvoVoz(alvo: AlvoVoz | null): void {
  useEffect(() => {
    if (!alvo) return
    return useVozStore.getState().registrarAlvo(alvo)
  }, [alvo])
}
