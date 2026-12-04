'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { useClinicStore } from '@/store/clinicStore'
import { textoFaixa, type TomFaixa } from '@/lib/plataforma/faixa'

const CLASSE: Record<TomFaixa, string> = {
  info: 'bg-petroleo-50 text-petroleo border-petroleo-200',
  alerta: 'bg-warning/15 text-tinta border-warning/40',
  bloqueio: 'bg-destructive/10 text-destructive border-destructive/30',
}

type Assinatura = { link: string | null; cancelaEm: string | null; manualSuspension: boolean }

/** Faixa no topo com a situação da clínica (teste, atraso, bloqueio). */
export function FaixaSituacao() {
  const loading = useClinicStore((s) => s.loading)
  const situacao = useClinicStore((s) => s.situacao)
  const trialEndsAt = useClinicStore((s) => s.trialEndsAt)
  const somenteLeitura = useClinicStore((s) => s.somenteLeitura)
  const isOwner = useClinicStore((s) => s.isOwner)
  const [agora] = useState(() => new Date())
  const [assinatura, setAssinatura] = useState<Assinatura | null>(null)

  // Só o Dono vê a fatura e a data do cancelamento; falha da consulta não aparece (a faixa segue sem link).
  useEffect(() => {
    if (loading || !isOwner) return
    let vivo = true
    fetch('/api/assinatura')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { emAberto?: { link: string | null } | null; cancelaEm?: string | null; manualSuspension?: boolean } | null) => {
        if (vivo && d) setAssinatura({ link: d.emAberto?.link ?? null, cancelaEm: d.cancelaEm ?? null, manualSuspension: d.manualSuspension === true })
      })
      .catch(() => {})
    return () => { vivo = false }
  }, [loading, isOwner])

  if (loading) return null
  const faixa = textoFaixa({
    situacao, trialEndsAt, somenteLeitura, isOwner,
    linkPagamento: assinatura?.link ?? null,
    cancelaEm: assinatura?.cancelaEm ?? null,
    manualSuspension: assinatura?.manualSuspension,
  }, agora)
  if (!faixa) return null
  const Icone = faixa.tom === 'info' ? Info : AlertTriangle

  return (
    <div role={faixa.tom === 'info' ? 'status' : 'alert'} className={`border-b px-4 py-2 text-sm flex items-center justify-center gap-2 ${CLASSE[faixa.tom]}`}>
      <Icone className="w-4 h-4 shrink-0" />
      <span>{faixa.texto}</span>
      {faixa.link && (
        <a href={faixa.link.href} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2 whitespace-nowrap">
          {faixa.link.rotulo}
        </a>
      )}
    </div>
  )
}
