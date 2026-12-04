'use client'

import { useState, useEffect } from 'react'
import { format, parseISO } from 'date-fns'
import { X, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ClockPicker } from './ClockPicker'
import { CampoDuracao } from './CampoDuracao'
import { CampoEtiquetas } from './CampoEtiquetas'
import { mensagemErroEtiquetas, type Etiqueta } from '@/lib/agenda/etiquetas'
import { somarMinutos, minutosEntre, minutosAteMeiaNoite } from '@/lib/agenda/duracao'
import type { Appointment, Professional } from '@/types'
import { lerSituacao, opcoesSituacao, valorDaSituacao, type ValorSituacao } from '@/lib/agenda/situacao'

function toLocalISO(date: string, time: string): string {
  const off  = new Date().getTimezoneOffset()
  const sign = off <= 0 ? '+' : '-'
  const hh   = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')
  const mm   = String(Math.abs(off) % 60).padStart(2, '0')
  return `${date}T${time}:00${sign}${hh}:${mm}`
}

function localDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function localTime(iso: string): string {
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

interface ModalEditarConsultaProps {
  open: boolean
  appointment: Appointment
  professionals: Professional[]
  onClose: () => void
  onSaved: () => void
  etiquetas: Etiqueta[]
  onEtiquetaCriada: (e: Etiqueta) => void
}

export function ModalEditarConsulta({
  open, appointment: apt, professionals, onClose, onSaved, etiquetas, onEtiquetaCriada,
}: ModalEditarConsultaProps) {
  const [professionalId, setProfessionalId] = useState(apt.professional_id || professionals[0]?.id || '')
  const [date, setDate]           = useState(localDate(apt.start_time))
  const [startTime, setStartTime] = useState(localTime(apt.start_time))
  const [endTime, setEndTime]     = useState(localTime(apt.end_time))
  const [procedure, setProcedure] = useState(apt.procedure || '')
  const [notes, setNotes]         = useState(apt.notes || '')
  const [tagIds, setTagIds]       = useState<string[]>(apt.tag_ids ?? [])
  const [situacao, setSituacao]   = useState<ValorSituacao>(valorDaSituacao(apt.status, apt.cancelled_by))
  const status = lerSituacao(situacao).status
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null)
  // Duração escolhida: mudar o início mantém essa duração (sem escolha, o fim não muda, como antes).
  const [duracaoEscolhida, setDuracaoEscolhida] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    setProfessionalId(apt.professional_id || professionals[0]?.id || '')
    setDate(localDate(apt.start_time))
    setStartTime(localTime(apt.start_time))
    setEndTime(localTime(apt.end_time))
    setDuracaoEscolhida(null)
    setProcedure(apt.procedure || '')
    setNotes(apt.notes || '')
    setTagIds(apt.tag_ids ?? [])
    setSituacao(valorDaSituacao(apt.status, apt.cancelled_by))
    setLoading(false)
    setError('')
    setConfirmDelete(false)
    setActivePicker(null)
  }, [apt.id, open]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('appointments')
      .update({
        professional_id: professionalId || null,
        start_time: toLocalISO(date, startTime),
        end_time:   toLocalISO(date, endTime),
        procedure:  procedure || null,
        notes:      notes || null,
        tag_ids:    tagIds,
        ...lerSituacao(situacao),
      })
      .eq('id', apt.id)

    if (updateError) {
      setError(mensagemErroEtiquetas(updateError.message ?? '') ?? 'Erro ao salvar alterações.')
      setLoading(false)
      return
    }

    onSaved()
    onClose()
  }

  async function handleDelete() {
    setLoading(true)
    const supabase = createClient()
    await supabase.from('appointments').delete().eq('id', apt.id)
    onSaved()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">

        {activePicker && (
          <ClockPicker
            value={activePicker === 'start' ? startTime : endTime}
            onChange={(v) => {
              if (activePicker === 'start') {
                setStartTime(v)
                if (duracaoEscolhida) setEndTime(somarMinutos(v, duracaoEscolhida))
              } else {
                setEndTime(v)
                setDuracaoEscolhida(null)
              }
            }}
            onClose={() => setActivePicker(null)}
          />
        )}
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-linha">
          <div>
            <h2 className="text-base font-semibold text-tinta">Editar consulta</h2>
            <p className="text-xs text-tinta-3 mt-0.5">{apt.patient?.name || 'Paciente'}</p>
          </div>
          <div className="flex items-center gap-2">
            {status === 'confirmed' ? (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-petroleo-100 text-petroleo-escuro text-xs font-semibold">
                ✓ Confirmado
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setSituacao('confirmed')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-petroleo text-white text-xs font-semibold hover:bg-petroleo-escuro transition-colors"
              >
                ✓ Confirmar
              </button>
            )}
            <button onClick={onClose} className="p-1 rounded text-tinta-3 hover:text-tinta">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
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

          {/* Data e horários */}
          <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] gap-3">
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Data</label>
              <input
                type="date" value={date} onChange={(e) => setDate(e.target.value)} required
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

          {/* Procedimento */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Procedimento</label>
            <input
              type="text" value={procedure} onChange={(e) => setProcedure(e.target.value)}
              placeholder="Ex: Limpeza, Canal, Restauração..."
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
            />
          </div>

          {/* Status */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Status</label>
            <select
              value={situacao}
              onChange={(e) => setSituacao(e.target.value as ValorSituacao)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white"
            >
              {opcoesSituacao(situacao).map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </div>

          <CampoEtiquetas
            clinicId={apt.clinic_id}
            etiquetas={etiquetas}
            valor={tagIds}
            onChange={setTagIds}
            onCriada={onEtiquetaCriada}
          />

          {/* Observações */}
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Observações</label>
            <textarea
              value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="Informações adicionais..."
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>
          )}

          {/* Botões */}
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
              {loading ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>

          {/* Excluir */}
          <div className="border-t border-porcelana pt-3">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-2 text-xs text-[#EF4444] hover:underline"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir consulta
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-xs text-tinta-2">Confirmar exclusão?</span>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={loading}
                  className="text-xs font-semibold text-[#EF4444] hover:underline"
                >
                  Sim, excluir
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-tinta-3 hover:underline"
                >
                  Não
                </button>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
