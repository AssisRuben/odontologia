'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { MarcaDental } from './MarcaDental'

function mascara(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

export default function TelaAcesso({ token, primeiroNome, clinica, aviso }: {
  token: string
  primeiroNome: string
  clinica: string
  aviso: string | null
}) {
  const router = useRouter()
  const [data, setData] = useState('')
  const [erro, setErro] = useState<string | null>(aviso)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando) return
    setEnviando(true)
    setErro(null)
    try {
      const res = await fetch(`/p/${token}/api/entrar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data }),
      })
      if (res.ok) {
        router.refresh()
        return
      }
      const j = (await res.json().catch(() => null)) as { error?: string } | null
      setErro(j?.error ?? 'Não foi possível entrar. Tente novamente.')
    } catch {
      setErro('Sem conexão. Tente novamente.')
    }
    setEnviando(false)
  }

  return (
    <main className="flex min-h-full flex-col justify-center gap-4 bg-porcelana-2 px-4 py-8">
      <div className="mx-auto flex w-full max-w-sm flex-col gap-4">
        <div className="text-center">
          <MarcaDental tamanho="grande" />
          <p className="text-xs text-tinta-3">Portal do paciente</p>
        </div>
        <form onSubmit={enviar} className="rounded-2xl border border-linha bg-white p-4">
          <h1 className="text-base font-semibold text-tinta">Olá, {primeiroNome} 👋</h1>
          <p className="mt-1.5 text-sm text-tinta-3">
            A <b className="text-tinta-2">{clinica}</b> pede que você confirme sua data de nascimento.
          </p>
          <label htmlFor="data-nascimento" className="sr-only">Data de nascimento</label>
          <input
            id="data-nascimento"
            inputMode="numeric"
            autoComplete="bday"
            placeholder="dd/mm/aaaa"
            value={data}
            onChange={(e) => setData(mascara(e.target.value))}
            className="mt-3 w-full rounded-xl border border-linha-forte bg-white p-2.5 text-sm text-tinta placeholder:text-tinta-4"
          />
          {erro && <p role="alert" className="mt-2 text-sm text-gengiva-escuro">{erro}</p>}
          <button
            type="submit"
            disabled={enviando || data.length < 10}
            className="mt-3 w-full rounded-xl bg-petroleo px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {enviando ? 'Entrando...' : 'Entrar'}
          </button>
          <p className="mt-2.5 text-[11px] text-tinta-4">Este celular fica lembrado por 30 dias.</p>
        </form>
      </div>
    </main>
  )
}
