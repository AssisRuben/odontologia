'use client'

import { SELECT_CONSULTA } from '@/lib/agenda/consulta-select'
import { Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal, X, PanelRightClose, PanelRightOpen, MessageCircleOff } from 'lucide-react'
import { format, addWeeks, subWeeks, addDays, subDays, addMonths, subMonths, startOfWeek, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { lerTudo } from '@/lib/supabase/lerTudo'
import { useClinicStore } from '@/store/clinicStore'
import { usePode } from '@/lib/acesso/tela'
import { MiniCalendario } from '@/components/agenda/MiniCalendario'
import { LegendaSituacao } from '@/components/agenda/LegendaSituacao'
import { CalendarioAgenda } from '@/components/agenda/CalendarioAgenda'
import { FiltroEtiqueta } from '@/components/agenda/FiltroEtiqueta'
import { ListaEtiqueta } from '@/components/agenda/ListaEtiqueta'
import { useAbrirNaAgenda, useFiltroEtiqueta } from '@/components/agenda/useFiltroEtiqueta'
import { ModalNovaConsulta } from '@/components/agenda/ModalNovaConsulta'
import { PopoverConsulta } from '@/components/agenda/PopoverConsulta'
import { ModalEditarConsulta } from '@/components/agenda/ModalEditarConsulta'
import { ModalEvolucao } from '@/components/agenda/ModalEvolucao'
import { ModalSaida } from '@/components/atendimento/ModalSaida'
import { AvisoDesfazer } from '@/components/atendimento/AvisoDesfazer'
import { useWhatsAppStatus, formatNoticeTime } from '@/components/agenda/useWhatsAppStatus'
import { useAgora } from '@/components/agenda/useAgora'
import { usePagamentosDasConsultas } from '@/components/agenda/usePagamentosDasConsultas'
import { aConfirmarHoje, aguardandoHoje, emAtendimentoHoje, naSaidaHoje } from '@/lib/agenda/aguardando'
import { acaoDoParametroFinalizar, corEspera, dataDoRetorno, minutosDesde, patchAoFinalizar, patchDaAcao, patchDesfazer, proximoPassoAoFinalizar, textoHa, type AcaoFluxo } from '@/lib/agenda/fluxo'
import { formatHora, todayYmd } from '@/lib/messaging/time'
import { carregarEtiquetas } from '@/lib/agenda/etiquetas-dados'
import { etiquetasDaConsulta, filtrarPorEtiqueta, type Etiqueta } from '@/lib/agenda/etiquetas'
import { aplicarCarga, ESTADO_AGENDA_INICIAL, type EstadoAgenda } from '@/lib/agenda/estado-agenda'
import type { Appointment, Professional, Patient, InsurancePlan } from '@/types'
import { cn } from '@/lib/utils'

type Retorno = { data: string; motivo: string; professionalId: string }

const TEXTO_DESFAZER: Partial<Record<AcaoFluxo, string>> = {
  chegou: 'Paciente na sala de espera.',
  finalizar: 'Atendimento finalizado.',
  saida: 'Saída concluída.',
}

function dataInicial(raw: string | null): Date {
  const m = raw ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw) : null
  if (!m) return new Date()
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() !== Number(m[2]) - 1 ? new Date() : d
}

type Janela = { de: Date; ate: Date }

const LOTE_IDS = 200

// Cor do contador de espera (tokens já usados na agenda: neutro, tom de "Agendado" e tom de "Cancelado").
const CLASSE_ESPERA = { neutro: 'text-tinta-4', atencao: 'text-[#6A4A0C]', alerta: 'text-[#9C1717]' } as const

/** Semana da data com um mês de folga para cada lado. */
function janelaDe(data: Date): Janela {
  const inicio = startOfWeek(data)
  return { de: subMonths(inicio, 1), ate: addMonths(addDays(inicio, 7), 1) }
}

/** Consultas desmarcadas pelo WhatsApp nas últimas 24 h, em qualquer data. O aviso é opcional: falha vira lista vazia. */
async function consultasDesmarcadasAgora(clinicId: string): Promise<Appointment[]> {
  const supabase = createClient()
  try {
    const desde = new Date(Date.now() - 24 * 3_600_000).toISOString()
    const mensagens = await lerTudo<{ appointment_id: string | null }>((de, ate) =>
      supabase
        .from('messages')
        .select('appointment_id')
        .eq('clinic_id', clinicId)
        .eq('type', 'incoming')
        .eq('reply_action', 'cancelled')
        .gte('created_at', desde)
        .order('id')
        .range(de, ate),
    )
    const ids = [...new Set(mensagens.flatMap((m) => (m.appointment_id ? [m.appointment_id] : [])))]
    const consultas: Appointment[] = []
    for (let i = 0; i < ids.length; i += LOTE_IDS) {
      const lote = ids.slice(i, i + LOTE_IDS)
      const { data, error } = await supabase
        .from('appointments')
        .select(SELECT_CONSULTA)
        .eq('clinic_id', clinicId)
        .in('id', lote)
      if (error) throw new Error(error.message)
      consultas.push(...((data ?? []) as Appointment[]))
    }
    return consultas
  } catch (e) {
    console.error('[agenda] erro ao carregar desmarcações:', e)
    return []
  }
}

/** Janela visível + dias em torno de hoje (sala de espera, falta confirmar) + desmarcações recentes, sem repetir. */
async function carregarConsultas(clinicId: string, janela: Janela): Promise<Appointment[]> {
  const supabase = createClient()
  const doPeriodo = (inicio: Date, fim: Date) =>
    lerTudo<Appointment>((de, ate) =>
      supabase
        .from('appointments')
        .select(SELECT_CONSULTA)
        .eq('clinic_id', clinicId)
        .gte('start_time', inicio.toISOString())
        .lt('start_time', fim.toISOString())
        .order('start_time')
        .order('id')
        .range(de, ate),
    )
  const agora = new Date()
  const [daJanela, deHoje, desmarcadas] = await Promise.all([
    doPeriodo(janela.de, janela.ate),
    doPeriodo(subDays(agora, 2), addDays(agora, 2)),
    consultasDesmarcadasAgora(clinicId),
  ])
  return [...new Map([...daJanela, ...deHoje, ...desmarcadas].map((a) => [a.id, a])).values()]
}

