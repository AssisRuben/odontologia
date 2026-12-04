'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { getSpeechRecognition } from '@/components/ia/fala'
import { usePode } from '@/lib/acesso/tela'
import { ligadoApos } from '@/lib/voz/disponibilidade'

const semAssinatura = () => () => {}

/** Ok Dental disponível: clínica ligou, IA conectada, navegador com reconhecimento de fala e permissão de prontuário. */
export function useVozDisponivel(): { disponivel: boolean; carregando: boolean } {
  const temFala = useSyncExternalStore(semAssinatura, () => getSpeechRecognition(window) !== null, () => false)
  const podeProntuario = usePode('prontuario', 'read')
  const [ligado, setLigado] = useState<boolean | null>(null)
  // Reconsulta ao voltar para a janela/aba: a clínica pode ter desligado (ou ligado) o Ok Dental.
  const [consulta, setConsulta] = useState(0)

  useEffect(() => {
    if (!podeProntuario || !temFala) return
    const reconsultar = () => setConsulta((n) => n + 1)
    const aoMudarVisibilidade = () => { if (document.visibilityState === 'visible') reconsultar() }
    window.addEventListener('focus', reconsultar)
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      window.removeEventListener('focus', reconsultar)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    }
  }, [podeProntuario, temFala])

  useEffect(() => {
    if (!podeProntuario || !temFala) return
    let cancelado = false
    fetch('/api/ia/conexao', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : 'falha'))
      .then((d: { conectado?: boolean; vozComando?: boolean } | 'falha' | null) => {
        if (!cancelado) setLigado((anterior) => ligadoApos(anterior, d ?? 'falha'))
      })
      .catch(() => { if (!cancelado) setLigado((anterior) => ligadoApos(anterior, 'falha')) })
    return () => { cancelado = true }
  }, [podeProntuario, temFala, consulta])

  const precisaConsultar = podeProntuario && temFala
  return {
    disponivel: precisaConsultar && ligado === true,
    carregando: precisaConsultar && ligado === null,
  }
}
