'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AlertTriangle, X } from 'lucide-react'

const POLL_MS = 2 * 60_000
const SETTINGS_PATH = '/configuracoes/mensagens'
/** Escondido pelo X: volta quando a aba é fechada e aberta de novo. */
const CHAVE_OCULTO = 'aviso-whatsapp-oculto'

interface StatusPayload {
  status: 'disconnected' | 'connecting' | 'connected'
  everConnected: boolean
}

/** Faixa vermelha (uma linha) quando o WhatsApp da clínica já esteve conectado e caiu. O X esconde até fechar a aba. */
export function WhatsAppBanner() {
  const pathname = usePathname()
  const [down, setDown] = useState(false)
  const [oculto, setOculto] = useState(() => typeof window !== 'undefined' && sessionStorage.getItem(CHAVE_OCULTO) === '1')

  useEffect(() => {
    let active = true
    async function check() {
      try {
        const res = await fetch('/api/whatsapp/status', { cache: 'no-store' })
        if (!res.ok) return // 401 e demais erros: sem alteração, sem faixa
        const data = (await res.json()) as StatusPayload
        if (active) setDown(Boolean(data.everConnected) && data.status !== 'connected')
      } catch {
        // falha de rede: ignora silenciosamente
      }
    }
    check()
    const timer = setInterval(check, POLL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  if (!down || oculto || pathname?.startsWith(SETTINGS_PATH)) return null

  function esconder() {
    sessionStorage.setItem(CHAVE_OCULTO, '1')
    setOculto(true)
  }

  return (
    <div
      role="alert"
      className="fixed inset-x-3 md:left-[236px] bottom-[4.75rem] md:bottom-4 z-40 mx-auto w-fit max-w-[calc(100%-1.5rem)] md:max-w-2xl rounded-full shadow-lg bg-[#DC2626] text-white text-xs md:text-sm pl-3 pr-1 py-1 flex items-center gap-2"
    >
      <AlertTriangle className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0" />
      <span className="truncate">
        WhatsApp desconectado<span className="hidden md:inline"> — as mensagens automáticas estão pausadas</span>.
      </span>
      <Link href={SETTINGS_PATH} className="shrink-0 font-semibold underline underline-offset-2 hover:opacity-90">
        Reconectar
      </Link>
      <button type="button" onClick={esconder} aria-label="Esconder aviso" title="Esconder até fechar esta aba"
        className="shrink-0 p-1.5 rounded-full hover:bg-white/15">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
