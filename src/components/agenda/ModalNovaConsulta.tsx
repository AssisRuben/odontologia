'use client'

import { useState, useEffect, useRef } from 'react'
import { format } from 'date-fns'
import { X, CheckCircle2, Phone, UserPlus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ClockPicker } from './ClockPicker'
import { quartosDaHora } from '@/lib/agenda/quartos'
import { somarMinutos, minutosEntre, minutosAteMeiaNoite } from '@/lib/agenda/duracao'
import { contemTexto } from '@/lib/busca/texto'
import { CampoDuracao } from './CampoDuracao'
import { CampoEtiquetas } from './CampoEtiquetas'
import { mensagemErroEtiquetas, type Etiqueta } from '@/lib/agenda/etiquetas'
import { FormCadastroPaciente } from '@/components/paciente/FormCadastroPaciente'
import type { Patient, Professional, InsurancePlan } from '@/types'
import { formatPhone } from '@/lib/utils'
import { mascaraTelefone, soDigitos } from '@/lib/mascaras'

// Builds an ISO string with the browser's local timezone offset
// e.g. "2026-06-02T13:00:00-03:00" for UTC-3 browsers
function toLocalISO(date: string, time: string): string {
  const off    = new Date().getTimezoneOffset()          // e.g. 180 for UTC-3
  const sign   = off <= 0 ? '+' : '-'
  const hh     = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')
  const mm     = String(Math.abs(off) % 60).padStart(2, '0')
  return `${date}T${time}:00${sign}${hh}:${mm}`
}

interface ModalNovaConsultaProps {
  open: boolean
  onClose: () => void
  onSaved: () => void
  initialDate?: Date
  initialHour?: string
  initialProfessionalId?: string
  initialPatientId?: string
  initialNotes?: string
  clinicId: string
  professionals: Professional[]
  patients: Patient[]
  insurancePlans: InsurancePlan[]
  /** Mostra o atalho e o link para cadastrar paciente novo (quem pode alterar pacientes). */
  podeCadastrarPaciente?: boolean
  /** Avisa quem abriu a janela que um paciente foi cadastrado aqui (para entrar na lista). */
  onPacienteCriado?: (p: Patient) => void
  /** Etiquetas da clínica; sem a lista, o campo Etiquetas não aparece. */
  etiquetas?: Etiqueta[]
  /** Avisa quem abriu a janela que uma etiqueta foi criada aqui. */
  onEtiquetaCriada?: (e: Etiqueta) => void
}

const statusOptions = [
  { value: 'scheduled', label: 'Agendado' },
  { value: 'confirmed', label: 'Confirmado' },
  { value: 'waiting', label: 'Aguardando' },
]

function calcEndTime(start: string): string {
  return somarMinutos(start, 30)
}

