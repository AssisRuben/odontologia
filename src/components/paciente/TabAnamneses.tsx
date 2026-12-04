'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { usePode } from '@/lib/acesso/tela'
import { Plus, X, ChevronDown, ChevronUp, ClipboardList, Wand2, Loader2 } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { BarraVoz } from '@/components/ia/BarraVoz'
import { useIaStatus } from '@/components/ia/useIaStatus'
import { mesclarAnamnese, conflitosAnamnese, linhasNovas, type IaAnamnese } from '@/lib/ia/anamnese/respostas'
import { appendText } from '@/lib/ia/texto'
import { acharModelo, modeloPadrao, estadoOrganizacao } from '@/lib/ia/anamnese/modelo'
import { useAlvoVoz, useVozStore, type AlvoVoz } from '@/store/vozStore'
import { useClinicStore } from '@/store/clinicStore'
import type { AnamnesisTemplate, AnamnesisQuestion } from '@/types'

interface Anamnese {
  id: string
  patient_id: string
  template_id: string | null
  answers: Record<string, string>
  notes: string | null
  ai_used: boolean
  created_at: string
  template?: AnamnesisTemplate
}

interface Props {
  patientId: string
  clinicId: string
}

export function TabAnamneses({ patientId, clinicId }: Props) {
  const podeEscrever = usePode('prontuario', 'write')
  const permissoesCarregadas = useClinicStore((s) => s.permissoes !== null)
  const [anamneses, setAnamneses]   = useState<Anamnese[]>([])
  const [templates, setTemplates]   = useState<AnamnesisTemplate[]>([])
  const [loading, setLoading]       = useState(true)
  const [showModal, setShowModal]   = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [modeloInicialId, setModeloInicialId] = useState('')
  const [modalKey, setModalKey] = useState(0)
  const showModalRef = useRef(false)
  useEffect(() => { showModalRef.current = showModal }, [showModal])
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function abrirModal(modeloFalado?: string | null) {
    const t = (modeloFalado ? acharModelo(templates, modeloFalado) : null) ?? modeloPadrao(templates)
    setModeloInicialId(t?.id ?? '')
    setModalKey(k => k + 1)
    setShowModal(true)
  }

  async function load() {
    const supabase = createClient()
    const [aRes, tRes] = await Promise.all([
      supabase.from('anamneses').select('*, template:anamnesis_templates(*)').eq('patient_id', patientId).order('created_at', { ascending: false }),
      supabase.from('anamnesis_templates').select('*').eq('clinic_id', clinicId).order('name'),
    ])
    if (aRes.data) setAnamneses(aRes.data)
    if (tRes.data) setTemplates(tRes.data)
    setLoading(false)
  }

  useEffect(() => { load() }, [patientId]) // eslint-disable-line react-hooks/exhaustive-deps

  // ?voz=anamnese (assistente Ok Dental): abre o modal e limpa voz/modelo da URL.
  const vozParam = searchParams.get('voz')
  const modeloParam = searchParams.get('modelo')
  useEffect(() => {
    if (vozParam !== 'anamnese') return
    // Sem permissão (já carregada) para escrever no prontuário: só limpa voz/modelo da URL (mantém a aba).
    const semPermissao = permissoesCarregadas && !podeEscrever
    if (!semPermissao) {
      if (loading || !podeEscrever) return
      if (showModalRef.current) {
        // Já aberto: não remonta (preserva o que foi ditado); só aplica o modelo pedido.
        if (modeloParam) useVozStore.getState().alvo?.trocarModelo?.(modeloParam)
      } else {
        abrirModal(modeloParam)
      }
    }
    const params = new URLSearchParams(searchParams.toString())
    params.delete('voz')
    params.delete('modelo')
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname)
  }, [vozParam, modeloParam, loading, podeEscrever, permissoesCarregadas]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return (
    <div className="flex justify-center py-16">
      <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
    </div>
  )

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-tinta-3">{anamneses.length} anamnese(s) registrada(s)</p>
        {podeEscrever && (
          <button onClick={() => abrirModal()}
            className="flex items-center gap-1.5 px-4 h-9 bg-petroleo text-white text-sm font-medium rounded-lg hover:bg-petroleo-escuro transition-colors">
            <Plus className="w-4 h-4" /> Nova anamnese
          </button>
        )}
      </div>

      {anamneses.length === 0 ? (
        <div className="bg-white rounded-xl border border-linha flex flex-col items-center justify-center h-48 gap-3">
          <ClipboardList className="w-10 h-10 text-linha-forte" />
          <p className="text-sm text-tinta-3">Nenhuma anamnese preenchida ainda.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {anamneses.map((a) => {
            const expanded = expandedId === a.id
            const questions: AnamnesisQuestion[] = a.template?.questions || []
            return (
              <div key={a.id} className="bg-white rounded-xl border border-linha overflow-hidden">
                <button
                  onClick={() => setExpandedId(expanded ? null : a.id)}
                  className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-porcelana-2 transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-tinta">
                      {a.template?.name || 'Anamnese'}
                    </p>
                    <p className="text-xs text-tinta-3 mt-0.5">
                      {format(parseISO(a.created_at), "d 'de' MMMM 'de' yyyy", { locale: ptBR })}
                      {' · '}{questions.length} pergunta(s)
                    </p>
                  </div>
                  {expanded ? <ChevronUp className="w-4 h-4 text-tinta-3" /> : <ChevronDown className="w-4 h-4 text-tinta-3" />}
                </button>

                {expanded && (
                  <div className="px-5 pb-4 border-t border-porcelana space-y-3 pt-4">
                    {questions.map((q) => (
                      <div key={q.id}>
                        <p className="text-xs font-medium text-tinta-3 mb-0.5">{q.text}</p>
                        <p className="text-sm text-tinta">{a.answers[q.id] || '—'}</p>
                      </div>
                    ))}
                    {a.notes && (
                      <div className="mt-2 pt-3 border-t border-porcelana">
                        <p className="text-xs font-medium text-tinta-3 mb-0.5">Observações</p>
                        <p className="text-sm text-tinta-2">{a.notes}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {showModal && (
        <ModalNovaAnamnese
          key={modalKey}
          modeloInicialId={modeloInicialId}
          patientId={patientId}
          clinicId={clinicId}
          templates={templates}
          onClose={() => setShowModal(false)}
          onSaved={() => { setShowModal(false); load() }}
        />
      )}
    </div>
  )
}

// ─── Modal nova anamnese ──────────────────────────────────────────────────────

// Respostas, selos "IA" e ai_used andam juntos: o preenchimento da IA é calculado
// sobre o estado atual (inclusive cliques feitos durante a requisição).
interface Respostas {
  answers: Record<string, string>
  iaIds: string[]
  aiUsed: boolean
}

const RESPOSTAS_VAZIAS: Respostas = { answers: {}, iaIds: [], aiUsed: false }

function ModalNovaAnamnese({ patientId, clinicId, templates, modeloInicialId, onClose, onSaved }: {
  patientId: string
  clinicId: string
  templates: AnamnesisTemplate[]
  modeloInicialId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [selectedTemplateId, setSelectedTemplateId] = useState(modeloInicialId || modeloPadrao(templates)?.id || '')
  const [respostas, setRespostas] = useState<Respostas>(RESPOSTAS_VAZIAS)
  const { answers, iaIds, aiUsed } = respostas
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [erroSalvar, setErroSalvar] = useState('')
  const { conectado, carregando: carregandoIa } = useIaStatus()
  const [ditado, setDitado] = useState('')
  const [vozOcupada, setVozOcupada] = useState(false)
  const [preenchendo, setPreenchendo] = useState(false)
  const [erroIa, setErroIa] = useState('')

  const template = templates.find(t => t.id === selectedTemplateId)
  // Respostas mais recentes, para comparar com a fala quando a IA responder.
  const answersRef = useRef(answers)
  useEffect(() => { answersRef.current = answers }, [answers])

  function setResposta(id: string, valor: string) {
    setRespostas(r => ({ ...r, answers: { ...r.answers, [id]: valor }, iaIds: r.iaIds.filter(x => x !== id) }))
  }

  // Estado mais recente para o assistente de voz (que lê/chama a cada evento).
  const ditadoRef = useRef(ditado)
  const notesRef = useRef(notes)
  const templateIdRef = useRef(selectedTemplateId)
  const organizadoRef = useRef<{ ditado: string | null; templateId: string | null }>({ ditado: null, templateId: null })
  useEffect(() => { ditadoRef.current = ditado }, [ditado])
  useEffect(() => { notesRef.current = notes }, [notes])
  useEffect(() => { templateIdRef.current = selectedTemplateId }, [selectedTemplateId])

  const preenchendoRef = useRef(false)
  const savingRef = useRef(false)

  function trocarModelo(id: string) {
    templateIdRef.current = id
    setSelectedTemplateId(id)
    setRespostas(RESPOSTAS_VAZIAS)
  }

  async function handlePreencher(): Promise<{ ok: boolean; mensagem?: string }> {
    const falhou = 'Não foi possível organizar agora. Tente de novo.'
    if (preenchendoRef.current || savingRef.current) return { ok: false, mensagem: 'Aguarde, salvando…' }
    preenchendoRef.current = true
    const ditadoEnviado = ditadoRef.current
    const templateEnviado = templateIdRef.current
    setErroIa('')
    setPreenchendo(true)
    try {
      const res = await fetch('/api/ia/anamnese/preencher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: templateEnviado, texto: ditadoEnviado }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || typeof j.respostas !== 'object' || j.respostas === null) {
        const msg = typeof j.error === 'string' ? j.error : falhou
        setErroIa(msg)
        return { ok: false, mensagem: msg }
      }
      // Modelo trocado enquanto a IA respondia: a resposta não vale mais.
      if (templateIdRef.current !== templateEnviado) return { ok: false, mensagem: 'O modelo mudou durante o preenchimento. Tente de novo.' }
      const ia: IaAnamnese = {
        respostas: j.respostas,
        observacoes: typeof j.observacoes === 'string' ? j.observacoes : null,
      }
      setRespostas(r => {
        const m = mesclarAnamnese(r.answers, '', ia)
        return {
          answers: m.answers,
          iaIds: [...new Set([...r.iaIds, ...m.preenchidas])],
          aiUsed: r.aiUsed || m.preenchidas.length > 0 || !!ia.observacoes,
        }
      })
      const avisos = conflitosAnamnese(answersRef.current, ia, templates.find(t => t.id === templateEnviado)?.questions ?? [])
      const extra = [ia.observacoes, ...avisos].filter(Boolean).join('\n') || null
      const novas = linhasNovas(notesRef.current, extra)
      if (novas) {
        notesRef.current = mesclarAnamnese({}, notesRef.current, { respostas: {}, observacoes: novas }).notes
        setNotes(notesRef.current)
      }
      organizadoRef.current = { ditado: ditadoEnviado, templateId: templateEnviado }
      return { ok: true }
    } catch {
      setErroIa(falhou)
      return { ok: false, mensagem: falhou }
    } finally {
      preenchendoRef.current = false
      setPreenchendo(false)
    }
  }

  async function handleSave(): Promise<{ ok: boolean; mensagem?: string }> {
    if (preenchendoRef.current || savingRef.current) return { ok: false, mensagem: 'Aguarde, salvando…' }
    savingRef.current = true
    setSaving(true)
    setErroSalvar('')
    let error: { message: string } | null
    try {
      const supabase = createClient()
      ;({ error } = await supabase.from('anamneses').insert({
        clinic_id: clinicId,
        patient_id: patientId,
        template_id: selectedTemplateId || null,
        answers,
        notes: notes || null,
        ai_used: aiUsed,
      }))
    } catch (e) {
      error = { message: e instanceof Error ? e.message : 'falha de conexão' }
    } finally {
      savingRef.current = false
      setSaving(false)
    }
    if (error) {
      const msg = `Erro ao salvar: ${error.message}`
      setErroSalvar(msg)
      return { ok: false, mensagem: msg }
    }
    onSaved()
    return { ok: true }
  }

  // Alvo de voz: sempre registrado enquanto o modal está aberto; usa refs para refletir o estado mais recente.
  const respostasRef = useRef(respostas)
  useEffect(() => { respostasRef.current = respostas }, [respostas])
  const acoesRef = useRef({ handlePreencher, handleSave, onClose, templates })
  useEffect(() => { acoesRef.current = { handlePreencher, handleSave, onClose, templates } })
  const alvo = useMemo<AlvoVoz>(() => ({
    tipo: 'anamnese',
    pacienteId: patientId,
    sujo: () =>
      ditadoRef.current.trim() !== '' ||
      notesRef.current.trim() !== '' ||
      Object.values(respostasRef.current.answers).some(v => v.trim() !== ''),
    precisaOrganizar: () =>
      estadoOrganizacao(ditadoRef.current, organizadoRef.current.ditado, templateIdRef.current, organizadoRef.current.templateId).precisaOrganizar,
    ditar: (t) => { ditadoRef.current = appendText(ditadoRef.current, t); setDitado(ditadoRef.current) },
    organizar: () => acoesRef.current.handlePreencher(),
    salvar: () => acoesRef.current.handleSave(),
    cancelar: () => acoesRef.current.onClose(),
    trocarModelo: (nome) => {
      const t = acharModelo(acoesRef.current.templates, nome)
      if (!t || preenchendoRef.current) return false
      trocarModelo(t.id)
      return true
    },
  }), [patientId])
  useAlvoVoz(alvo)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-linha shrink-0">
          <h2 className="text-base font-semibold text-tinta">Nova anamnese</h2>
          <button onClick={onClose} className="p-1 rounded text-tinta-4 hover:text-tinta-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {templates.length > 1 && (
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Modelo</label>
              <select value={selectedTemplateId} disabled={preenchendo}
                onChange={e => trocarModelo(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white disabled:opacity-50">
                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}

          {templates.length === 0 && (
            <p className="text-sm text-tinta-3 bg-porcelana-2 rounded-lg p-3">
              Nenhum modelo de anamnese cadastrado. Crie um em Configurações → Modelos de anamnese.
            </p>
          )}

          {template && (
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Preencher por voz</label>
              <div className="mb-2">
                <BarraVoz
                  gravarDisponivel={carregandoIa ? null : conectado}
                  onTexto={(t) => (conectado ? setDitado((d) => appendText(d, t)) : setNotes((n) => appendText(n, t)))}
                  disabled={preenchendo || saving}
                  onOcupado={setVozOcupada}
                />
              </div>
              {conectado && (<>
              <textarea value={ditado} readOnly={preenchendo} onChange={e => setDitado(e.target.value)} rows={3}
                placeholder="Dite ou escreva as respostas do paciente..."
                className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none" />
              <button type="button" onClick={handlePreencher}
                disabled={preenchendo || saving || vozOcupada || !selectedTemplateId || !ditado.trim()}
                className="mt-2 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-petroleo bg-petroleo-50 text-sm font-medium text-petroleo hover:bg-petroleo-100 disabled:opacity-50">
                {preenchendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {preenchendo ? 'Preenchendo…' : 'Preencher com IA'}
              </button>
              {erroIa && <p className="mt-1.5 text-sm text-red-600">{erroIa}</p>}
              </>)}
            </div>
          )}

          {template?.questions.map((q) => (
            <div key={q.id}>
              <label className="block text-sm font-medium text-tinta mb-1">
                {q.text}
                {iaIds.includes(q.id) && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-petroleo-50 text-petroleo text-[10px] font-semibold align-middle">IA</span>
                )}
              </label>
              {q.type === 'yesno' ? (
                <div className="flex gap-2">
                  {['Sim', 'Não'].map(opt => (
                    <button key={opt} type="button"
                      onClick={() => setResposta(q.id, opt)}
                      className={`px-4 h-9 rounded-lg border text-sm font-medium transition-colors ${answers[q.id] === opt ? 'bg-petroleo text-white border-petroleo' : 'border-linha text-tinta-2 hover:border-petroleo'}`}>
                      {opt}
                    </button>
                  ))}
                </div>
              ) : q.type === 'options' ? (
                <div className="flex flex-wrap gap-2">
                  {(q.options || []).map(opt => (
                    <button key={opt} type="button"
                      onClick={() => setResposta(q.id, opt)}
                      className={`px-3 h-8 rounded-lg border text-sm transition-colors ${answers[q.id] === opt ? 'bg-petroleo text-white border-petroleo' : 'border-linha text-tinta-2 hover:border-petroleo'}`}>
                      {opt}
                    </button>
                  ))}
                </div>
              ) : (
                <textarea value={answers[q.id] || ''} onChange={e => setResposta(q.id, e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none" />
              )}
            </div>
          ))}

          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Observações gerais</label>
            <textarea value={notes} readOnly={preenchendo} onChange={e => setNotes(e.target.value)} rows={3}
              placeholder="Observações adicionais..."
              className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none" />
          </div>
        </div>

        {erroSalvar && <p className="px-5 pt-3 text-sm text-red-600">{erroSalvar}</p>}
        <div className="p-5 border-t border-linha flex gap-3 shrink-0">
          <button onClick={onClose}
            className="flex-1 h-10 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana">
            Cancelar
          </button>
          <button onClick={handleSave} disabled={saving || preenchendo || vozOcupada || templates.length === 0}
            className="flex-1 h-10 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
            {saving ? 'Salvando...' : 'Salvar anamnese'}
          </button>
        </div>
      </div>
    </div>
  )
}
