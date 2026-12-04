'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, CheckCircle2 } from 'lucide-react'

type Tier = 'economico' | 'caprichado'

interface View {
  conectado: boolean
  last4: string | null
  modelTier: Tier
  vozComando: boolean
  usoMes: { audioMinutes: number; transcricoes: number; evolucoes: number; anamneses: number; agente: number; transcricoesWhatsapp: number; comandos: number; estimatedUsd: number }
}

const inputCls = 'w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo'
const errCls = 'text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2'
const primaryBtn = 'h-10 px-5 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50'

function fmtNum(n: number): string {
  return n.toLocaleString('pt-BR')
}

export default function IaConfigPage() {
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const [view, setView] = useState<View | null>(null)
  const [loadError, setLoadError] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [tier, setTier] = useState<Tier>('economico')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [confirmVoz, setConfirmVoz] = useState(false)
  const [vozBusy, setVozBusy] = useState(false)
  const [vozError, setVozError] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/ia/conexao', { cache: 'no-store' })
      const data = await res.json().catch(() => ({})) as View & { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setLoadError(data.error || 'Não foi possível carregar as configurações.')
        return
      }
      setLoadError('')
      setView(data)
      setTier(data.modelTier)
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
    if (!view?.conectado && !apiKey.trim()) { setError('Informe a chave da OpenAI.'); return }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/ia/conexao', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim(), modelTier: tier }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setError(data.error || 'Não foi possível salvar.')
      } else {
        setApiKey('')
        setSaved(true)
        setTimeout(() => { if (mounted.current) setSaved(false) }, 2500)
        await load()
      }
    } catch {
      if (mounted.current) setError('Não foi possível salvar. Verifique sua conexão.')
    }
    if (mounted.current) setBusy(false)
  }

  async function handleRemove() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/ia/conexao', { method: 'DELETE' })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setError(data.error || 'Não foi possível remover a chave.')
      } else {
        setConfirmRemove(false)
        await load()
      }
    } catch {
      if (mounted.current) setError('Não foi possível remover a chave. Verifique sua conexão.')
    }
    if (mounted.current) setBusy(false)
  }

  async function setVoz(ativo: boolean) {
    setVozBusy(true)
    setVozError('')
    try {
      const res = await fetch('/api/ia/voz', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!mounted.current) return
      if (!res.ok) {
        setVozError(data.error || 'Não foi possível salvar.')
      } else {
        setConfirmVoz(false)
        await load()
      }
    } catch {
      if (mounted.current) setVozError('Não foi possível salvar. Verifique sua conexão.')
    }
    if (mounted.current) setVozBusy(false)
  }

  return (
    <div className="p-6 max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/configuracoes" className="p-1.5 rounded-lg hover:bg-porcelana text-tinta-3">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight">Inteligência artificial</h1>
      </div>

      {loadError && (
        <div role="alert" className={`${errCls} mb-4 flex items-center justify-between gap-3`}>
          <span>{loadError}</span>
          {view === null && (
            <button type="button" onClick={load}
              className="shrink-0 h-8 px-3 rounded-lg border border-red-200 text-red-700 text-sm hover:bg-red-100">
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {view === null && !loadError ? (
        <div className="flex justify-center py-8">
          <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      ) : view !== null && (
        <div className="space-y-4">
          <form onSubmit={handleSave} className="bg-white rounded-xl border border-linha p-5 space-y-4">
            <p className="text-sm font-semibold text-tinta">Chave da OpenAI</p>

            {view.conectado && (
              <p className="flex items-center gap-1.5 text-sm text-[#10B981] font-medium">
                <CheckCircle2 className="w-4 h-4" />
                Conectado · chave sk-…{view.last4}
              </p>
            )}

            <div>
              <label htmlFor="ia-chave" className="block text-sm font-medium text-tinta mb-1">
                {view.conectado ? 'Trocar a chave (opcional)' : 'Chave de API'}
              </label>
              <input id="ia-chave" type="password" value={apiKey} onChange={e => setApiKey(e.target.value)}
                autoComplete="off" placeholder="Cole aqui a chave da OpenAI"
                disabled={busy} className={inputCls} />
            </div>

            <div>
              <label htmlFor="ia-modelo" className="block text-sm font-medium text-tinta mb-1">Modelo para organizar</label>
              <select id="ia-modelo" value={tier} onChange={e => setTier(e.target.value as Tier)}
                disabled={busy} className={inputCls}>
                <option value="economico">Econômico (padrão)</option>
                <option value="caprichado">Mais caprichado</option>
              </select>
            </div>

            {error && <p role="alert" className={errCls}>{error}</p>}

            <div className="flex items-center gap-2">
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy ? 'Salvando...' : 'Salvar'}
              </button>
              {view.conectado && !confirmRemove && (
                <button type="button" disabled={busy} onClick={() => setConfirmRemove(true)}
                  className="h-10 px-4 rounded-lg border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 disabled:opacity-50">
                  Remover
                </button>
              )}
              {saved && (
                <span className="flex items-center gap-1.5 text-sm text-[#10B981] font-medium">
                  <CheckCircle2 className="w-4 h-4" /> Salvo
                </span>
              )}
            </div>

            {confirmRemove && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
                <p className="text-sm text-red-700">
                  Remover a chave? Gravar e organizar com IA deixam de funcionar até cadastrar outra chave.
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={handleRemove} disabled={busy}
                    className="h-9 px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50">
                    {busy ? 'Removendo...' : 'Sim, remover'}
                  </button>
                  <button type="button" onClick={() => setConfirmRemove(false)} disabled={busy}
                    className="h-9 px-4 rounded-lg border border-linha text-sm text-tinta-2 hover:bg-porcelana disabled:opacity-50">
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </form>

          {view.conectado && (
            <div className="bg-white rounded-xl border border-linha p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-tinta">Comando de voz — Ok Dental</p>
                <button type="button" role="switch" aria-checked={view.vozComando} aria-label="Comando de voz — Ok Dental"
                  disabled={vozBusy}
                  onClick={() => (view.vozComando ? setVoz(false) : setConfirmVoz(true))}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${view.vozComando ? 'bg-petroleo' : 'bg-linha'}`}>
                  <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${view.vozComando ? 'translate-x-5' : ''}`} />
                </button>
              </div>
              <p className="text-xs text-tinta-3">
                Cada computador ativa o Ok Dental no menu do usuário. Funciona apenas no Chrome.
              </p>
              {vozError && <p role="alert" className={errCls}>{vozError}</p>}
              {confirmVoz && (
                <div role="dialog" aria-label="Ativar o Ok Dental" className="bg-porcelana-2 border border-linha rounded-lg p-3 space-y-2">
                  <p className="text-sm text-tinta">
                    Enquanto o Ok Dental estiver ativo, o Chrome escuta o consultório e o áudio passa pelo serviço de
                    voz do Google. Ative apenas se a clínica concordar.
                  </p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setVoz(true)} disabled={vozBusy}
                      className="h-9 px-4 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
                      {vozBusy ? 'Ativando...' : 'Ativar'}
                    </button>
                    <button type="button" onClick={() => setConfirmVoz(false)} disabled={vozBusy}
                      className="h-9 px-4 rounded-lg border border-linha text-sm text-tinta-2 hover:bg-porcelana disabled:opacity-50">
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="bg-white rounded-xl border border-linha p-5 space-y-3">
            <p className="text-sm font-semibold text-tinta">Uso do mês</p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-tinta-3">Minutos de áudio</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.audioMinutes)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Organizações de evolução</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.evolucoes)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Preenchimentos de anamnese</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.anamneses)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Respostas do agente no WhatsApp</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.agente)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Áudios do WhatsApp transcritos</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.transcricoesWhatsapp)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Comandos de voz</dt>
                <dd className="text-tinta font-medium">{fmtNum(view.usoMes.comandos)}</dd>
              </div>
              <div>
                <dt className="text-tinta-3">Custo estimado</dt>
                <dd className="text-tinta font-medium">US$ {view.usoMes.estimatedUsd.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd>
              </div>
            </dl>
            <p className="text-xs text-tinta-3">Estimativa; o valor real é o da fatura da OpenAI.</p>
          </div>

          <p className="text-xs text-tinta-3 bg-porcelana-2 border border-linha rounded-lg px-3 py-2">
            Por padrão, segundo a política da OpenAI para a API, os dados enviados não são usados para treinar
            modelos. Para atender à LGPD, a clínica deve aceitar o contrato de tratamento de dados (DPA) da OpenAI
            na conta dela.
          </p>
          <p className="text-xs text-tinta-3 bg-porcelana-2 border border-linha rounded-lg px-3 py-2">
            &quot;Ditar&quot; usa o serviço de voz do navegador ou do celular (Google ou Apple) e pode enviar o áudio a
            eles. Para mais controle, prefira &quot;Gravar&quot;, que usa a OpenAI, coberta pelo DPA da clínica.
          </p>
        </div>
      )}
    </div>
  )
}