export function ModalNovaConsulta({
  open,
  onClose,
  onSaved,
  initialDate,
  initialHour,
  initialProfessionalId,
  initialPatientId,
  initialNotes,
  clinicId,
  professionals,
  patients,
  insurancePlans,
  podeCadastrarPaciente = false,
  onPacienteCriado,
  etiquetas,
  onEtiquetaCriada,
}: ModalNovaConsultaProps) {
  const [patientSearch, setPatientSearch] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)
  const [showPatientList, setShowPatientList] = useState(false)
  const [professionalId, setProfessionalId] = useState(professionals[0]?.id || '')
  const [date, setDate] = useState(initialDate ? format(initialDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'))
  const [startTime, setStartTime] = useState(initialHour || '09:00')
  const [endTime, setEndTime] = useState(calcEndTime(initialHour || '09:00'))
  const [procedure, setProcedure] = useState('')
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState('scheduled')
  const [insurancePlanId, setInsurancePlanId] = useState('')
  const [tagIds, setTagIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null)
  // Duração escolhida pela dentista: mudar o início mantém essa duração (sem escolha, fim = início + 30).
  const [duracaoEscolhida, setDuracaoEscolhida] = useState<number | null>(null)
  // Paciente novo: caixa rápida (nome + telefone) e janela de cadastro completo.
  const [rapido, setRapido] = useState<{ nome: string; telefone: string } | null>(null)
  const [salvandoRapido, setSalvandoRapido] = useState(false)
  const [erroRapido, setErroRapido] = useState('')
  const [cadastroCompleto, setCadastroCompleto] = useState(false)
  const campoPaciente = useRef<HTMLInputElement>(null)
  const focoAutomatico = useRef(false)

  // Reseta o formulário sempre que o modal abre
  useEffect(() => {
    if (open) {
      const start = initialHour || '09:00'
      const paciente = initialPatientId ? patients.find((p) => p.id === initialPatientId) ?? null : null
      setPatientSearch('')
      setSelectedPatient(paciente)
      setShowPatientList(false)
      setProfessionalId(initialProfessionalId || professionals[0]?.id || '')
      setDate(initialDate ? format(initialDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'))
      setStartTime(start)
      setEndTime(calcEndTime(start))
      setProcedure('')
      setNotes(initialNotes ?? '')
      setStatus('scheduled')
      setInsurancePlanId(paciente?.insurance_plan_id || '')
      setTagIds([])
      setLoading(false)
      setError('')
      setSuccess(false)
      setActivePicker(null)
      setDuracaoEscolhida(null)
      setRapido(null)
      setSalvandoRapido(false)
      setErroRapido('')
      setCadastroCompleto(false)
      // Cursor no Paciente, só no computador (no celular o teclado cobriria a janela)
      // e sem abrir a lista: ela abre ao digitar ou clicar.
      if (!initialPatientId && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        requestAnimationFrame(() => {
          focoAutomatico.current = true
          campoPaciente.current?.focus()
          focoAutomatico.current = false
        })
      }
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null

  function escolherPacienteNovo(p: Patient) {
    setSelectedPatient(p)
    setInsurancePlanId(p.insurance_plan_id || '')
    setPatientSearch('')
    setShowPatientList(false)
    setRapido(null)
    setErroRapido('')
    setCadastroCompleto(false)
    onPacienteCriado?.(p)
  }

  async function cadastrarRapido() {
    if (!rapido) return
    const nome = rapido.nome.trim()
    if (!nome) { setErroRapido('Informe o nome do paciente.'); return }
    setSalvandoRapido(true)
    setErroRapido('')
    const { data, error: err } = await createClient().from('patients')
      .insert({ clinic_id: clinicId, name: nome, phone: soDigitos(rapido.telefone) || null })
      .select().single()
    setSalvandoRapido(false)
    if (err || !data) { setErroRapido('Não foi possível cadastrar o paciente. Tente de novo.'); return }
    escolherPacienteNovo(data as Patient)
  }

  const mostrarAtalhoNovo = podeCadastrarPaciente && !initialPatientId && patientSearch.trim().length >= 2

  function mudarInicio(v: string) {
    setStartTime(v)
    setEndTime(duracaoEscolhida ? somarMinutos(v, duracaoEscolhida) : calcEndTime(v))
  }

  const filteredPatients = patients.filter((p) =>
    contemTexto(p.name, patientSearch)
  )

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!selectedPatient) {
      setError('Selecione um paciente.')
      return
    }
    if (!professionalId) {
      setError('Selecione um profissional.')
      return
    }
    if (!clinicId) {
      setError('Clínica não identificada. Recarregue a página.')
      return
    }

    setError('')
    setLoading(true)

    const supabase = createClient()

    // Atualiza plano do paciente se foi alterado
    const planChanged = insurancePlanId !== (selectedPatient.insurance_plan_id || '')
    if (planChanged) {
      await supabase
        .from('patients')
        .update({ insurance_plan_id: insurancePlanId || null })
        .eq('id', selectedPatient.id)
    }

    const payload = {
      clinic_id: clinicId,
      patient_id: selectedPatient.id,
      professional_id: professionalId,
      start_time: toLocalISO(date, startTime),
      end_time:   toLocalISO(date, endTime),
      status,
      procedure: procedure || null,
      notes: notes || null,
      tag_ids: tagIds,
    }

    const { error: insertError } = await supabase.from('appointments').insert(payload)

    if (insertError) {
      setError(mensagemErroEtiquetas(insertError.message ?? '') ?? `Erro ao salvar: ${insertError.message}`)
      setLoading(false)
      return
    }
    setSuccess(true)
    setLoading(false)
    onSaved()
    setTimeout(onClose, 1500)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={!success ? onClose : undefined} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">

        {/* Overlay de sucesso */}
        {success && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-white rounded-xl gap-3">
            <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center">
              <CheckCircle2 className="w-9 h-9 text-green-500" />
            </div>
            <p className="text-base font-semibold text-tinta">Consulta agendada!</p>
            <p className="text-sm text-tinta-3">
              {selectedPatient?.name} — {date.split('-').reverse().join('/')} às {startTime}
            </p>
          </div>
        )}

        <div className="flex items-center justify-between p-5 border-b border-linha">
          <h2 className="text-lg font-semibold text-tinta">Nova consulta</h2>
          <button onClick={onClose} className="p-1 rounded text-tinta-3 hover:text-tinta">
            <X className="w-5 h-5" />
          </button>
        </div>

        {cadastroCompleto && (
          <FormCadastroPaciente
            clinicId={clinicId}
            inicial={{ name: rapido?.nome ?? patientSearch.trim(), phone: rapido?.telefone }}
            onClose={() => setCadastroCompleto(false)}
            onSaved={escolherPacienteNovo}
          />
        )}

        {activePicker && (
          <ClockPicker
            value={activePicker === 'start' ? startTime : endTime}
            onChange={(v) => {
              if (activePicker === 'start') {
                mudarInicio(v)
              } else {
                setEndTime(v)
                setDuracaoEscolhida(null)
              }
            }}
            onClose={() => setActivePicker(null)}
          />
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Paciente */}
          <div className="relative">
            <div className="flex items-baseline justify-between mb-1">
              <label htmlFor="campo-paciente" className="block text-sm font-medium text-tinta">Paciente *</label>
              {podeCadastrarPaciente && !initialPatientId && !selectedPatient && (
                <button
                  type="button"
                  onClick={() => setCadastroCompleto(true)}
                  className="text-xs font-medium text-petroleo hover:underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-petroleo rounded"
                >
                  Cadastrar paciente
                </button>
              )}
            </div>
            <input
              id="campo-paciente"
              ref={campoPaciente}
              type="text"
              value={selectedPatient ? selectedPatient.name : patientSearch}
              onChange={(e) => {
                setPatientSearch(e.target.value)
                setSelectedPatient(null)
                setShowPatientList(true)
                setRapido(null)
                setErroRapido('')
              }}
              onFocus={() => {
                if (focoAutomatico.current) { focoAutomatico.current = false; return }
                setShowPatientList(true)
              }}
              onClick={() => setShowPatientList(true)}
              placeholder="Buscar paciente..."
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
            />
            {showPatientList && !selectedPatient && (filteredPatients.length > 0 || mostrarAtalhoNovo) && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-linha rounded-lg shadow-lg max-h-64 overflow-y-auto">
                {filteredPatients.slice(0, 8).map((p) => {
                  // Como na busca rápida do topo: nome e, embaixo, telefone e convênio.
                  const plano = p.insurance_plan_id ? insurancePlans.find((x) => x.id === p.insurance_plan_id)?.name : undefined
                  return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPatient(p)
                      setInsurancePlanId(p.insurance_plan_id || '')
                      setPatientSearch('')
                      setShowPatientList(false)
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-porcelana focus-visible:bg-porcelana focus-visible:outline-none"
                  >
                    <span className="block text-sm text-tinta truncate">{p.name}</span>
                    {(p.phone || plano) && (
                      <span className="flex items-center gap-2 text-xs text-tinta-3 truncate">
                        {p.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3" aria-hidden="true" />{formatPhone(p.phone)}</span>}
                        {plano && <span>{plano}</span>}
                      </span>
                    )}
                  </button>
                  )
                })}
                {mostrarAtalhoNovo && (
                  <button
                    type="button"
                    onClick={() => {
                      setRapido({ nome: patientSearch.trim(), telefone: '' })
                      setErroRapido('')
                      setShowPatientList(false)
                    }}
                    className="w-full flex items-center gap-2 text-left px-3 py-2.5 border-t border-linha text-sm font-medium text-petroleo hover:bg-porcelana focus-visible:bg-porcelana focus-visible:outline-none"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Cadastrar &ldquo;{patientSearch.trim()}&rdquo; como paciente novo</span>
                  </button>
                )}
              </div>
            )}

            {/* Paciente novo, rápido: só nome e telefone; o resto fica para o prontuário */}
            {rapido && !selectedPatient && (
              <div className="mt-2 p-3 rounded-lg border border-petroleo/30 bg-porcelana space-y-2">
                <p className="text-xs text-tinta-2">Paciente novo. O restante do cadastro pode ser completado depois, no prontuário.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    aria-label="Nome do paciente novo"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); cadastrarRapido() } }}
                    value={rapido.nome}
                    onChange={(e) => setRapido({ ...rapido, nome: e.target.value })}
                    placeholder="Nome completo"
                    className="w-full h-10 px-3 rounded-lg border border-linha text-sm bg-white focus:outline-none focus:ring-2 focus:ring-petroleo"
                  />
                  <input
                    aria-label="Telefone do paciente novo"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); cadastrarRapido() } }}
                    type="tel"
                    inputMode="tel"
                    value={rapido.telefone}
                    onChange={(e) => setRapido({ ...rapido, telefone: mascaraTelefone(e.target.value) })}
                    placeholder="Telefone (00) 00000-0000"
                    className="w-full h-10 px-3 rounded-lg border border-linha text-sm bg-white focus:outline-none focus:ring-2 focus:ring-petroleo"
                  />
                </div>
                {erroRapido && <p role="alert" className="text-xs text-red-600">{erroRapido}</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={cadastrarRapido}
                    disabled={salvandoRapido}
                    className="h-9 px-4 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50"
                  >
                    {salvandoRapido ? 'Cadastrando...' : 'Cadastrar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRapido(null); setErroRapido('') }}
                    className="h-9 px-4 rounded-lg border border-linha text-sm text-tinta-2 hover:bg-white"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Profissional */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Profissional</label>
            <select
              value={professionalId}
              onChange={(e) => setProfessionalId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white"
            >
              {professionals.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Convênio */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Convênio</label>
            <select
              value={insurancePlanId}
              onChange={(e) => setInsurancePlanId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white"
            >
              <option value="">Particular</option>
              {insurancePlans.map((plan) => (
                <option key={plan.id} value={plan.id}>{plan.name}</option>
              ))}
            </select>
          </div>

          {/* Data e horários */}
          <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] gap-3">
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Data</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Início</label>
              <button
                type="button"
                onClick={() => setActivePicker('start')}
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm text-left bg-white text-tinta hover:border-petroleo focus:outline-none focus:ring-2 focus:ring-petroleo transition-colors"
              >
                {startTime}
              </button>
            </div>
            <CampoDuracao
              minutos={minutosEntre(startTime, endTime)}
              maximo={minutosAteMeiaNoite(startTime)}
              onChange={(d) => {
                setDuracaoEscolhida(d)
                setEndTime(somarMinutos(startTime, d))
              }}
            />
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Fim</label>
              <button
                type="button"
                onClick={() => setActivePicker('end')}
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm text-left bg-white text-tinta hover:border-petroleo focus:outline-none focus:ring-2 focus:ring-petroleo transition-colors"
              >
                {endTime}
              </button>
            </div>
          </div>

          {/* Atalhos de 15 em 15 min na hora do início (no celular, evita abrir o relógio) */}
          <div role="group" aria-label="Começar às" className="grid grid-cols-4 gap-2 -mt-1">
            {quartosDaHora(startTime).map((q) => (
              <button
                key={q}
                type="button"
                aria-pressed={q === startTime}
                onClick={() => mudarInicio(q)}
                className={`h-9 rounded-lg border text-sm tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-petroleo ${
                  q === startTime
                    ? 'bg-petroleo border-petroleo text-white font-semibold'
                    : 'bg-white border-linha text-tinta-2 hover:border-petroleo hover:text-tinta'
                }`}
              >
                {q}
              </button>
            ))}
          </div>

          {/* Procedimento */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Procedimento</label>
            <input
              type="text"
              value={procedure}
              onChange={(e) => setProcedure(e.target.value)}
              placeholder="Ex: Limpeza, Extração, Canal..."
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
            />
          </div>

          {/* Status */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white"
            >
              {statusOptions.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          {etiquetas && (
            <CampoEtiquetas
              clinicId={clinicId}
              etiquetas={etiquetas}
              valor={tagIds}
              onChange={setTagIds}
              onCriada={(e) => onEtiquetaCriada?.(e)}
            />
          )}

          {/* Observações */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Observações</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Informações adicionais..."
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              ⚠️ {error}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 h-10 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50"
            >
              {loading ? 'Salvando...' : 'Salvar consulta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