export default function AgendaPage() {
  return (
    <Suspense fallback={null}>
      <AgendaConteudo />
    </Suspense>
  )
}

function AgendaConteudo() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const { clinicId, loading: clinicLoading } = useClinicStore()
  const editarAgenda = usePode('agenda', 'write')
  const escreverProntuario = usePode('prontuario', 'write')
  const verFinanceiro = usePode('financeiro', 'read')
  const cadastrarPaciente = usePode('pacientes', 'write')
  const [view, setView] = useState<'timeGridWeek' | 'timeGridDay'>('timeGridWeek')

  // Auto-switch para dia em mobile
  useEffect(() => {
    function checkMobile() {
      if (window.innerWidth < 768) setView('timeGridDay')
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])
  const [currentDate, setCurrentDate] = useState(() => dataInicial(searchParams.get('data')))
  const [agendaState, setAgendaState] = useState<EstadoAgenda>(ESTADO_AGENDA_INICIAL)
  const appointments = agendaState.appointments
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [patients, setPatients] = useState<Patient[]>([])
  const [insurancePlans, setInsurancePlans] = useState<InsurancePlan[]>([])
  const [etiquetas, setEtiquetas] = useState<Etiqueta[]>([])
  const etiquetaCriada = (nova: Etiqueta) =>
    setEtiquetas((es) => (es.some((e) => e.id === nova.id) ? es : [...es, nova].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))))
  // Estável entre renders: o calendário não deve receber props novas à toa (a rolagem voltaria ao início).
  const etiquetasPorId = useMemo(() => new Map(etiquetas.map((e) => [e.id, e])), [etiquetas])
  const { filtro: etiquetaFiltro, setFiltro: setEtiquetaFiltro, etiquetaFiltrada, lista: listaEtiqueta, abrirLista, fecharLista } = useFiltroEtiqueta(etiquetas)
  // Botão do painel no celular: recebe o foco quando a lista (aberta pela gaveta) fecha.
  const [botaoPainelCelular, setBotaoPainelCelular] = useState<HTMLButtonElement | null>(null)
  const [selectedProfessional, setSelectedProfessional] = useState<Professional | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalDate, setModalDate] = useState<Date | undefined>()
  const [modalHour, setModalHour] = useState<string | undefined>()
  const [modalPatientId, setModalPatientId] = useState<string | undefined>()
  const [modalProfessionalId, setModalProfessionalId] = useState<string | undefined>()
  const [modalNotes, setModalNotes] = useState<string | undefined>()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // Painel do dia (computador): começa escondido; a escolha fica guardada no navegador.
  // Painel do dia (computador): sempre começa escondido ao abrir a agenda, para o calendário ocupar a tela.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const alternarPainelAgenda = () => setSidebarCollapsed((v) => !v)
  const [popover, setPopover] = useState<{ apt: Appointment; rect: DOMRect } | null>(null)
  const [editingApt, setEditingApt] = useState<Appointment | null>(null)
  function abrirNovaConsulta(o: { date?: Date; hour?: string; patientId?: string; professionalId?: string; notes?: string } = {}) {
    setModalDate(o.date)
    setModalHour(o.hour)
    setModalPatientId(o.patientId)
    setModalProfessionalId(o.professionalId)
    setModalNotes(o.notes)
    setModalOpen(true)
  }

  const [evolutionApt, setEvolutionApt] = useState<Appointment | null>(null)

  // Fluxo do atendimento: pergunta da evolução, tela de saída, aviso com desfazer.
  const [perguntaEvolucao, setPerguntaEvolucao] = useState<Appointment | null>(null)
  // Consulta cujo Finalizar abriu a evolução; ref porque onSaved e onClose do modal podem vir no mesmo instante.
  const evolucaoDoFinalizar = useRef<Appointment | null>(null)
  const [saida, setSaida] = useState<{ apt: Appointment; retorno: Retorno | null } | null>(null)
  const [aviso, setAviso] = useState<{ id: number; acao: AcaoFluxo; antes: Appointment } | null>(null)
  const [erroFluxo, setErroFluxo] = useState('')

  const [reloadKey, setReloadKey] = useState(0)
  const [marcasKey, setMarcasKey] = useState(0)
  const recarregar = useCallback(() => setReloadKey((k) => k + 1), [])
  const mostrarDesfazer = useCallback((acao: AcaoFluxo, antes: Appointment) => {
    setAviso({ id: Date.now(), acao, antes })
  }, [])
  const [dismissedNoticeKey, setDismissedNoticeKey] = useState('')
  const [janela, setJanela] = useState<Janela>(() => janelaDe(currentDate))
  const [cargaConsultas, setCargaConsultas] = useState<{ chave: string; erro: boolean }>({ chave: '', erro: false })

  const openPopover = useCallback((apt: Appointment, rect: DOMRect) => {
    setPopover({ apt, rect })
  }, [])

  async function gravarConsulta(id: string, patch: Partial<Appointment>): Promise<boolean> {
    setErroFluxo('')
    const { error } = await createClient().from('appointments').update(patch).eq('id', id)
    if (error) {
      console.error('[agenda] erro ao gravar passo do atendimento:', error)
      setErroFluxo('Não foi possível mudar a situação da consulta. Tente de novo.')
      return false
    }
    return true
  }

  // Iniciar: em atendimento e vai para o prontuário. Sem aviso de desfazer: a agenda sai da tela na hora.
  async function iniciar(apt: Appointment) {
    if (!(await gravarConsulta(apt.id, patchDaAcao('iniciar', new Date())))) return
    if (apt.patient_id) router.push(`/pacientes/${apt.patient_id}`)
    else recarregar()
  }

  // Depois da pergunta da evolução (respondida ou pulada): saída para quem vê o Financeiro; senão a recepção faz depois.
  function continuarFinalizar(apt: Appointment, retorno: Retorno | null) {
    if (proximoPassoAoFinalizar({ temEvolucao: true, podeProntuario: escreverProntuario, podeFinanceiro: verFinanceiro }) === 'abrir_saida') {
      setSaida({ apt, retorno })
    } else if (retorno) {
      abrirNovaConsulta({ date: dataDoRetorno(retorno.data), patientId: apt.patient_id, professionalId: retorno.professionalId, notes: `Retorno: ${retorno.motivo}` })
    }
    recarregar()
  }

  // Esc, clique no fundo e "Pular" fazem o mesmo: segue o fluxo sem evolução.
  function pularEvolucao(apt: Appointment) {
    setPerguntaEvolucao(null)
    continuarFinalizar(apt, null)
  }

  useEffect(() => {
    if (!perguntaEvolucao) return
    const apt = perguntaEvolucao
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') pularEvolucao(apt)
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perguntaEvolucao])

  async function finalizar(apt: Appointment) {
    const patch = patchAoFinalizar(apt, new Date())
    if (patch) {
      if (!(await gravarConsulta(apt.id, patch))) return
      mostrarDesfazer('finalizar', apt)
    }
    const finalizada = { ...apt, ...patch }
    let temEvolucao = true
    if (escreverProntuario && clinicId) {
      const { count, error } = await createClient()
        .from('evolutions')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId)
        .eq('appointment_id', apt.id)
      // Na dúvida não pergunta: nenhum passo é obrigatório.
      temEvolucao = !!error || (count ?? 0) > 0
    }
    const passo = proximoPassoAoFinalizar({ temEvolucao, podeProntuario: escreverProntuario, podeFinanceiro: verFinanceiro })
    if (passo === 'perguntar_evolucao') setPerguntaEvolucao(finalizada)
    else if (passo === 'abrir_saida') setSaida({ apt: finalizada, retorno: null })
    recarregar()
  }

  async function desfazer(a: { acao: AcaoFluxo; antes: Appointment }) {
    setAviso(null)
    if (a.acao === 'finalizar') {
      // Volta para antes de finalizar: o resto do fluxo deixa de fazer sentido.
      setPerguntaEvolucao(null)
      setSaida(null)
      evolucaoDoFinalizar.current = null
    }
    if (await gravarConsulta(a.antes.id, patchDesfazer(a.acao, a.antes))) recarregar()
  }

  // ?finalizar=<id> (vindo do prontuário): uma vez por id, tira o parâmetro da URL e, conforme a situação, finaliza ou abre a saída.
  const finalizarId = searchParams.get('finalizar')
  const finalizarFeito = useRef<string | null>(null)
  useEffect(() => {
    if (!finalizarId || !clinicId || clinicLoading || finalizarFeito.current === finalizarId) return
    finalizarFeito.current = finalizarId
    const resto = new URLSearchParams(searchParams.toString())
    resto.delete('finalizar')
    const qs = resto.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    if (!editarAgenda) return
    void (async () => {
      const { data, error } = await createClient()
        .from('appointments')
        .select(SELECT_CONSULTA)
        .eq('clinic_id', clinicId)
        .eq('id', finalizarId)
        .maybeSingle()
      if (error || !data) {
        setErroFluxo('Não foi possível abrir a consulta para finalizar.')
        return
      }
      const apt = data as Appointment
      const acao = acaoDoParametroFinalizar(apt)
      if (acao === 'finalizar') await finalizar(apt)
      else if (acao === 'saida') {
        if (verFinanceiro) setSaida({ apt, retorno: null })
        else recarregar()
      }
    })()
    // finalizar muda a cada render; o ref garante uma execução por id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finalizarId, clinicId, clinicLoading, editarAgenda])

  // Navegou além da folga: centraliza a janela na data atual (ajuste durante o render).
  const inicioVisivel = startOfWeek(currentDate)
  if (inicioVisivel < janela.de || addDays(inicioVisivel, 7) > janela.ate) {
    setJanela(janelaDe(currentDate))
  }
  const chaveJanela = `${clinicId}|${janela.de.toISOString()}|${janela.ate.toISOString()}`
  const carregandoConsultas = !!clinicId && cargaConsultas.chave !== chaveJanela
  const erroConsultas = !carregandoConsultas && cargaConsultas.erro

  // Cadastros de apoio: não dependem do período exibido.
  useEffect(() => {
    if (!clinicId) return
    let ativo = true
    const supabase = createClient()
    void (async () => {
      const [profsRes, plansRes, listaPacientes, listaEtiquetas] = await Promise.all([
        supabase.from('professionals').select('*').eq('clinic_id', clinicId),
        supabase.from('insurance_plans').select('*').eq('clinic_id', clinicId).order('name'),
        lerTudo<Patient>((de, ate) =>
          supabase.from('patients').select('*').eq('clinic_id', clinicId).order('name').order('id').range(de, ate),
        ).catch((e) => {
          console.error('[agenda] erro ao carregar pacientes:', e)
          return null
        }),
        // Sem a tabela (SQL ainda não rodado) ou com erro: segue sem etiquetas.
        carregarEtiquetas(supabase, clinicId).catch((e) => {
          console.error('[agenda] erro ao carregar etiquetas:', e)
          return [] as Etiqueta[]
        }),
      ])
      if (!ativo) return
      if (profsRes.data) setProfessionals(profsRes.data)
      if (plansRes.data) setInsurancePlans(plansRes.data)
      if (listaPacientes) setPatients(listaPacientes)
      setEtiquetas(listaEtiquetas)
    })()
    return () => { ativo = false }
  }, [clinicId, reloadKey])

  // Consultas da janela, mais as de hoje e as desmarcadas há pouco (painel e avisos).
  useEffect(() => {
    if (!clinicId) return
    let ativo = true
    carregarConsultas(clinicId, janela).then(
      (lista) => {
        if (!ativo) return
        // Recarga do mesmo período (ações do card) não recria o calendário: a rolagem fica onde estava.
        setAgendaState(prev => aplicarCarga(prev, lista, chaveJanela))
        setCargaConsultas({ chave: chaveJanela, erro: false })
      },
      (e) => {
        console.error('[agenda] erro ao carregar consultas:', e)
        if (ativo) setCargaConsultas({ chave: chaveJanela, erro: true })
      },
    )
    return () => { ativo = false }
  }, [clinicId, janela, chaveJanela, reloadKey])

  function navigate(dir: 'prev' | 'next') {
    if (view === 'timeGridWeek') {
      setCurrentDate(dir === 'next' ? addWeeks(currentDate, 1) : subWeeks(currentDate, 1))
    } else {
      setCurrentDate(dir === 'next' ? addDays(currentDate, 1) : subDays(currentDate, 1))
    }
  }

  // Calendário: profissional E etiqueta. O painel do dia usa `appointments` (não segue a etiqueta).
  const filteredAppointments = useMemo(() =>
    filtrarPorEtiqueta(
      selectedProfessional
        ? appointments.filter((a) => a.professional_id === selectedProfessional.id)
        : appointments,
      etiquetaFiltro,
    ),
    [appointments, selectedProfessional, etiquetaFiltro]
  )

  // Consultas do intervalo exibido (semana ou dia) — base dos indicadores do WhatsApp
  const visibleAppointments = useMemo(() => {
    const from = view === 'timeGridWeek' ? startOfWeek(currentDate) : startOfDay(currentDate)
    const to = addDays(from, view === 'timeGridWeek' ? 7 : 1)
    return filteredAppointments.filter((a) => {
      const t = new Date(a.start_time)
      return t >= from && t < to
    })
  }, [filteredAppointments, view, currentDate])
  const { indicators, cancelNotices, tz: clinicTz } = useWhatsAppStatus(visibleAppointments, appointments)

  // Painel do dia: só hoje e do profissional selecionado; o relógio atualiza o "há N min" a cada minuto.
  const agora = useAgora()
  const hojeYmd = todayYmd(agora, clinicTz)
  const waitingToday = aguardandoHoje(appointments, hojeYmd, clinicTz, selectedProfessional?.id)
  const emAtendimento = emAtendimentoHoje(appointments, hojeYmd, clinicTz, selectedProfessional?.id)
  const naSaidaLista = naSaidaHoje(appointments, hojeYmd, clinicTz, selectedProfessional?.id)
  const idsVisiveis = visibleAppointments.map((a) => a.id)
  const pagamentos = usePagamentosDasConsultas(idsVisiveis, verFinanceiro, hojeYmd, reloadKey + marcasKey)

  // Sem tempo real: ao voltar para a aba (depois de 30 s ou mais fora), atualiza só as consultas e as marcas
  // de pagamento, sem remontar a agenda (a rolagem fica) e sem baixar os cadastros de novo.
  const janelaRef = useRef(janela)
  useEffect(() => { janelaRef.current = janela }, [janela])
  useEffect(() => {
    if (!clinicId) return
    let saiuEm: number | null = null
    let ativo = true
    const aoMudar = () => {
      if (document.visibilityState === 'hidden') { saiuEm = Date.now(); return }
      if (saiuEm == null || Date.now() - saiuEm < 30_000) return
      saiuEm = null
      carregarConsultas(clinicId, janelaRef.current).then(
        (lista) => {
          if (!ativo) return
          setAgendaState(prev => ({ ...prev, appointments: lista }))
          setMarcasKey((k) => k + 1)
        },
        (e) => console.error('[agenda] erro ao atualizar consultas ao voltar para a aba:', e),
      )
    }
    document.addEventListener('visibilitychange', aoMudar)
    return () => { ativo = false; document.removeEventListener('visibilitychange', aoMudar) }
  }, [clinicId])
  // Falta confirmar: consultas de hoje ainda "Agendadas" e que não passaram.
  const aConfirmar = aConfirmarHoje(appointments, hojeYmd, clinicTz, agora, selectedProfessional?.id)

  const noticeKey = cancelNotices.map((n) => n.appointment.id).join(',')

  function openNoticeAppointment(apt: Appointment, el: HTMLElement) {
    setCurrentDate(new Date(apt.start_time))
    openPopover(apt, el.getBoundingClientRect())
  }

  // Consulta escolhida na lista da etiqueta: vai ao dia e abre o card quando o período carregar.
  const abrirNaAgenda = useAbrirNaAgenda({ carregando: carregandoConsultas, appointments, irPara: setCurrentDate, openPopover })

  if (clinicLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-56px)]">
        <div className="w-8 h-8 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // Cabeçalho: na semana mostra o intervalo (seg a sáb); no dia, o dia por extenso.
  const semanaInicio = addDays(startOfWeek(currentDate), 1)
  const semanaFim = addDays(semanaInicio, 5)
  const titulo = view === 'timeGridWeek'
    ? semanaInicio.getMonth() === semanaFim.getMonth()
      ? `${format(semanaInicio, 'd')} a ${format(semanaFim, "d 'de' MMMM", { locale: ptBR })}`
      : `${format(semanaInicio, "d 'de' MMM", { locale: ptBR })} a ${format(semanaFim, "d 'de' MMM", { locale: ptBR })}`
    : capitalizar(format(currentDate, "EEEE, d 'de' MMMM", { locale: ptBR }))
  // No celular o dia da semana completo não cabe: "Ter., 10 de novembro".
  const tituloCurto = view === 'timeGridWeek'
    ? titulo
    : capitalizar(format(currentDate, "EEE, d 'de' MMMM", { locale: ptBR }))
  // Com etiqueta filtrada, o subtítulo avisa (no celular o seletor fica escondido na gaveta).
  const subtitulo = `${selectedProfessional ? selectedProfessional.name : 'Todos os profissionais'}${etiquetaFiltrada ? ` · ${etiquetaFiltrada.name}` : ''}`

  const chipClasse = (ativo: boolean) => cn(
    'inline-flex items-center gap-1.5 h-8 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors',
    ativo ? 'bg-tinta text-white' : 'bg-white text-tinta-3 ring-1 ring-inset ring-linha hover:text-tinta',
  )

  const renderPainel = (celular: boolean) => (
    <div className="space-y-3">
      {/* Sala de espera */}
      <section className="bg-white rounded-xl ring-1 ring-linha p-4">
        <h3 className="font-display text-base font-semibold text-tinta flex items-center gap-2">
          Sala de espera
          {waitingToday.length > 0 && (
            <span className="font-sans text-xs font-semibold rounded-full px-2 py-px bg-[#ECE7FA] text-[#43348A] tabular-nums">
              {waitingToday.length}
            </span>
          )}
        </h3>
        <p className="text-[13px] text-tinta-4 mb-1">Chegaram e aguardam atendimento</p>
        {waitingToday.length === 0 ? (
          <p className="text-sm text-tinta-3 pt-1">Ninguém aguardando agora.</p>
        ) : (
          <ul>
            {waitingToday.map((apt) => (
              <PainelLinha
                key={apt.id}
                apt={apt}
                cor={{ bg: '#ECE7FA', fg: '#43348A' }}
                detalhe={<TempoNoPainel iso={apt.arrived_at} rotulo="Chegou" agora={agora} fuso={clinicTz} comCor sufixo={!selectedProfessional && apt.professional?.name ? `, com ${primeiroNome(apt.professional.name)}` : ''} />}
                acao={editarAgenda ? { rotulo: 'Iniciar', onClick: () => void iniciar(apt) } : undefined}
                onClick={(el) => { setSidebarOpen(false); openNoticeAppointment(apt, el) }}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Em atendimento */}
      <section className="bg-white rounded-xl ring-1 ring-linha p-4">
        <h3 className="font-display text-base font-semibold text-tinta flex items-center gap-2">
          Em atendimento
          {emAtendimento.length > 0 && (
            <span className="font-sans text-xs font-semibold rounded-full px-2 py-px bg-[#DDF5E7] text-[#0B3D22] tabular-nums">
              {emAtendimento.length}
            </span>
          )}
        </h3>
        <p className="text-[13px] text-tinta-4 mb-1">Na cadeira agora</p>
        {emAtendimento.length === 0 ? (
          <p className="text-sm text-tinta-3 pt-1">Ninguém em atendimento.</p>
        ) : (
          <ul>
            {emAtendimento.map((apt) => (
              <PainelLinha
                key={apt.id}
                apt={apt}
                cor={{ bg: '#DDF5E7', fg: '#0B3D22' }}
                detalhe={<TempoNoPainel iso={apt.started_at} rotulo="Começou" agora={agora} fuso={clinicTz} sufixo={!selectedProfessional && apt.professional?.name ? `, com ${primeiroNome(apt.professional.name)}` : ''} />}
                acao={editarAgenda ? { rotulo: 'Finalizar', onClick: () => void finalizar(apt) } : undefined}
                onClick={(el) => { setSidebarOpen(false); openNoticeAppointment(apt, el) }}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Na saída */}
      <section className="bg-white rounded-xl ring-1 ring-linha p-4">
        <h3 className="font-display text-base font-semibold text-tinta flex items-center gap-2">
          Na saída
          {naSaidaLista.length > 0 && (
            <span className="font-sans text-xs font-semibold rounded-full px-2 py-px bg-porcelana-2 text-tinta-2 tabular-nums">
              {naSaidaLista.length}
            </span>
          )}
        </h3>
        <p className="text-[13px] text-tinta-4 mb-1">Finalizadas hoje, falta concluir a saída</p>
        {naSaidaLista.length === 0 ? (
          <p className="text-sm text-tinta-3 pt-1">Nenhuma saída pendente.</p>
        ) : (
          <ul>
            {naSaidaLista.map((apt) => (
              <PainelLinha
                key={apt.id}
                apt={apt}
                cor={{ bg: '#E6E9EA', fg: '#4B5A60' }}
                detalhe={`${formatHora(new Date(apt.start_time), clinicTz)}${apt.procedure ? `, ${apt.procedure}` : ''}`}
                acao={editarAgenda ? { rotulo: 'Fazer saída', onClick: () => setSaida({ apt, retorno: null }) } : undefined}
                onClick={(el) => { setSidebarOpen(false); openNoticeAppointment(apt, el) }}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Falta confirmar */}
      <section className="bg-white rounded-xl ring-1 ring-linha p-4">
        <h3 className="font-display text-base font-semibold text-tinta flex items-center gap-2">
          Falta confirmar
          {aConfirmar.length > 0 && (
            <span className="font-sans text-xs font-semibold rounded-full px-2 py-px bg-[#FFF5E1] text-[#6A4A0C] tabular-nums">
              {aConfirmar.length}
            </span>
          )}
        </h3>
        <p className="text-[13px] text-tinta-4 mb-1">Consultas de hoje ainda como &quot;Agendado&quot;</p>
        {aConfirmar.length === 0 ? (
          <p className="text-sm text-tinta-3 pt-1">Tudo confirmado para hoje.</p>
        ) : (
          <ul>
            {aConfirmar.map((apt) => (
              <PainelLinha
                key={apt.id}
                apt={apt}
                cor={{ bg: '#FFF5E1', fg: '#6A4A0C' }}
                detalhe={`${formatHora(new Date(apt.start_time), clinicTz)}${apt.procedure ? `, ${apt.procedure}` : ''}`}
                onClick={(el) => { setSidebarOpen(false); openNoticeAppointment(apt, el) }}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Profissionais — só na gaveta do celular (no computador ficam nos chips) */}
      {celular && (
        <section className="bg-white rounded-xl ring-1 ring-linha p-4">
          <h3 className="font-display text-base font-semibold text-tinta mb-2">Profissionais</h3>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => { setSelectedProfessional(null); setSidebarOpen(false) }}
              className={cn(chipClasse(selectedProfessional === null), 'px-3')}
            >
              Todos
            </button>
            {professionals.map((prof) => (
              <button
                key={prof.id}
                onClick={() => { setSelectedProfessional(prof); setSidebarOpen(false) }}
                className={cn(chipClasse(selectedProfessional?.id === prof.id), 'pl-1 pr-3')}
              >
                <IniciaisProf prof={prof} />
                {primeiroNome(prof.name)}
              </button>
            ))}
          </div>
          <div className="mt-3 empty:hidden">
            <FiltroEtiqueta
              etiquetas={etiquetas}
              valor={etiquetaFiltro}
              onChange={setEtiquetaFiltro}
              onVerLista={() => { setSidebarOpen(false); abrirLista(botaoPainelCelular, clinicTz) }}
            />
          </div>
          {professionals.length === 0 && (
            <Link href="/configuracoes/profissionais" className="text-sm text-petroleo font-medium hover:underline">
              Cadastrar profissional
            </Link>
          )}
        </section>
      )}

      <section className="bg-white rounded-xl ring-1 ring-linha overflow-hidden">
        <MiniCalendario selectedDate={currentDate} onSelectDate={(d) => { setCurrentDate(d); setSidebarOpen(false) }} />
      </section>
    </div>
  )

  return (
    <div className="flex h-[calc(100vh-56px-64px)] md:h-[calc(100vh-56px)]">
      {/* Conteúdo principal */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Cabeçalho */}
        <div className="px-3 md:px-6 pt-3 md:pt-5 pb-3 space-y-3">
          <div className="flex items-center gap-2 md:gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="text-[22px] md:text-[26px] font-semibold text-tinta leading-tight truncate">
                <span className="sm:hidden">{tituloCurto}</span>
                <span className="hidden sm:inline">{titulo}</span>
              </h1>
              <p className="text-sm text-tinta-3 truncate">{subtitulo}</p>
            </div>

            {editarAgenda && (
              <button
                onClick={() => abrirNovaConsulta({ date: new Date() })}
                className="flex items-center gap-1.5 h-10 px-3 md:px-4 bg-petroleo text-white rounded-[10px] text-sm font-semibold hover:bg-petroleo-escuro transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" strokeWidth={2.4} />
                <span className="hidden sm:inline">Nova consulta</span>
                <span className="sm:hidden">Nova</span>
              </button>
            )}

            {/* Celular: abre o painel (sala de espera, confirmar, profissionais, calendário) */}
            <button
              ref={setBotaoPainelCelular}
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir painel do dia"
              className="md:hidden relative w-10 h-10 grid place-items-center rounded-[10px] bg-white ring-1 ring-inset ring-linha text-tinta-3 shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4" />
              {waitingToday.length + aConfirmar.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-gengiva ring-2 ring-white" />
              )}
            </button>

            {/* Computador: mostra/esconde o painel do dia, à direita de Nova consulta.
                Com o painel escondido, mostra quantos estão na sala de espera e quantas faltam confirmar. */}
            <button
              onClick={alternarPainelAgenda}
              aria-expanded={!sidebarCollapsed}
              aria-label={`${sidebarCollapsed ? 'Mostrar' : 'Esconder'} painel do dia${waitingToday.length > 0 ? `, ${waitingToday.length} na sala de espera` : ''}${aConfirmar.length > 0 ? `, ${aConfirmar.length} a confirmar` : ''}`}
              className={cn(
                'hidden md:flex items-center gap-1.5 h-10 px-3 rounded-[10px] text-sm font-semibold ring-1 ring-inset shrink-0 transition-colors',
                sidebarCollapsed ? 'bg-white text-tinta ring-linha hover:ring-petroleo/40' : 'bg-[#DFE6E7] text-tinta ring-transparent',
              )}
            >
              {sidebarCollapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
              Painel do dia
              {sidebarCollapsed && waitingToday.length > 0 && (
                <span title="Na sala de espera" className="text-xs font-semibold rounded-full px-1.5 py-px bg-[#ECE7FA] text-[#43348A] tabular-nums">
                  {waitingToday.length}
                </span>
              )}
              {sidebarCollapsed && aConfirmar.length > 0 && (
                <span title="Falta confirmar" className="text-xs font-semibold rounded-full px-1.5 py-px bg-[#FFF5E1] text-[#6A4A0C] tabular-nums">
                  {aConfirmar.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* ‹ Hoje › */}
            <div className="flex items-center h-9 bg-white rounded-[10px] ring-1 ring-inset ring-linha shrink-0">
              <button onClick={() => navigate('prev')} aria-label="Anterior" className="h-full px-2.5 text-tinta-3 hover:text-tinta">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="h-full px-3 text-sm font-semibold text-tinta border-x border-linha"
              >
                Hoje
              </button>
              <button onClick={() => navigate('next')} aria-label="Próximo" className="h-full px-2.5 text-tinta-3 hover:text-tinta">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Semana / Dia */}
            <div className="flex h-9 p-[3px] rounded-[10px] bg-[#DFE6E7] shrink-0" role="group" aria-label="Visualização">
              {([['timeGridWeek', 'Semana'], ['timeGridDay', 'Dia']] as const).map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  aria-pressed={view === v}
                  className={cn(
                    'px-3 rounded-[7px] text-[13px] transition-colors',
                    view === v ? 'bg-white text-tinta font-semibold shadow-[0_1px_2px_rgba(23,59,71,0.13)]' : 'text-tinta-3 font-medium hover:text-tinta',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Profissionais — computador */}
            <div className="hidden md:flex items-center gap-1.5 ml-1 min-w-0 overflow-x-auto">
              <button onClick={() => setSelectedProfessional(null)} aria-pressed={selectedProfessional === null} className={cn(chipClasse(selectedProfessional === null), 'px-3')}>
                Todos
              </button>
              {professionals.map((prof) => (
                <button
                  key={prof.id}
                  onClick={() => setSelectedProfessional(prof)}
                  aria-pressed={selectedProfessional?.id === prof.id}
                  title={prof.name}
                  className={cn(chipClasse(selectedProfessional?.id === prof.id), 'pl-1 pr-3')}
                >
                  <IniciaisProf prof={prof} />
                  {primeiroNome(prof.name)}
                </button>
              ))}
            </div>

            {/* Etiqueta — computador */}
            <div className="hidden md:flex ml-auto pl-2 empty:hidden">
              <FiltroEtiqueta
                etiquetas={etiquetas}
                valor={etiquetaFiltro}
                onChange={setEtiquetaFiltro}
                onVerLista={(botao) => abrirLista(botao, clinicTz)}
              />
            </div>
          </div>
        </div>

        {cancelNotices.length > 0 && noticeKey !== dismissedNoticeKey && (
          <div role="status" className="mx-3 md:mx-6 mb-3 rounded-xl bg-[#FEF3C7] ring-1 ring-[#FDE68A] px-3 py-2 flex items-start gap-2 text-sm text-[#92400E]">
            <MessageCircleOff className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold">
                {cancelNotices.length} paciente(s) desmarcaram pelo WhatsApp
              </p>
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {cancelNotices.map(({ appointment }) => (
                  <li key={appointment.id}>
                    <button
                      onClick={(e) => openNoticeAppointment(appointment, e.currentTarget)}
                      className="underline underline-offset-2 hover:text-[#78350F] text-left"
                    >
                      {appointment.patient?.name || 'Paciente'}, {formatNoticeTime(appointment.start_time, clinicTz)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => setDismissedNoticeKey(noticeKey)}
              title="Dispensar aviso"
              className="p-1 rounded-md hover:bg-[#FDE68A] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {erroFluxo && (
          <div role="alert" className="mx-3 md:mx-6 mb-3 rounded-xl bg-red-50 ring-1 ring-red-200 px-3 py-2 flex items-center justify-between gap-2 text-sm text-red-700">
            <span>{erroFluxo}</span>
            <button onClick={() => setErroFluxo('')} title="Dispensar aviso" className="p-1 rounded-md hover:bg-red-100 shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {erroConsultas && (
          <div role="alert" className="mx-3 md:mx-6 mb-3 rounded-xl bg-red-50 ring-1 ring-red-200 px-3 py-2 flex items-center justify-between gap-2 text-sm text-red-700">
            <span>Não foi possível carregar as consultas deste período.</span>
            <button onClick={() => setReloadKey((k) => k + 1)} className="font-semibold underline underline-offset-2 shrink-0">
              Tentar novamente
            </button>
          </div>
        )}

        <div className="relative flex-1 min-h-0 mx-2 md:mx-6 mb-2 md:mb-5 bg-white rounded-xl ring-1 ring-linha overflow-hidden flex flex-col">
          <LegendaSituacao />
          {carregandoConsultas && (
            <div role="status" aria-label="Carregando consultas" className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
              <div className="w-8 h-8 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          <div className="flex-1 min-h-0">
            <CalendarioAgenda
              key={agendaState.version}
              view={view}
              currentDate={currentDate}
              appointments={filteredAppointments}
              indicators={indicators}
              pagamentos={pagamentos}
              onDateClick={(date, hour) => { if (editarAgenda) abrirNovaConsulta({ date, hour }) }}
              onEventClick={openPopover}
              podeMarcar={editarAgenda}
              etiquetasPorId={etiquetasPorId}
            />
          </div>
        </div>
      </div>

      {/* Painel do dia — computador */}
      <aside
        className="hidden md:block shrink-0 overflow-y-auto overflow-x-hidden"
        style={{ width: sidebarCollapsed ? 0 : 314, transition: 'width 0.22s ease' }}
        aria-label="Painel do dia"
      >
        <div className="w-[314px] pr-6 pt-5 pb-5">
          {renderPainel(false)}
        </div>
      </aside>

      {/* Painel do dia — celular (gaveta pela direita) */}
      <div
        className={cn(
          'fixed top-14 right-0 bottom-16 z-30 w-80 max-w-[88vw] bg-porcelana border-l border-linha flex flex-col overflow-y-auto md:hidden shadow-xl transition-transform duration-300 ease-in-out',
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        )}
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <span className="font-display text-lg font-semibold text-tinta">Hoje</span>
          <button onClick={() => setSidebarOpen(false)} aria-label="Fechar painel" className="p-1.5 rounded-md text-tinta-3 hover:bg-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-3 pb-4">{renderPainel(true)}</div>
      </div>
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-tinta/30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {saida && clinicId && (
        <ModalSaida
          appointment={saida.apt}
          clinicId={clinicId}
          retornoSugerido={saida.retorno}
          fuso={clinicTz}
          onClose={() => { setSaida(null); recarregar() }}
          onConcluida={() => { mostrarDesfazer('saida', saida.apt); setSaida(null); recarregar() }}
          onAgendarRetorno={(o) => abrirNovaConsulta(o)}
        />
      )}

      {clinicId && (
        <ModalNovaConsulta
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSaved={() => { setReloadKey((k) => k + 1) }}
          initialDate={modalDate}
          initialHour={modalHour}
          initialProfessionalId={modalProfessionalId ?? selectedProfessional?.id}
          initialPatientId={modalPatientId}
          initialNotes={modalNotes}
          clinicId={clinicId}
          professionals={professionals}
          patients={patients}
          insurancePlans={insurancePlans}
          podeCadastrarPaciente={cadastrarPaciente}
          onPacienteCriado={(novo) => setPatients((ps) => [...ps, novo].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))}
          etiquetas={etiquetas}
          onEtiquetaCriada={etiquetaCriada}
        />
      )}

      {listaEtiqueta && etiquetaFiltrada && clinicId && (
        <ListaEtiqueta
          key={`${etiquetaFiltrada.id}|${selectedProfessional?.id ?? ''}|${listaEtiqueta.desdeIso}`}
          clinicId={clinicId}
          etiqueta={etiquetaFiltrada}
          professionalId={selectedProfessional?.id ?? null}
          desdeIso={listaEtiqueta.desdeIso}
          fuso={clinicTz}
          onAbrir={(apt) => { fecharLista(false); abrirNaAgenda(apt) }}
          onFechar={() => fecharLista()}
        />
      )}

      {popover && (
        <PopoverConsulta
          appointment={popover.apt}
          anchorRect={popover.rect}
          onClose={() => setPopover(null)}
          onEdit={(apt) => { setPopover(null); setEditingApt(apt) }}
          onAddEvolucao={() => { setPopover(null); setEvolutionApt(popover.apt) }}
          onStatusChanged={(feito) => { if (feito) mostrarDesfazer(feito.acao, feito.antes); recarregar() }}
          onIniciar={(apt) => void iniciar(apt)}
          onFinalizar={(apt) => void finalizar(apt)}
          onSaida={(apt) => setSaida({ apt, retorno: null })}
          whatsapp={indicators.get(popover.apt.id)}
          pagamento={pagamentos.get(popover.apt.id)}
          etiquetas={etiquetasDaConsulta(popover.apt, etiquetasPorId)}
        />
      )}

      {editingApt && (
        <ModalEditarConsulta
          open={true}
          appointment={editingApt}
          professionals={professionals}
          onClose={() => setEditingApt(null)}
          onSaved={() => { setEditingApt(null); setReloadKey((k) => k + 1) }}
          etiquetas={etiquetas}
          onEtiquetaCriada={etiquetaCriada}
        />
      )}

      {evolutionApt && clinicId && escreverProntuario && (
        <ModalEvolucao
          open={true}
          appointment={evolutionApt}
          professionals={professionals}
          clinicId={clinicId}
          onClose={() => {
            setEvolutionApt(null)
            // Fechou sem salvar durante o Finalizar: segue o fluxo sem retorno.
            const doFinalizar = evolucaoDoFinalizar.current
            evolucaoDoFinalizar.current = null
            if (doFinalizar) continuarFinalizar(doFinalizar, null)
          }}
          onSaved={(retorno) => {
            const apt = evolutionApt
            setEvolutionApt(null)
            const doFinalizar = evolucaoDoFinalizar.current
            evolucaoDoFinalizar.current = null
            if (doFinalizar) {
              // No Finalizar o retorno vai para a tela de saída (ou para a Nova consulta, se a saída não abrir).
              continuarFinalizar(doFinalizar, retorno)
            } else if (retorno) {
              abrirNovaConsulta({
                date: dataDoRetorno(retorno.data),
                patientId: apt.patient_id,
                professionalId: retorno.professionalId,
                notes: `Retorno: ${retorno.motivo}`,
              })
            }
          }}
        />
      )}

      {perguntaEvolucao && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) pularEvolucao(perguntaEvolucao) }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="pergunta-evolucao" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl space-y-4">
            <p id="pergunta-evolucao" className="text-sm text-tinta">Registrar evolução agora?</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => pularEvolucao(perguntaEvolucao)}
                className="px-4 py-2 rounded-lg border border-linha text-sm text-tinta hover:bg-porcelana-2"
              >
                Pular
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => { evolucaoDoFinalizar.current = perguntaEvolucao; setEvolutionApt(perguntaEvolucao); setPerguntaEvolucao(null) }}
                className="px-4 py-2 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro"
              >
                Registrar evolução
              </button>
            </div>
          </div>
        </div>
      )}

      {aviso && TEXTO_DESFAZER[aviso.acao] && (
        <AvisoDesfazer
          key={aviso.id}
          texto={TEXTO_DESFAZER[aviso.acao]!}
          onDesfazer={() => void desfazer(aviso)}
          onFim={() => setAviso(null)}
        />
      )}
    </div>
  )
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** "Dra. Helena Prado" → "Helena" (sem o título). */
function primeiroNome(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter((p) => !/^dra?\.?$/i.test(p))
  return partes[0] ?? nome
}

/** "Dra. Helena Prado" → "HP". */
function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter((p) => !/^dra?\.?$/i.test(p))
  if (partes.length === 0) return ''
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : ''
  return (partes[0][0] + ultima).toUpperCase()
}

/** Bolinha com as iniciais do dentista, na cor dele. */
function IniciaisProf({ prof }: { prof: Professional }) {
  return (
    <span
      className="w-6 h-6 rounded-full grid place-items-center text-[10px] font-bold text-white shrink-0"
      style={{ backgroundColor: prof.color || '#5E6E75' }}
      aria-hidden="true"
    >
      {iniciais(prof.name)}
    </span>
  )
}

/** Linha de paciente nos cartões do painel do dia. */
function PainelLinha({ apt, cor, detalhe, acao, onClick }: {
  apt: Appointment
  cor: { bg: string; fg: string }
  detalhe: React.ReactNode
  /** Botão do passo seguinte (só para quem escreve na agenda). */
  acao?: { rotulo: string; onClick: () => void }
  onClick: (el: HTMLElement) => void
}) {
  const nome = apt.patient?.name || 'Paciente'
  return (
    <li className="border-t border-porcelana first:border-t-0 flex items-center gap-2">
      <button
        onClick={(e) => onClick(e.currentTarget)}
        className="min-w-0 flex-1 flex items-center gap-2.5 py-2 text-left rounded-md hover:bg-porcelana-2 transition-colors"
      >
        <span
          className="w-8 h-8 rounded-full grid place-items-center text-[11px] font-bold shrink-0"
          style={{ backgroundColor: cor.bg, color: cor.fg }}
          aria-hidden="true"
        >
          {iniciais(nome)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-tinta truncate">{nome}</span>
          <span className="block text-[12.5px] text-tinta-4 truncate tabular-nums">{detalhe}</span>
        </span>
      </button>
      {acao && (
        <button
          onClick={acao.onClick}
          className="shrink-0 h-7 px-2.5 rounded-lg bg-petroleo text-white text-xs font-semibold hover:bg-petroleo-escuro transition-colors"
        >
          {acao.rotulo}
        </button>
      )}
    </li>
  )
}

/** "Chegou 14:05 · há 12 min" (ou "—" sem horário); com `comCor`, o tempo muda de cor conforme a espera. */
function TempoNoPainel({ iso, rotulo, agora, fuso, comCor, sufixo }: {
  iso: string | null | undefined
  rotulo: string
  agora: Date
  fuso: string
  comCor?: boolean
  sufixo?: string
}) {
  if (!iso) return <>—{sufixo}</>
  const min = minutosDesde(iso, agora)
  return (
    <>
      {rotulo} {formatHora(new Date(iso), fuso)} ·{' '}
      <span className={cn(comCor ? CLASSE_ESPERA[corEspera(min)] : undefined, comCor && corEspera(min) !== 'neutro' && 'font-semibold')}>
        {textoHa(min)}
      </span>
      {sufixo}
    </>
  )
}
