'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LifeBuoy } from 'lucide-react'
import { useClinicStore } from '@/store/clinicStore'
import { useSuporte } from '@/lib/acesso/tela'
import { msAteFimDoSuporte } from '@/lib/plataforma/faixa'

/** Faixa do Admin da plataforma enquanto atende a clínica em modo suporte. */
export function FaixaSuporte() {
  const suporte = useSuporte()
  const clinicName = useClinicStore((s) => s.clinicName)
  const [saindo, setSaindo] = useState(false)
  const [erro, setErro] = useState('')
  const [encerrada, setEncerrada] = useState(false)

  // A sessão vence no servidor (2 h); a faixa avisa sem esperar o próximo carregamento.
  useEffect(() => {
    if (!suporte) return
    const t = setTimeout(() => setEncerrada(true), msAteFimDoSuporte(suporte.expiresAt, Date.now()))
    return () => clearTimeout(t)
  }, [suporte])

  if (!suporte) return null

  if (encerrada) {
    return (
      <div role="status" className="sticky top-14 z-30 print:hidden bg-petroleo text-white text-sm px-4 py-2 flex items-center justify-center gap-2 flex-wrap">
        <LifeBuoy className="w-4 h-4 shrink-0" />
        <span>Sessão de suporte encerrada.</span>
        <Link href="/admin" className="font-semibold underline underline-offset-2 hover:opacity-90">
          Voltar ao Admin
        </Link>
      </div>
    )
  }

  async function sair() {
    setSaindo(true)
    setErro('')
    try {
      const res = await fetch('/api/admin/suporte/sair', { method: 'POST' })
      const body = (await res.json().catch(() => ({}))) as { redirect?: string; error?: string }
      if (!res.ok || !body.redirect) {
        setErro(body.error || 'Não foi possível sair do suporte.')
        setSaindo(false)
        return
      }
      window.location.assign(body.redirect)
    } catch {
      setErro('Não foi possível sair do suporte. Verifique sua conexão.')
      setSaindo(false)
    }
  }

  return (
    <div role="status" className="sticky top-14 z-30 print:hidden bg-petroleo text-white text-sm px-4 py-2 flex items-center justify-center gap-2 flex-wrap">
      <LifeBuoy className="w-4 h-4 shrink-0" />
      <span>Você está como {clinicName ?? 'a clínica'} (suporte) —</span>
      <button type="button" onClick={sair} disabled={saindo} className="font-semibold underline underline-offset-2 hover:opacity-90 disabled:opacity-60">
        Sair
      </button>
      {erro && <span className="text-gengiva-50">{erro}</span>}
    </div>
  )
}
