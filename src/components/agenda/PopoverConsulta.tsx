'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { topoDentroDaJanela } from '@/lib/ui/posicaoMenu'
import Link from 'next/link'
import { X, Calendar, User2, Phone, FileText, Edit2, ExternalLink, ClipboardPlus, CheckCircle2, Check, CheckCheck, MessageCircle, ChevronDown, CircleDollarSign, CircleAlert, DoorOpen, Play, Flag, LogOut, Globe } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { formatPhone } from '@/lib/utils'
import { nomeExibicao } from '@/lib/agenda/nome'
import { APPOINTMENT_STATUS_COLORS } from '@/types'
import { aplicarSituacao, lerSituacao, opcoesSituacao, valorDaSituacao, type ValorSituacao } from '@/lib/agenda/situacao'
import { acoesDaConsulta, patchDaAcao, rotuloEtapa, type AcaoFluxo } from '@/lib/agenda/fluxo'
import type { Appointment, AppointmentStatus } from '@/types'
import { createClient } from '@/lib/supabase/client'
import type { WhatsAppIndicator } from './useWhatsAppStatus'
import { usePode } from '@/lib/acesso/tela'
import type { Etiqueta } from '@/lib/agenda/etiquetas'
import { ChipsEtiquetas } from './MarcasEtiquetas'

interface PopoverConsultaProps {
  appointment: Appointment
  anchorRect: DOMRect
  onClose: () => void
  /** Recebe a consulta já com a situação escolhida no popup. */
  onEdit: (apt: Appointment) => void
  onAddEvolucao: () => void
  /** Situação da consulta mudou (pela lista, "Confirmar consulta" ou "Chegou"): recarregar a agenda. Com `feito`, a página oferece desfazer. */
  onStatusChanged?: (feito?: { acao: AcaoFluxo; antes: Appointment }) => void
  /** Os passos abaixo a página executa (gravam, navegam ou abrem janelas); o popup já foi fechado. */
  onIniciar: (apt: Appointment) => void
  onFinalizar: (apt: Appointment) => void
  onSaida: (apt: Appointment) => void
  whatsapp?: WhatsAppIndicator
  /** Marca de pagamento (só chega para quem vê o Financeiro). */
  pagamento?: 'pago' | 'a_receber'
  /** Etiquetas da consulta já resolvidas (em ordem alfabética). */
  etiquetas: Etiqueta[]
}

const ROTULO_ACAO: Record<AcaoFluxo, string> = {
  confirmar: 'Confirmar consulta',
  chegou: 'Chegou',
  iniciar: 'Iniciar atendimento',
  finalizar: 'Finalizar',
  saida: 'Fazer saída',
}

const ICONE_ACAO: Record<AcaoFluxo, React.ReactNode> = {
  confirmar: <CheckCircle2 className="w-3.5 h-3.5" />,
  chegou: <DoorOpen className="w-3.5 h-3.5" />,
  iniciar: <Play className="w-3.5 h-3.5" />,
  finalizar: <Flag className="w-3.5 h-3.5" />,
  saida: <LogOut className="w-3.5 h-3.5" />,
}

