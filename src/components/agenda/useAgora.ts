'use client'

import { useEffect, useState } from 'react'

/** Relógio que atualiza sozinho (a cada minuto por padrão), para contadores como "há 12 min". */
export function useAgora(intervaloMs = 60_000): Date {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), intervaloMs)
    return () => clearInterval(id)
  }, [intervaloMs])
  return agora
}
