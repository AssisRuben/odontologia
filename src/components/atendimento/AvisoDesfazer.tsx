'use client'

import { useEffect, useRef } from 'react'
import { Undo2 } from 'lucide-react'

const DURACAO_MS = 6000

interface Props {
  texto: string
  onDesfazer(): void
  /** Chamado quando o aviso some sozinho (6 s). */
  onFim(): void
}

/** Aviso no rodapé logo após um passo do atendimento, com "Desfazer". Para recomeçar a contagem, troque a key. */
export function AvisoDesfazer({ texto, onDesfazer, onFim }: Props) {
  const fimRef = useRef(onFim)
  useEffect(() => { fimRef.current = onFim }, [onFim])

  useEffect(() => {
    const t = setTimeout(() => fimRef.current(), DURACAO_MS)
    return () => clearTimeout(t)
  }, [])

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-3 rounded-xl bg-tinta text-white pl-4 pr-2 py-2 shadow-xl text-sm"
    >
      <span>{texto}</span>
      <button
        type="button"
        onClick={onDesfazer}
        className="flex items-center gap-1.5 h-8 px-3 rounded-lg font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
      >
        <Undo2 className="w-4 h-4" />
        Desfazer
      </button>
    </div>
  )
}