export function PopoverConsulta({ appointment: apt, anchorRect, onClose, onEdit, onAddEvolucao, onStatusChanged, onIniciar, onFinalizar, onSaida, whatsapp, pagamento, etiquetas }: PopoverConsultaProps) {
  const popRef = useRef<HTMLDivElement>(null)
  const [situacao, setSituacao] = useState<ValorSituacao>(valorDaSituacao(apt.status, apt.cancelled_by))
  const status: AppointmentStatus = lerSituacao(situacao).status
  const [salvando, setSalvando] = useState(false)
  const [erroStatus, setErroStatus] = useState('')
  const editarAgenda = usePode('agenda', 'write')
  const escreverProntuario = usePode('prontuario', 'write')
  const verPaciente = usePode('pacientes', 'read')

  // A consulta como está agora no popup (a situação pode ter mudado aqui mesmo).
  const atual = aplicarSituacao(apt, situacao)
  const { principal, outras } = acoesDaConsulta(atual)

  // Muda a situação na hora; se o banco recusar, volta a anterior e avisa.
  async function gravar(novo: ValorSituacao, patch: Partial<Appointment>, feito?: AcaoFluxo) {
    if (novo === situacao) return
    const anterior = situacao
    const antes = atual
    setSituacao(novo)
    setErroStatus('')
    setSalvando(true)
    const { error } = await createClient().from('appointments').update(patch).eq('id', apt.id)
    setSalvando(false)
    if (error) {
      setSituacao(anterior)
      setErroStatus('Não foi possível mudar a situação. Tente de novo.')
      return
    }
    onStatusChanged?.(feito ? { acao: feito, antes } : undefined)
  }

  const mudarStatus = (novo: ValorSituacao) => gravar(novo, lerSituacao(novo))

  function executar(acao: AcaoFluxo) {
    if (acao === 'confirmar') return gravar('confirmed', patchDaAcao('confirmar', new Date()))
    if (acao === 'chegou') return gravar('waiting', patchDaAcao('chegou', new Date()), 'chegou')
    onClose()
    if (acao === 'iniciar') onIniciar(atual)
    else if (acao === 'finalizar') onFinalizar(atual)
    else onSaida(atual)
  }

  // Fecha ao clicar fora
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    // pequeno delay para não fechar imediatamente ao abrir
    const timer = setTimeout(() => document.addEventListener('mousedown', handleClick), 50)
    return () => { clearTimeout(timer); document.removeEventListener('mousedown', handleClick) }
  }, [onClose])

  // Fecha com Escape
  useEffect(() => {
    function handleKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  // Ao lado da consulta: à direita se couber, senão à esquerda
  const popW = 300
  const margin = 10
  const vw = window.innerWidth

  let left = anchorRect.right + margin
  if (left + popW > vw - margin) left = anchorRect.left - popW - margin
  if (left < margin) left = margin

  // Na altura da consulta, subindo o que for preciso para o fim do popup não sair da janela.
  // A altura varia (observação, botões), então é medida antes de o popup aparecer.
  useLayoutEffect(() => {
    const pop = popRef.current
    if (!pop) return
    pop.style.top = `${topoDentroDaJanela(anchorRect.top, pop.offsetHeight, window.innerHeight)}px`
    pop.style.visibility = 'visible'
  }, [anchorRect, status, erroStatus])

  const statusColor = APPOINTMENT_STATUS_COLORS[status] || '#5E6E75'
  // Mesmo nome dos blocos da agenda: completo e sem tudo em maiúsculas.
  const nome = nomeExibicao(apt.patient?.name || 'Paciente')

  return (
    <div
      ref={popRef}
      className="invisible fixed z-50 bg-white rounded-xl shadow-2xl border border-linha overflow-x-hidden overflow-y-auto max-h-[calc(100vh-16px)]"
      style={{ left, width: popW }}
    >
      {/* Faixa colorida de status no topo */}
      <div className="h-1 w-full" style={{ backgroundColor: statusColor }} />

      <div className="p-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              {/* Etapa da consulta (inclui "Na saída"). Quem edita a agenda muda a situação no próprio selo:
                  a lista do navegador fica por cima dele, invisível, e o selo mostra a etapa. */}
              {editarAgenda ? (
                <span
                  className="relative inline-flex items-center gap-1 rounded-full pl-2.5 pr-2 py-0.5 text-xs font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-petroleo has-[:disabled]:opacity-60"
                  style={{ backgroundColor: statusColor + '20', color: statusColor, boxShadow: `inset 0 0 0 1px ${statusColor}55` }}
                >
                  {rotuloEtapa(atual)}
                  <ChevronDown aria-hidden="true" className="w-3 h-3 shrink-0" />
                  <select
                    aria-label="Mudar situação"
                    title="Mudar situação"
                    value={situacao}
                    disabled={salvando}
                    onChange={(e) => mudarStatus(e.target.value as ValorSituacao)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-wait"
                  >
                    {opcoesSituacao(situacao).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: statusColor + '20', color: statusColor }}>
                  {rotuloEtapa(atual)}
                </span>
              )}
            </div>
            {erroStatus && <p role="alert" className="mb-1 text-xs text-red-600">{erroStatus}</p>}
            <h3 className="text-sm font-bold text-tinta leading-snug break-words">
              {apt.patient_id && verPaciente ? (
                <Link
                  href={`/pacientes/${apt.patient_id}`}
                  onClick={onClose}
                  title="Abrir prontuário"
                  className="rounded-sm hover:text-petroleo hover:underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-petroleo"
                >
                  {nome}
                </Link>
              ) : nome}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-tinta-4 hover:text-tinta-2 hover:bg-porcelana transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Detalhes */}
        <div className="space-y-2">
          <InfoLine icon={<Calendar className="w-3.5 h-3.5" />}>
            {format(parseISO(apt.start_time), "EEE, d 'de' MMM · HH:mm", { locale: ptBR })}
            {' – '}
            {format(parseISO(apt.end_time), 'HH:mm', { locale: ptBR })}
          </InfoLine>

          {apt.procedure && (
            <InfoLine icon={<FileText className="w-3.5 h-3.5" />}>
              {apt.procedure}
            </InfoLine>
          )}

          {apt.professional && (
            <InfoLine icon={<User2 className="w-3.5 h-3.5" />}>
              {apt.professional.name}
            </InfoLine>
          )}

          {apt.patient?.insurance_plan && (
            <InfoLine icon={<FileText className="w-3.5 h-3.5" />}>
              {apt.patient.insurance_plan.name}
            </InfoLine>
          )}

          {apt.patient?.phone && (
            <InfoLine icon={<Phone className="w-3.5 h-3.5" />}>
              {formatPhone(apt.patient.phone)}
            </InfoLine>
          )}

          {whatsapp === 'confirmed' && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#16A34A]">
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
              Confirmada pelo WhatsApp
            </div>
          )}
          {whatsapp === 'sent' && (
            <div className="flex items-center gap-2 text-xs text-tinta-3">
              <Check className="w-3.5 h-3.5 shrink-0" />
              Confirmação enviada
            </div>
          )}

          {pagamento === 'pago' && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#16A34A]">
              <CircleDollarSign className="w-3.5 h-3.5 shrink-0" />
              Pago
            </div>
          )}
          {pagamento === 'a_receber' && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#6A4A0C]">
              <CircleAlert className="w-3.5 h-3.5 shrink-0" />
              A receber
            </div>
          )}

          {apt.source === 'whatsapp' && (
            <div className="flex items-center gap-2 text-xs text-tinta-3">
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              Marcada pelo WhatsApp
            </div>
          )}

          {apt.source === 'portal' && (
            <div className="flex items-center gap-2 text-xs text-tinta-3">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              Portal
            </div>
          )}

          {apt.notes && (
            <p className="text-xs text-tinta-3 italic border-t border-porcelana pt-2 mt-2">
              {apt.notes}
            </p>
          )}

          {etiquetas.length > 0 && (
            <div className="pt-1">
              <ChipsEtiquetas etiquetas={etiquetas} />
            </div>
          )}
        </div>

        {/* Ações */}
        <div className="mt-4 pt-3 border-t border-porcelana space-y-2">

          {/* Próximo passo do atendimento */}
          {editarAgenda && principal && (
            <button
              onClick={() => executar(principal)}
              disabled={salvando}
              className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg bg-petroleo text-white text-xs font-semibold hover:bg-petroleo-escuro transition-colors disabled:opacity-60"
            >
              {ICONE_ACAO[principal]}
              {salvando ? 'Salvando...' : ROTULO_ACAO[principal]}
            </button>
          )}
          {editarAgenda && outras.length > 0 && (
            <div className="flex gap-2">
              {outras.map((acao) => (
                <button
                  key={acao}
                  onClick={() => executar(acao)}
                  disabled={salvando}
                  className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg border border-linha text-xs font-medium text-tinta-2 hover:bg-porcelana transition-colors disabled:opacity-60"
                >
                  {ICONE_ACAO[acao]}
                  {ROTULO_ACAO[acao]}
                </button>
              ))}
            </div>
          )}

          {escreverProntuario && (
            <button
              onClick={() => { onClose(); onAddEvolucao() }}
              className="w-full flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[#10B981] text-white text-xs font-medium hover:bg-[#059669] transition-colors"
            >
              <ClipboardPlus className="w-3.5 h-3.5" />
              Adicionar evolução
            </button>
          )}
          <div className="flex gap-2">
            {apt.patient_id && verPaciente && (
              <Link
                href={`/pacientes/${apt.patient_id}`}
                onClick={onClose}
                className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg border border-linha text-xs font-medium text-tinta-2 hover:bg-porcelana transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Prontuário
              </Link>
            )}
            {editarAgenda && (
              <button
                onClick={() => { onClose(); onEdit(aplicarSituacao(apt, situacao)) }}
                className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[#F59E0B] text-white text-xs font-medium hover:bg-[#D97706] transition-colors"
              >
                <Edit2 className="w-3.5 h-3.5" />
                Editar
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

function InfoLine({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="text-tinta-4 mt-0.5 shrink-0">{icon}</span>
      <span className="text-xs text-tinta-2 leading-tight">{children}</span>
    </div>
  )
}
