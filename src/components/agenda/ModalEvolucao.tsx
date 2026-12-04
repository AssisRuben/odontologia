'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { X, CheckCircle2, ImagePlus, Trash2, ChevronLeft, ChevronRight, Wand2, Undo2, Loader2 } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { BarraVoz } from '@/components/ia/BarraVoz'
import { ListaSugestoes } from '@/components/ia/ListaSugestoes'
import { useIaStatus } from '@/components/ia/useIaStatus'
import { appendText } from '@/lib/ia/texto'
import { dataRetorno, type Sugestao } from '@/lib/ia/evolucao/sugestoes'
import { ModalBaixaMaterial } from '@/components/kits/ModalBaixaMaterial'
import type { Appointment, Professional } from '@/types'
import { inicioEvolucao } from '@/lib/pacientes/novaEvolucao'
import { useAlvoVoz, useVozStore, type AlvoVoz } from '@/store/vozStore'
import { comPendencias } from '@/lib/voz/pendencias'

interface Evolution {
  id: string
  date: string
  description: string
  ai_used: boolean
  professional?: { name: string; color: string }
}

interface ModalEvolucaoProps {
  open: boolean
  /** Consulta da evolução (pela agenda). Pelo prontuário vem nula, com o paciente em `paciente`. */
  appointment: Appointment | null
  paciente?: { id: string; name: string }
  /** Dentista já escolhido quando não há consulta. */
  profissionalInicial?: string
  professionals: Professional[]
  clinicId: string
  onClose: () => void
  onSaved: (retorno: { data: string; motivo: string; professionalId: string } | null) => void
}

