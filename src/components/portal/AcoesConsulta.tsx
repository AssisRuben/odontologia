'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { partesDataHora } from './formato'
import { waMe } from '@/lib/portal/whatsapp'

const BOTAO = 'flex-1 rounded-lg px-2 py-2 text-center text-xs font-semibold disabled:opacity-50'

/** Confirmar / Remarcar / Desmarcar de uma consulta futura. O servidor confere tudo de novo. */
export default function AcoesConsulta({ token, consulta, tz, podeAlterar, bloqueada, whatsapp }: {
  token: string
  consulta: { id: string; status: string; start_time: string }
  tz: string
  podeAlterar: boolean
  bloqueada: boolean
  whatsapp: string | null
}) {
  const router = useRouter()
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const ativa = consulta.status === 'scheduled' || consulta.status === 'confirmed'
  if (!ativa) return null

  async function enviar(acao: 'confirmar' | 'desmarcar') {
    if (enviando) return
    if (acao === 'desmarcar') {
      const { data, hora } = partesDataHora(consulta.start_time, tz)
      if (!window.confirm(`Desmarcar a consulta de ${data} às ${hora}?`)) return
    }
    setEnviando(true)
    setErro(null)
    try {
      const res = await fetch(`/p/${token}/api/agenda/${acao}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consultaId: consulta.id }),
      })
      if (res.ok) {
        if (acao === 'desmarcar') {
          router.push(`/p/${token}?ok=desmarcada`)
          return
        }
        router.refresh()
        setEnviando(false)
        return
      }
      const j = (await res.json().catch(() => null)) as { error?: string } | null
      setErro(j?.error ?? 'Não foi possível concluir. Tente novamente.')
    } catch {
      setErro('Sem conexão. Tente novamente.')
    }
    setEnviando(false)
  }

  const link = waMe(whatsapp)
  const falar = link ? (
    <a href={link} className={`${BOTAO} bg-petroleo-50 text-petroleo`}>Falar com a clínica</a>
  ) : (
    <span className="flex-1 py-2 text-center text-[11px] text-tinta-3">Para mudar, fale com a clínica.</span>
  )

  if (bloqueada) return <div className="mt-2.5 flex gap-1.5">{falar}</div>

  return (
    <div className="mt-2.5">
      <div className="flex gap-1.5">
        {consulta.status === 'scheduled' && (
          <button type="button" onClick={() => enviar('confirmar')} disabled={enviando} className={`${BOTAO} bg-petroleo text-white`}>
            Confirmar
          </button>
        )}
        {podeAlterar ? (
          <>
            <Link href={`/p/${token}/remarcar/${consulta.id}`} className={`${BOTAO} bg-petroleo-50 text-petroleo`}>Remarcar</Link>
            <button type="button" onClick={() => enviar('desmarcar')} disabled={enviando} className={`${BOTAO} bg-petroleo-50 text-petroleo`}>
              Desmarcar
            </button>
          </>
        ) : (
          falar
        )}
      </div>
      {erro && <p role="alert" className="mt-1.5 text-xs text-gengiva-escuro">{erro}</p>}
    </div>
  )
}
