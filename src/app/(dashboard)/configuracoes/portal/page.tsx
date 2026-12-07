'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, CheckCircle2, AlertTriangle } from 'lucide-react'
import { usePode } from '@/lib/acesso/tela'
import type { PortalConfig } from '@/lib/portal/config'

interface View {
  config: PortalConfig
  tipos: { id: string; nome: string; duracao_min: number }[]
  horarioClinicaPreenchido: boolean
  profissionais: { id: string; name: string; aceitaOnline: boolean; temExpediente: boolean }[]
  moduloLiberado: boolean
  segredoConfigurado: boolean
}

const inputCls = 'w-24 h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo disabled:opacity-50'
const errCls = 'text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2'
const avisoCls = 'flex items-start gap-2 text-sm text-tinta bg-amber-50 border border-amber-200 rounded-lg px-3 py-2'
const primaryBtn = 'h-10 px-5 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50'
const cardCls = 'bg-white rounded-xl border border-linha p-5 space-y-4'

export default function PortalConfigPage() {
  const podeEditar = usePode('configuracoes', 'write')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const [view, setView] = useState<View | null>(null)
  const [loadError, setLoadError] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [booking, setBooking] = useState(false)
  const [liberados, setLiberados] = useState<string[]>([])
  const [horas, setHoras] = useState('24')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/portal/config', { cache: 'no-store' })
      const data = await res.json().catch(() => ({})) as View & { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setLoadError(data.error || 'Não foi possível carregar as configurações.')
        return
      }
      setLoadError('')
      setView(data)
      setEnabled(data.config.enabled)
      setBooking(data.config.booking_enabled)
      // Tipo desativado/removido no agente some daqui (sem checkbox, não pode voltar no PUT).
      const ativos = new Set(data.tipos.map(t => t.id))
      setLiberados(data.config.tipos_liberados.filter(id => ativos.has(id)))
      setHoras(String(data.config.horas_minimas_alterar))
    } catch {
      if (mounted.current) setLoadError('Não foi possível carregar as configurações. Verifique sua conexão.')
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const h = Number(horas)
    if (horas.trim() === '' || !Number.isInteger(h) || h < 0 || h > 168) {
      setError('Antecedência mínima deve ser de 0 a 168 horas.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/portal/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, booking_enabled: booking, tipos_liberados: liberados, horas_minimas_alterar: h }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setError(data.error || 'Não foi possível salvar.')
      } else {
        setSaved(true)
        setTimeout(() => { if (mounted.current) setSaved(false) }, 2500)
        await load()
      }
    } catch {
      if (mounted.current) setError('Não foi possível salvar. Verifique sua conexão.')
    }
    if (mounted.current) setBusy(false)
  }

  const ro = !podeEditar || busy
  const semHorario = !!view && !view.horarioClinicaPreenchido

  return (
    <div className="p-6 max-w-3xl">
      <Link href="/configuracoes" className="inline-flex items-center gap-1 text-sm text-tinta-3 hover:text-petroleo mb-3">
        <ChevronLeft className="w-4 h-4" /> Configurações
      </Link>
      <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight mb-6">Portal do paciente</h1>

      {loadError && <p className={errCls}>{loadError}</p>}
      {!view && !loadError && <p className="text-sm text-tinta-3">Carregando...</p>}

      {view && (
        <form onSubmit={handleSave} className="space-y-4">
          {!view.moduloLiberado && (
            <p className={avisoCls}><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> Seu plano não inclui o portal.</p>
          )}
          {!view.segredoConfigurado && (
            <p className={avisoCls}><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> Portal indisponível no servidor; fale com o suporte.</p>
          )}

          <div className={cardCls}>
            <label className="flex items-center justify-between gap-3 text-sm font-medium text-tinta">
              Portal ligado
              <input type="checkbox" role="switch" checked={enabled} disabled={ro}
                onChange={e => setEnabled(e.target.checked)} className="w-5 h-5 accent-petroleo" />
            </label>
            <div className="flex items-center gap-2 text-sm text-tinta">
              <label htmlFor="horas">Remarcar/desmarcar até</label>
              <input id="horas" type="number" min={0} max={168} value={horas} disabled={ro}
                onChange={e => setHoras(e.target.value)} className={inputCls} />
              <span>horas antes</span>
            </div>
          </div>

          <div className={cardCls}>
            <label className="flex items-center justify-between gap-3 text-sm font-medium text-tinta">
              Paciente pode marcar consulta nova
              <input type="checkbox" role="switch" checked={booking} disabled={ro || semHorario}
                onChange={e => setBooking(e.target.checked)} className="w-5 h-5 accent-petroleo" />
            </label>
            {semHorario && (
              <p className={avisoCls}>
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Preencha o horário da clínica em <Link href="/configuracoes/agente" className="text-petroleo hover:underline">Configurações → Agente</Link></span>
              </p>
            )}
            <div className="space-y-2">
              <p className="text-xs text-tinta-3">Tipos de consulta que o paciente pode marcar</p>
              {view.tipos.length === 0 && <p className="text-sm text-tinta-3">Nenhum tipo de consulta ativo no agente.</p>}
              {view.tipos.map(t => (
                <label key={t.id} className="flex items-center gap-2 text-sm text-tinta">
                  <input type="checkbox" className="w-4 h-4 accent-petroleo" disabled={ro || semHorario}
                    checked={liberados.includes(t.id)}
                    onChange={e => setLiberados(l => (e.target.checked ? [...l, t.id] : l.filter(x => x !== t.id)))} />
                  {t.nome} <span className="text-tinta-3">({t.duracao_min} min)</span>
                </label>
              ))}
            </div>
          </div>

          <div className={cardCls}>
            <p className="text-sm font-medium text-tinta">Dentistas</p>
            <p className="text-xs text-tinta-3">
              A opção &quot;Aceita marcação online (WhatsApp e portal)&quot; fica no cadastro de cada profissional, em{' '}
              <Link href="/configuracoes/profissionais" className="text-petroleo hover:underline">Profissionais</Link>.
            </p>
            {view.profissionais.map(p => (
              <div key={p.id} className="text-sm text-tinta space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span>{p.name}</span>
                  <span className={p.aceitaOnline ? 'text-petroleo' : 'text-tinta-3'}>
                    {p.aceitaOnline ? 'Aceita marcação online' : 'Não aceita marcação online'}
                  </span>
                </div>
                {!p.temExpediente && (
                  <p className={avisoCls}>
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    Sem expediente cadastrado — o paciente não consegue remarcar com este dentista.
                  </p>
                )}
              </div>
            ))}
          </div>

          {error && <p className={errCls}>{error}</p>}
          {podeEditar && (
            <div className="flex items-center gap-3">
              <button type="submit" disabled={busy} className={primaryBtn}>{busy ? 'Salvando...' : 'Salvar'}</button>
              {saved && <span className="flex items-center gap-1 text-sm text-petroleo"><CheckCircle2 className="w-4 h-4" /> Salvo</span>}
            </div>
          )}
        </form>
      )}
    </div>
  )
}
