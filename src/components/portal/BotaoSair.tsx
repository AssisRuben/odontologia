'use client'

import { useState } from 'react'

/** Encerra a sessão deste aparelho (apaga o cookie) e volta para a tela de acesso. */
export default function BotaoSair({ token }: { token: string }) {
  const [saindo, setSaindo] = useState(false)

  async function sair() {
    if (saindo) return
    setSaindo(true)
    try {
      await fetch(`/p/${token}/api/sair`, { method: 'POST' })
    } catch {
      // Sem conexão: a navegação abaixo mostra o estado real da sessão.
    }
    // Recarga completa: descarta o cache do roteador com as telas da sessão.
    window.location.assign(`/p/${token}`)
  }

  return (
    <button
      type="button"
      onClick={sair}
      disabled={saindo}
      className="shrink-0 rounded-lg border border-petroleo-medio px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-petroleo-escuro disabled:opacity-50"
    >
      {saindo ? 'Saindo...' : 'Sair'}
    </button>
  )
}
