'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { chamar } from '@/components/usuarios/tipos'
import { FORMAS, ROTULO_FORMA, rotuloStatusCobranca, type FormaPagamento } from '@/lib/assinatura/regras'
import { formatarCentavos, formatarData } from '@/lib/plataforma/formatoAdmin'
import { ROTULO_SITUACAO, type Situacao } from '@/lib/plataforma/situacao'

type Fatura = { vencimento: string; valorCentavos: number; status: string; link: string | null }
type Assinatura = {
  plano: { nome: string; precoCentavos: number } | null
  situacao: Situacao
  trialEndsAt: string | null
  forma: FormaPagamento | null
  cancelaEm: string | null
  emAberto: { vencimento: string; valorCentavos: number; link: string | null } | null
  cobrancas: Fatura[]
}

const CONFIRMA_CANCELAR =
  'Cancelar a assinatura? Se houver um período já pago, o acesso continua até o fim dele; durante o teste, o cancelamento é imediato. Os dados ficam guardados por 90 dias e depois são apagados.'

const btn = 'h-9 px-4 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors'

// Sem useSomenteLeitura: a clínica suspensa precisa pagar, trocar a forma e cancelar (o servidor permite).
export default function PlanoPage() {
  const [a, setA] = useState<Assinatura | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const carregar = useCallback(async () => {
    const r = await chamar<Assinatura>('/api/assinatura')
    if (r.ok) { setA(r.data); setErro(null) } else setErro(r.error)
  }, [])

  useEffect(() => { carregar() }, [carregar]) // eslint-disable-line react-hooks/set-state-in-effect

  async function trocar(forma: FormaPagamento) {
    setOcupado(true)
    const r = await chamar('/api/assinatura', { method: 'PATCH', body: { forma } })
    setOcupado(false)
    setToast(r.ok ? { text: 'Forma de pagamento atualizada.', error: false } : { text: r.error, error: true })
    await carregar()
  }

  async function cancelar() {
    if (!window.confirm(CONFIRMA_CANCELAR)) return
    setOcupado(true)
    const r = await chamar<{ cancelaEm: string | null }>('/api/assinatura/cancelar', { method: 'POST' })
    setOcupado(false)
    if (r.ok) {
      setToast({
        text: r.data.cancelaEm ? `Assinatura cancelada: o acesso continua até ${formatarData(r.data.cancelaEm)}.` : 'Assinatura cancelada.',
        error: false,
      })
    } else {
      setToast({ text: r.error, error: true })
    }
    await carregar()
  }

  const podeCancelar = a && a.situacao !== 'cancelada' && !a.cancelaEm

  return (
    <div className="p-6 max-w-3xl">
      <Link href="/configuracoes" className="inline-flex items-center gap-1 text-sm text-tinta-3 hover:text-petroleo mb-2">
        <ChevronLeft className="w-4 h-4" /> Configurações
      </Link>
      <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight mb-6">Plano e cobrança</h1>

      {toast && (
        <div role="status" className={`mb-4 rounded-lg border px-3 py-2 text-sm ${toast.error ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-petroleo-50 text-petroleo border-petroleo-200'}`}>
          {toast.text}
        </div>
      )}
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {!a && !erro && <p className="text-sm text-tinta-3">Carregando…</p>}

      {a && (
        <div className="space-y-4">
          <section className="bg-white rounded-xl border border-linha p-6">
            <h2 className="font-semibold text-tinta mb-3">Seu plano</h2>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-tinta-3">Plano</dt><dd className="text-tinta">{a.plano?.nome ?? '—'}</dd></div>
              <div><dt className="text-tinta-3">Mensalidade</dt><dd className="text-tinta">{a.plano ? formatarCentavos(a.plano.precoCentavos) : '—'}</dd></div>
              <div><dt className="text-tinta-3">Situação</dt><dd className="text-tinta">{ROTULO_SITUACAO[a.situacao]}</dd></div>
              {a.situacao === 'em_teste' && <div><dt className="text-tinta-3">Fim do teste grátis</dt><dd className="text-tinta">{formatarData(a.trialEndsAt)}</dd></div>}
              {a.cancelaEm && <div><dt className="text-tinta-3">Acesso até</dt><dd className="text-tinta">{formatarData(a.cancelaEm)}</dd></div>}
            </dl>
          </section>

          {a.emAberto && (
            <section className="bg-white rounded-xl border border-linha p-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-tinta">Fatura em aberto</h2>
                <p className="text-sm text-tinta-3">{formatarCentavos(a.emAberto.valorCentavos)} com vencimento em {formatarData(a.emAberto.vencimento)}</p>
              </div>
              {a.emAberto.link && (
                <a href={a.emAberto.link} target="_blank" rel="noopener noreferrer" className={`${btn} bg-petroleo text-white hover:bg-petroleo/90 inline-flex items-center`}>
                  Pagar agora
                </a>
              )}
            </section>
          )}

          <section className="bg-white rounded-xl border border-linha p-6">
            <h2 className="font-semibold text-tinta mb-3">Forma de pagamento</h2>
            <div className="flex flex-wrap gap-2">
              {FORMAS.map((f) => (
                <button
                  key={f}
                  type="button"
                  disabled={ocupado || a.forma === f}
                  aria-pressed={a.forma === f}
                  onClick={() => trocar(f)}
                  className={`${btn} border ${a.forma === f ? 'bg-petroleo text-white border-petroleo' : 'border-linha text-tinta hover:border-petroleo'}`}
                >
                  {ROTULO_FORMA[f]}
                </button>
              ))}
            </div>
          </section>

          <section className="bg-white rounded-xl border border-linha p-6">
            <h2 className="font-semibold text-tinta mb-3">Faturas</h2>
            {a.cobrancas.length === 0 ? (
              <p className="text-sm text-tinta-3">Nenhuma fatura ainda.</p>
            ) : (
              <ul className="divide-y divide-linha text-sm">
                {a.cobrancas.map((c, i) => (
                  <li key={i} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-tinta">{formatarData(c.vencimento)} · {formatarCentavos(c.valorCentavos)}</span>
                    <span className="flex items-center gap-3">
                      <span className="text-tinta-3">{rotuloStatusCobranca(c.status)}</span>
                      {c.link && <a href={c.link} target="_blank" rel="noopener noreferrer" className="text-petroleo underline">Ver fatura</a>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {podeCancelar && (
            <section className="bg-white rounded-xl border border-linha p-6">
              <h2 className="font-semibold text-tinta mb-3">Cancelamento</h2>
              <button type="button" disabled={ocupado} onClick={cancelar} className={`${btn} border border-destructive/40 text-destructive hover:bg-destructive/10`}>
                Cancelar assinatura
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
