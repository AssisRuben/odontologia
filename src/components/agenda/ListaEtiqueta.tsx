'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { buscarConsultasComEtiqueta } from '@/lib/agenda/etiquetas-dados'
import { PALETA_ETIQUETAS, type Etiqueta } from '@/lib/agenda/etiquetas'
import { destinoDoTab, diaDaLista, fechaComEsc, juntarPaginas } from '@/lib/agenda/lista-etiqueta'
import { rotuloSituacao } from '@/lib/agenda/situacao'
import { formatHora } from '@/lib/messaging/time'
import { formatPhone } from '@/lib/utils'
import type { Appointment } from '@/types'

const FOCAVEIS = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Próximas consultas com uma etiqueta (de hoje em diante, sem canceladas, respeitando o profissional).
 * Painel à direita no computador, tela cheia no celular. A página monta com `key` por etiqueta,
 * profissional e início, então trocar qualquer um deles recomeça a lista.
 */
export function ListaEtiqueta({ clinicId, etiqueta, professionalId, desdeIso, fuso, onAbrir, onFechar }: {
  clinicId: string
  etiqueta: Etiqueta
  professionalId: string | null
  desdeIso: string
  /** Fuso da clínica, para a data e a hora de cada linha. */
  fuso: string
  onAbrir: (apt: Appointment) => void
  onFechar: () => void
}) {
  const [itens, setItens] = useState<Appointment[]>([])
  const [pagina, setPagina] = useState(0)
  const [temMais, setTemMais] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(false)
  const painelRef = useRef<HTMLDivElement>(null)
  const pedido = useRef(0)

  // Só busca e grava o resultado; quem chama marca "carregando" (a montagem já começa assim).
  const buscar = useCallback((p: number) => {
    const meu = ++pedido.current
    buscarConsultasComEtiqueta(createClient(), { clinicId, tagId: etiqueta.id, desdeIso, professionalId, pagina: p }).then(
      (r) => {
        if (meu !== pedido.current) return
        setItens((atual) => (p === 0 ? r.itens : juntarPaginas(atual, r.itens)))
        setPagina(p)
        setTemMais(r.temMais)
        setCarregando(false)
      },
      (e) => {
        if (meu !== pedido.current) return
        console.error('[agenda] erro ao carregar a lista da etiqueta:', e)
        setErro(true)
        setCarregando(false)
      },
    )
  }, [clinicId, etiqueta.id, desdeIso, professionalId])

  function carregar(p: number) {
    setCarregando(true)
    setErro(false)
    buscar(p)
  }

  useEffect(() => {
    // Primeira página ao abrir; respostas atrasadas de outra montagem são descartadas pelo contador.
    const atual = pedido
    buscar(0)
    return () => { atual.current++ }
  }, [buscar])

  // Foco entra no painel ao abrir e fica preso nele (Tab e Shift+Tab dão a volta); Esc fecha, salvo se
  // outro componente já tratou a tecla (ref: a página não precisa passar um onFechar estável).
  const fecharRef = useRef(onFechar)
  useEffect(() => { fecharRef.current = onFechar })
  useEffect(() => {
    painelRef.current?.focus()
    function aoTeclar(e: KeyboardEvent) {
      if (fechaComEsc(e)) {
        fecharRef.current()
        return
      }
      const painel = painelRef.current
      if (e.key !== 'Tab' || !painel) return
      const focaveis = [...painel.querySelectorAll<HTMLElement>(FOCAVEIS)]
      const ativo = document.activeElement
      const atual = ativo instanceof HTMLElement ? focaveis.indexOf(ativo) : -1
      // Foco fora dos focáveis do painel (no próprio painel ou atrás dele): conta como -1.
      const destino = destinoDoTab(focaveis.length, atual, e.shiftKey)
      if (destino === null) return
      e.preventDefault()
      ;(destino < 0 ? painel : focaveis[destino]).focus()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  const tituloId = `lista-etiqueta-${etiqueta.id}`
  // Erro na primeira página ocupa o lugar da lista; erro em "Carregar mais" fica embaixo dos itens.
  const proxima = itens.length ? pagina + 1 : 0

  return (
    <>
      <div className="fixed inset-0 z-40 bg-tinta/30 hidden md:block" onClick={onFechar} />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        tabIndex={-1}
        className="fixed inset-0 z-50 md:inset-y-0 md:left-auto md:right-0 md:w-[440px] bg-porcelana md:border-l md:border-linha shadow-2xl flex flex-col outline-none"
      >
        <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-linha">
          <span
            aria-hidden="true"
            className="size-3 shrink-0 rounded-full"
            style={{ backgroundColor: PALETA_ETIQUETAS[etiqueta.color].hex }}
          />
          <h2 id={tituloId} className="font-display text-lg font-semibold text-tinta truncate flex-1">{etiqueta.name}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar lista" className="p-1.5 rounded-md text-tinta-3 hover:bg-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3" aria-busy={carregando}>
          {itens.length > 0 && (
            <ul className="bg-white rounded-xl ring-1 ring-linha divide-y divide-porcelana">
              {itens.map((apt) => {
                const telefone = apt.patient?.whatsapp || apt.patient?.phone
                return (
                  <li key={apt.id}>
                    <button
                      type="button"
                      onClick={() => onAbrir(apt)}
                      className="w-full text-left px-3 py-2.5 hover:bg-porcelana-2 transition-colors flex gap-3"
                    >
                      <span className="w-[4.75rem] shrink-0 tabular-nums">
                        <span className="block text-[13px] font-semibold text-tinta">{diaDaLista(apt.start_time, fuso)}</span>
                        <span className="block text-[12.5px] text-tinta-3">{formatHora(new Date(apt.start_time), fuso)}</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-tinta truncate">{apt.patient?.name || 'Paciente'}</span>
                        <span className="block text-[12.5px] text-tinta-4 truncate tabular-nums">
                          {[telefone ? formatPhone(telefone) : '', apt.professional?.name ?? ''].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 self-start text-xs font-medium text-tinta-3">
                        {rotuloSituacao(apt.status, apt.cancelled_by)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {!carregando && !erro && itens.length === 0 && (
            <p className="text-sm text-tinta-3 px-1 pt-2">Nenhuma consulta com {etiqueta.name} daqui para frente.</p>
          )}

          {erro && (
            <div role="alert" className="mt-3 rounded-xl bg-red-50 ring-1 ring-red-200 px-3 py-2 flex items-center justify-between gap-2 text-sm text-red-700">
              <span>Não foi possível carregar a lista. Tente de novo.</span>
              <button type="button" onClick={() => carregar(proxima)} className="font-semibold underline underline-offset-2 shrink-0">
                Tentar de novo
              </button>
            </div>
          )}

          {carregando && (
            <div role="status" aria-label="Carregando consultas" className="flex justify-center py-6">
              <div className="w-6 h-6 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!carregando && !erro && temMais && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={() => carregar(pagina + 1)}
                className="h-9 px-4 rounded-[10px] bg-white text-sm font-semibold text-tinta ring-1 ring-inset ring-linha hover:ring-petroleo/40"
              >
                Carregar mais
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