export function ModalEvolucao({ open, appointment, paciente, profissionalInicial, professionals, onClose, onSaved }: ModalEvolucaoProps) {
  const inicio = inicioEvolucao({ appointment, paciente, profissionalInicial, hoje: new Date() })
  const { patientId, appointmentId } = inicio
  const [professionalId, setProfessionalId] = useState(inicio.professionalId)
  const [date, setDate] = useState(inicio.date)
  const [description, setDescription] = useState('')
  const [images, setImages] = useState<{ file: File; preview: string }[]>([])
  const [pastEvolutions, setPastEvolutions] = useState<Evolution[]>([])
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [organizando, setOrganizando] = useState(false)
  const [vozOcupada, setVozOcupada] = useState(false)
  const [textoOriginal, setTextoOriginal] = useState<string | null>(null)
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([])
  const [marcadas, setMarcadas] = useState<boolean[]>([])
  const [aiUsed, setAiUsed] = useState(false)
  const { conectado, carregando: carregandoIa } = useIaStatus()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const [fila, setFila] = useState<string[]>([])
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const montado = useRef(true)
  const retornoRef = useRef<{ data: string; motivo: string; professionalId: string } | null>(null)
  // Estado mais recente para o assistente de voz (que lê/chama a cada evento) e travas contra ações concorrentes.
  const descRef = useRef('')
  const organizadoRef = useRef<string | null>(null) // texto mostrado após a última organização
  const savingRef = useRef(false)
  const organizandoRef = useRef(false)
  useEffect(() => { descRef.current = description }, [description])

  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setProfessionalId(inicio.professionalId)
    setDate(inicio.date)
    setDescription('')
    descRef.current = ''
    organizadoRef.current = null
    savingRef.current = false
    organizandoRef.current = false
    setImages([])
    setLoading(false)
    setSuccess(false)
    setError('')
    setOrganizando(false)
    setTextoOriginal(null)
    setSugestoes([])
    setMarcadas([])
    setAiUsed(false)

    async function loadPast() {
      const supabase = createClient()
      const { data } = await supabase
        .from('evolutions')
        .select('*, professional:professionals(name, color)')
        .eq('patient_id', patientId)
        .order('date', { ascending: false })
        .limit(6)
      if (data) setPastEvolutions(data)
    }
    loadPast()
  }, [open, appointment, patientId, inicio.professionalId, inicio.date])

  // Alvo de voz: registrado enquanto o modal está aberto e editável (por voz ou por clique, na ficha ou na agenda).
  const acoesRef = useRef({ handleOrganizar, handleSave, onClose })
  useEffect(() => { acoesRef.current = { handleOrganizar, handleSave, onClose } })
  const alvo = useMemo<AlvoVoz>(() => ({
    tipo: 'evolucao',
    pacienteId: patientId,
    sujo: () => descRef.current.trim() !== '',
    precisaOrganizar: () => descRef.current.trim() !== '' && descRef.current !== organizadoRef.current,
    ditar: (t) => { descRef.current = appendText(descRef.current, t); setDescription(descRef.current) },
    organizar: () => acoesRef.current.handleOrganizar(),
    salvar: () => acoesRef.current.handleSave(),
    cancelar: () => acoesRef.current.onClose(),
  }), [patientId])
  useAlvoVoz(open && !success && fila.length === 0 ? alvo : null)

  if (!open) return null

  const patientName = inicio.patientName

  // Evolução já salva: só a janela de baixa de material fica na tela.
  if (fila.length > 0) return <ModalBaixaMaterial key={fila[0]} treatmentId={fila[0]} onClose={proximaBaixa} />

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    const newImages = files.map((file) => ({ file, preview: URL.createObjectURL(file) }))
    setImages((prev) => [...prev, ...newImages])
    e.target.value = ''
  }

  function removeImage(index: number) {
    setImages((prev) => {
      URL.revokeObjectURL(prev[index].preview)
      return prev.filter((_, i) => i !== index)
    })
  }

  function scrollSlider(dir: 'left' | 'right') {
    if (sliderRef.current) {
      sliderRef.current.scrollBy({ left: dir === 'left' ? -160 : 160, behavior: 'smooth' })
    }
  }

  async function handleSave(): Promise<{ ok: boolean; mensagem?: string }> {
    if (savingRef.current || organizandoRef.current) return { ok: false, mensagem: 'Aguarde…' }
    const texto = descRef.current.trim()
    if (!texto) {
      const msg = 'Descreva a evolução antes de salvar.'
      setError(msg)
      return { ok: false, mensagem: msg }
    }
    savingRef.current = true
    setError('')
    setLoading(true)

    const escolhidas = sugestoes.filter((_, k) => marcadas[k])
    const retornoSug = escolhidas.find((x) => x.acao.tipo === 'retorno')
    const acoes = escolhidas.map((x) => x.acao).filter((a) => a.tipo !== 'retorno')

    let res: Response
    try {
      res = await fetch('/api/evolucoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId,
          appointmentId,
          professionalId,
          date,
          description: texto,
          images: [],
          aiUsed,
          acoes,
        }),
      })
    } catch {
      const msg = 'Erro ao salvar. Verifique a conexão e tente de novo.'
      savingRef.current = false
      setError(msg)
      setLoading(false)
      return { ok: false, mensagem: msg }
    }
    const j = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = typeof j.error === 'string' ? j.error : 'Erro ao salvar. Tente de novo.'
      savingRef.current = false
      setError(msg)
      setLoading(false)
      return { ok: false, mensagem: msg }
    }

    setSuccess(true)
    const retorno =
      retornoSug && retornoSug.acao.tipo === 'retorno'
        ? { data: dataRetorno(date, retornoSug.acao.dias), motivo: retornoSug.acao.motivo, professionalId }
        : null

    let ids: string[] = []
    try {
      const r = await fetch(`/api/tratamentos/material/pendentes?paciente=${encodeURIComponent(patientId)}`)
      if (r.ok) {
        const pj = await r.json().catch(() => ({}))
        if (Array.isArray(pj.ids)) ids = pj.ids.filter((x: unknown): x is string => typeof x === 'string')
      }
    } catch {
      ids = []
    }
    // Ok Dental escutando (lido na hora, depois das esperas): baixa e retorno viram pendências, sem abrir janelas.
    if (useVozStore.getState().ativo) {
      // Por voz não abre baixa nem nova consulta: ficam na faixa de pendências do Ok Dental.
      if (ids.length > 0 || retorno) {
        const v = useVozStore.getState()
        v.setPendencias(comPendencias(v.pendencias, { pacienteId: patientId, pacienteNome: inicio.patientName, baixas: ids, retorno }))
      }
      if (!montado.current) return { ok: true }
      setLoading(false)
      onSaved(null)
      timerRef.current = setTimeout(onClose, 1500)
      return { ok: true }
    }
    if (!montado.current) return { ok: true }
    setLoading(false)
    if (ids.length === 0) {
      onSaved(retorno)
      timerRef.current = setTimeout(onClose, 1500)
      return { ok: true }
    }
    // O pai fecha este modal no onSaved; só avisa depois das baixas.
    retornoRef.current = retorno
    setFila(ids)
    return { ok: true }
  }

  function proximaBaixa() {
    if (fila.length <= 1) {
      onSaved(retornoRef.current)
      onClose()
      return
    }
    setFila((f) => f.slice(1))
  }

  async function handleOrganizar(): Promise<{ ok: boolean; mensagem?: string }> {
    const falhou = 'Não foi possível organizar agora. Tente de novo.'
    if (organizandoRef.current || savingRef.current) return { ok: false, mensagem: 'Aguarde…' }
    // Texto enviado à IA: a resposta só vale se ele não mudou durante a organização.
    const enviado = descRef.current
    if (!enviado.trim()) {
      const msg = 'Descreva a evolução antes de organizar.'
      setError(msg)
      return { ok: false, mensagem: msg }
    }
    organizandoRef.current = true
    setError('')
    setOrganizando(true)
    try {
      const res = await fetch('/api/ia/evolucao/organizar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientId, texto: enviado }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || typeof j.texto !== 'string') {
        const msg = typeof j.error === 'string' ? j.error : falhou
        setError(msg)
        return { ok: false, mensagem: msg }
      }
      if (descRef.current !== enviado) return { ok: false, mensagem: 'O texto mudou durante a organização. Tente de novo.' }
      const novas: Sugestao[] = Array.isArray(j.sugestoes) ? j.sugestoes : []
      // Organizar de novo mantém o texto de antes da primeira organização.
      setTextoOriginal((o) => o ?? enviado)
      descRef.current = j.texto
      organizadoRef.current = j.texto
      setDescription(j.texto)
      setSugestoes(novas)
      setMarcadas(novas.map(() => true))
      setAiUsed(true)
      return { ok: true }
    } catch {
      setError(falhou)
      return { ok: false, mensagem: falhou }
    } finally {
      organizandoRef.current = false
      setOrganizando(false)
    }
  }

  function handleDesfazer() {
    if (textoOriginal === null) return
    descRef.current = textoOriginal
    setDescription(textoOriginal)
    setTextoOriginal(null)
    setSugestoes([])
    setMarcadas([])
    setAiUsed(false)
  }

  function toggleSugestao(i: number) {
    setMarcadas((prev) => prev.map((m, k) => (k === i ? !m : m)))
  }

  const nMarcadas = marcadas.filter(Boolean).length

  const selectedProf = professionals.find((p) => p.id === professionalId)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={!success ? onClose : undefined} />

      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xl mx-4 max-h-[92vh] overflow-y-auto">

        {/* Sucesso */}
        {success && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-white rounded-2xl gap-3">
            <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-green-500" />
            </div>
            <p className="text-base font-semibold text-tinta">Evolução registrada!</p>
            <p className="text-sm text-tinta-3">{patientName}</p>
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-linha">
          <div>
            <p className="text-xs font-medium text-tinta-3 uppercase tracking-wide">Evolução clínica</p>
            <h2 className="text-lg font-bold text-tinta leading-tight">{patientName}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-tinta-4 hover:text-tinta-2 hover:bg-porcelana">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">

          {/* Dentista (slider horizontal) */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-2">Dentista</label>
            <div className="relative flex items-center gap-1">
              {professionals.length > 3 && (
                <button
                  type="button"
                  onClick={() => scrollSlider('left')}
                  className="shrink-0 p-1 rounded-lg border border-linha bg-white text-tinta-3 hover:bg-porcelana"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              <div
                ref={sliderRef}
                className="flex gap-2 overflow-x-auto flex-1 scroll-smooth"
                style={{ scrollbarWidth: 'none' }}
              >
                {professionals.map((prof) => {
                  const active = prof.id === professionalId
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => setProfessionalId(prof.id)}
                      className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-medium transition-all"
                      style={{
                        borderColor: active ? prof.color : '#E1E7E8',
                        backgroundColor: active ? prof.color + '18' : 'white',
                        color: active ? prof.color : '#33444C',
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: prof.color }}
                      />
                      {prof.name}
                    </button>
                  )
                })}
              </div>
              {professionals.length > 3 && (
                <button
                  type="button"
                  onClick={() => scrollSlider('right')}
                  className="shrink-0 p-1 rounded-lg border border-linha bg-white text-tinta-3 hover:bg-porcelana"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Data */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Data</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
            />
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">
              Descreva a evolução do tratamento desse paciente
            </label>
            <div className="mb-2">
              <BarraVoz
                gravarDisponivel={carregandoIa ? null : conectado}
                onTexto={(t) => setDescription((d) => appendText(d, t))}
                disabled={loading || organizando}
                onOcupado={setVozOcupada}
              />
            </div>
            <textarea
              value={description}
              readOnly={organizando}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Paciente compareceu para limpeza. Foram realizados procedimentos de profilaxia e aplicação de flúor. Sem intercorrências..."
              rows={5}
              className="w-full px-3 py-2.5 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none"
            />
            {conectado && (description.trim() || textoOriginal !== null) && (
              <div className="flex flex-wrap gap-2 mt-2">
                {description.trim() && (
                  <button
                    type="button"
                    onClick={handleOrganizar}
                    disabled={organizando || loading || vozOcupada}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-petroleo bg-petroleo-50 text-sm font-medium text-petroleo hover:bg-petroleo-100 disabled:opacity-50"
                  >
                    {organizando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    {organizando ? 'Organizando…' : 'Organizar com IA'}
                  </button>
                )}
                {textoOriginal !== null && (
                  <button
                    type="button"
                    onClick={handleDesfazer}
                    disabled={organizando || loading}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-linha bg-white text-sm font-medium text-tinta-2 hover:bg-porcelana disabled:opacity-50"
                  >
                    <Undo2 className="w-4 h-4" /> Desfazer
                  </button>
                )}
              </div>
            )}
          </div>

          <ListaSugestoes sugestoes={sugestoes} marcadas={marcadas} onToggle={toggleSugestao} />

          {/* Upload de imagens */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-linha-forte text-sm text-tinta-3 hover:border-petroleo hover:text-petroleo hover:bg-petroleo-50 transition-colors w-full justify-center"
            >
              <ImagePlus className="w-4 h-4" />
              Adicionar imagem
            </button>

            {images.length > 0 && (
              <div className="flex gap-2 mt-2 flex-wrap">
                {images.map((img, i) => (
                  <div key={i} className="relative group">
                    <img
                      src={img.preview}
                      alt=""
                      className="w-20 h-20 object-cover rounded-lg border border-linha"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(i)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              {error}
            </div>
          )}

          {/* Salvar */}
          <button
            type="button"
            onClick={handleSave}
            disabled={loading || organizando || vozOcupada}
            className="w-full h-11 rounded-xl bg-petroleo text-white text-sm font-semibold hover:bg-petroleo-escuro transition-colors disabled:opacity-50"
          >
            {loading ? 'Salvando...' : nMarcadas > 0 ? `Salvar e aplicar ${nMarcadas} ${nMarcadas === 1 ? 'sugestão' : 'sugestões'}` : 'Salvar'}
          </button>

          {/* Últimas evoluções */}
          {pastEvolutions.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-tinta-3 uppercase tracking-wide mb-3">
                Últimas evoluções
              </p>
              <div className="space-y-2">
                {pastEvolutions.map((ev) => {
                  const color = ev.professional?.color || '#5E6E75'
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start gap-3 p-3 rounded-xl border border-linha bg-porcelana-2"
                    >
                      <div
                        className="w-1 self-stretch rounded-full shrink-0 mt-0.5"
                        style={{ backgroundColor: color }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-tinta-3 mb-1">
                          {format(parseISO(ev.date), "d MMM yyyy", { locale: ptBR })}
                          {ev.professional && ` · ${ev.professional.name}`}
                        </p>
                        <p className="text-sm text-tinta leading-snug line-clamp-2">
                          {ev.description}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
