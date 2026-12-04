'use client'

import { useCallback, useEffect, useState } from 'react'
import { filtroValido, type Etiqueta } from '@/lib/agenda/etiquetas'
import { inicioDeHojeIso } from '@/lib/agenda/lista-etiqueta'
import type { Appointment } from '@/types'

type Origem = HTMLElement | null

/**
 * Etiqueta filtrada na agenda e a lista das próximas consultas com ela.
 * O filtro passa por `filtroValido` a cada render: etiqueta excluída volta para "Todas".
 */
export function useFiltroEtiqueta(etiquetas: Etiqueta[]) {
  const [escolhida, setFiltro] = useState<string | null>(null)
  const filtro = filtroValido(escolhida, etiquetas)
  // `desdeIso` fica fixo enquanto a lista está aberta (o relógio da página não recomeça a lista).
  const [lista, setLista] = useState<{ desdeIso: string; origem: Origem } | null>(null)

  /**
   * `origem`: quem recebe o foco ao fechar (o "Ver lista", ou outro botão quando ele fica numa gaveta que fecha).
   * `fuso` da clínica: a lista começa à meia-noite de hoje nele.
   */
  const abrirLista = useCallback((origem: Origem, fuso: string) => {
    setLista({ desdeIso: inicioDeHojeIso(new Date(), fuso), origem })
  }, [])

  /** Fecha a lista; por padrão o foco volta para quem a abriu ("Ver lista"). */
  const origem = lista?.origem ?? null
  const fecharLista = useCallback((devolverFoco = true) => {
    setLista(null)
    if (!devolverFoco || !origem) return
    requestAnimationFrame(() => { if (origem.isConnected) origem.focus() })
  }, [origem])

  const etiquetaFiltrada = filtro ? etiquetas.find((e) => e.id === filtro) ?? null : null
  // Filtro voltou para "Todas" (ou a etiqueta sumiu): a lista fecha de vez, para não reabrir sozinha
  // quando a etiqueta for escolhida de novo. Ajuste durante o render, sem efeito.
  if (!etiquetaFiltrada && lista) setLista(null)
  return { filtro, setFiltro, etiquetaFiltrada, lista: etiquetaFiltrada ? lista : null, abrirLista, fecharLista }
}

/**
 * Abre o card de uma consulta que pode estar fora do período exibido: a página leva a agenda ao dia
 * (`irPara`) e, quando as consultas daquele período chegam, o card abre ancorado no bloco do calendário.
 * Se o bloco não aparece (ex.: escondido por outro filtro), o card abre no meio da tela.
 */
export function useAbrirNaAgenda({ carregando, appointments, irPara, openPopover }: {
  carregando: boolean
  appointments: Appointment[]
  irPara: (data: Date) => void
  openPopover: (apt: Appointment, rect: DOMRect) => void
}) {
  const [pendente, setPendente] = useState<Appointment | null>(null)

  const abrir = useCallback((apt: Appointment) => {
    irPara(new Date(apt.start_time))
    setPendente(apt)
  }, [irPara])

  useEffect(() => {
    if (!pendente || carregando) return
    let tentativas = 0
    let timer: ReturnType<typeof setTimeout>
    // O calendário desenha os blocos depois do render; tenta por até ~0,5 s.
    const tentar = () => {
      const el = document.querySelector<HTMLElement>(`.fc-event[data-apt-id="${CSS.escape(pendente.id)}"]`)
      if (!el && tentativas++ < 10) {
        timer = setTimeout(tentar, 50)
        return
      }
      let rect: DOMRect
      if (el) {
        el.scrollIntoView({ block: 'nearest' })
        rect = el.getBoundingClientRect()
      } else {
        rect = new DOMRect(window.innerWidth / 2, window.innerHeight / 3, 0, 0)
      }
      setPendente(null)
      openPopover(appointments.find((a) => a.id === pendente.id) ?? pendente, rect)
    }
    timer = setTimeout(tentar, 0)
    return () => clearTimeout(timer)
  }, [pendente, carregando, appointments, openPopover])

  return abrir
}
