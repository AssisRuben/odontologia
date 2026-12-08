'use client'

import { formatCpf } from '@/lib/payments/cpf'
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  ChevronLeft, Phone, Edit2, Tag, Plus,
  Calendar, Clock, User2, MessageCircle,
} from 'lucide-react'
import { format, parseISO, differenceInYears } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { getInitials, formatPhone, formatCurrency } from '@/lib/utils'
import {
  parsePatientNotes, serializePatientNotes,
} from '@/types'
import type { Patient, Appointment, Payment, FiscalInvoice, Professional, InsurancePlan } from '@/types'
import { ModalEvolucao } from '@/components/agenda/ModalEvolucao'
import { ModalNovaConsulta } from '@/components/agenda/ModalNovaConsulta'
import { profissionalPadrao } from '@/lib/pacientes/novaEvolucao'
import { comDentista, consultaDeHoje } from '@/lib/voz/consultaDeHoje'
import { semRetorno } from '@/lib/voz/pendencias'
import { useVozStore } from '@/store/vozStore'
import { Odontograma } from '@/components/paciente/Odontograma'
import { ModalCategoria, CATEGORIA_COLORS } from '@/components/paciente/ModalCategoria'
import { ModalEditarPaciente } from '@/components/paciente/ModalEditarPaciente'
import { TabAnamneses } from '@/components/paciente/TabAnamneses'
import { TabOrcamentos } from '@/components/paciente/TabOrcamentos'
import { HistoricoAnterior } from '@/components/paciente/HistoricoAnterior'
import { TabDocumentos } from '@/components/paciente/TabDocumentos'
import { TabTratamentos } from '@/components/paciente/TabTratamentos'
import { TabProteses } from '@/components/paciente/TabProteses'
import { TabConsultas } from '@/components/paciente/TabConsultas'
import { FaixaEmAtendimento } from '@/components/paciente/FaixaEmAtendimento'
import { PortalDoPaciente } from '@/components/paciente/PortalDoPaciente'
import { useClinicStore } from '@/store/clinicStore'
import { ModalEnviarWhatsApp } from '@/components/mensagens/ModalEnviarWhatsApp'
import ListaPagamentos from '@/components/pagamentos/ListaPagamentos'
import { ModalNovaCobranca } from '@/components/pagamentos/ModalNovaCobranca'
import { normalizePhone } from '@/lib/messaging/phone'
import { abaPermitida, usePode } from '@/lib/acesso/tela'
import { exibirCpfCnpj } from '@/lib/mascaras'

// ─── helpers ────────────────────────────────────────────────────────────────

const AVATAR_COLORS = ['#3B82F6','#10B981','#F59E0B','#EF4444','#8B5CF6','#06B6D4','#F97316','#EC4899']
function getAvatarColor(name: string) {
  let h = 0
  for (const c of name) h = c.charCodeAt(0) + ((h << 5) - h)
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length]
}

function calcAge(birthdate: string) {
  return differenceInYears(new Date(), parseISO(birthdate))
}


type Tab = 'visao-geral' | 'consultas' | 'anamneses' | 'orcamentos' | 'tratamentos' | 'proteses' | 'pagamentos' | 'evolucoes' | 'documentos'

const TABS: { id: Tab; label: string }[] = [
  { id: 'visao-geral',  label: 'Visão Geral' },
  { id: 'consultas',    label: 'Consultas' },
  { id: 'anamneses',    label: 'Anamneses' },
  { id: 'orcamentos',   label: 'Orçamentos' },
  { id: 'tratamentos',  label: 'Tratamentos' },
  { id: 'proteses',     label: 'Próteses' },
  { id: 'pagamentos',   label: 'Pagamentos' },
  { id: 'evolucoes',    label: 'Evoluções' },
  { id: 'documentos',   label: 'Documentos' },
]

interface PatientEvolution {
  id: string
  date: string
  appointment_id: string | null
  description: string
  images: string[] | null
  ai_used: boolean
  professional?: { name: string; color: string | null } | null
}

const GENDER_PT: Record<string, string> = { M: 'Masculino', F: 'Feminino', O: 'Outro' }

// ─── página ─────────────────────────────────────────────────────────────────

export default function PacienteDetalhePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-[calc(100vh-56px)]">
          <div className="w-8 h-8 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PacienteDetalhe params={params} />
    </Suspense>
  )
}

function PacienteDetalhe({ params }: { params: Promise<{ id: string }> }) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const [patient, setPatient]         = useState<Patient | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [evolutions, setEvolutions]   = useState<PatientEvolution[]>([])
  const [payments, setPayments]       = useState<Payment[]>([])
  const [invoices, setInvoices]       = useState<FiscalInvoice[]>([])
  const [loading, setLoading]         = useState(true)
  const [activeTab, setActiveTab]     = useState<Tab>(() => {
    const aba = searchParams.get('aba')
    return TABS.some(t => t.id === aba) ? (aba as Tab) : 'visao-geral'
  })
  const [tags, setTags]               = useState<string[]>([])
  const [clinicalNotes, setClinicalNotes] = useState('')
  const [modalCatOpen, setModalCatOpen] = useState(false)
  const [modalEditOpen, setModalEditOpen] = useState(false)
  const [modalWaOpen, setModalWaOpen] = useState(false)
  const [waNotice, setWaNotice]       = useState(false)
  const [modalCobrancaOpen, setModalCobrancaOpen] = useState(false)
  const [treatRefresh, setTreatRefresh] = useState(0)
  const { clinicId, permissoes, isOwner } = useClinicStore()
  const editarPaciente = usePode('pacientes', 'write')
  const verProntuario = usePode('prontuario', 'read')
  const escreverProntuario = usePode('prontuario', 'write')
  const cobrar = usePode('financeiro', 'write')
  const enviarMensagem = usePode('mensagens', 'write')
  // Nova evolução pelo prontuário (sem consulta) e, se a IA sugerir retorno, a nova consulta.
  const [evolucaoAberta, setEvolucaoAberta] = useState(false)
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [insurancePlans, setInsurancePlans] = useState<InsurancePlan[]>([])
  const [retorno, setRetorno] = useState<{ data: string; motivo: string; professionalId: string } | null>(null)
  const [recarregar, setRecarregar] = useState(0)
  const [profsCarregados, setProfsCarregados] = useState(false)
  // Evolução aberta pelo Ok Dental (?voz=evolucao&prof=): consulta de hoje, se houver, e o dentista pedido.
  const [evolucaoVoz, setEvolucaoVoz] = useState<{ appointment: Appointment | null; prof: string | null } | null>(null)
  const evolucaoAbertaRef = useRef(false)
  useEffect(() => { evolucaoAbertaRef.current = evolucaoAberta }, [evolucaoAberta])

  // Navegação do Ok Dental para a ficha já aberta não remonta a página: segue a aba pedida na URL.
  const abaParam = searchParams.get('aba')
  const vozParam = searchParams.get('voz')
  const retornoParam = searchParams.get('retorno')
  const chaveAba = `${abaParam}|${vozParam}|${retornoParam}`
  const [chaveAbaVista, setChaveAbaVista] = useState(chaveAba)
  if (chaveAba !== chaveAbaVista) {
    setChaveAbaVista(chaveAba)
    if ((vozParam || retornoParam) && TABS.some((t) => t.id === abaParam)) setActiveTab(abaParam as Tab)
  }

  useEffect(() => {
    if (!clinicId) return
    const supabase = createClient()
    Promise.all([
      supabase.from('professionals').select('*').eq('clinic_id', clinicId).order('name'),
      supabase.from('insurance_plans').select('*').eq('clinic_id', clinicId).order('name'),
      supabase.auth.getUser(),
    ]).then(([profRes, planRes, userRes]) => {
      setProfessionals((profRes.data as Professional[]) || [])
      setInsurancePlans((planRes.data as InsurancePlan[]) || [])
      setUserId(userRes.data.user?.id ?? null)
      setProfsCarregados(true)
    })
  }, [clinicId])

  /** Tira da URL os parâmetros já consumidos, mantendo a aba. */
  function limparParametros(nomes: string[]) {
    const q = new URLSearchParams(searchParams.toString())
    nomes.forEach((n) => q.delete(n))
    const qs = q.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  // ?voz=evolucao (Ok Dental): abre a evolução; se já está aberta, não remonta (preserva o ditado).
  function abrirEvolucaoVoz(p: Patient) {
    if (!evolucaoAbertaRef.current) {
      const pedido = searchParams.get('prof')
      const prof = pedido && professionals.some((x) => x.id === pedido) ? pedido : null
      setEvolucaoVoz({
        appointment: comDentista(consultaDeHoje(appointments, p.id, format(new Date(), 'yyyy-MM-dd')), prof),
        prof,
      })
      setEvolucaoAberta(true)
    }
    limparParametros(['voz', 'prof'])
  }

  // ?retorno=<data>&prof=&motivo= (pendência do Ok Dental): abre a nova consulta do retorno.
  function abrirRetornoDaUrl() {
    const data = searchParams.get('retorno') ?? ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      setRetorno({ data, motivo: searchParams.get('motivo') ?? '', professionalId: searchParams.get('prof') ?? '' })
    }
    limparParametros(['retorno', 'prof', 'motivo'])
  }

  useEffect(() => {
    if (vozParam !== 'evolucao') return
    // Sem permissão (já carregada) para escrever no prontuário: só limpa a URL.
    if (permissoes !== null && !escreverProntuario) return limparParametros(['voz', 'prof'])
    if (loading || !patient || !clinicId || !profsCarregados || !escreverProntuario) return
    abrirEvolucaoVoz(patient)
  }, [vozParam, loading, patient, clinicId, profsCarregados, escreverProntuario, permissoes]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!retornoParam || loading || !patient || !clinicId) return
    // Parâmetro de uso único vindo da URL (sistema externo): consome e limpa.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    abrirRetornoDaUrl()
  }, [retornoParam, loading, patient, clinicId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    async function load() {
      const { id } = await params
      const supabase = createClient()
      const [patRes, aptsRes, paymentsRes, evoRes] = await Promise.all([
        supabase.from('patients').select('*, insurance_plan:insurance_plans(*)').eq('id', id).single(),
        supabase.from('appointments').select('*, professional:professionals(*)').eq('patient_id', id).order('start_time', { ascending: false }),
        supabase.from('payments').select('*').eq('patient_id', id).order('due_date', { ascending: false }),
        supabase.from('evolutions')
          .select('id, date, appointment_id, description, images, ai_used, professional:professionals(name, color)')
          .eq('patient_id', id)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false }),
      ])
      const p = patRes.data as Patient | null
      setPatient(p)
      setAppointments(aptsRes.data || [])
      setPayments(paymentsRes.data || [])
      if (paymentsRes.data?.length) {
        const { data: inv } = await supabase.from('fiscal_invoices').select('*').in('payment_id', paymentsRes.data.map((x: Payment) => x.id))
        setInvoices((inv as FiscalInvoice[]) || [])
      }
      setEvolutions((evoRes.data as unknown as PatientEvolution[]) || [])
      if (p) {
        const parsed = parsePatientNotes(p.notes)
        setTags(parsed.tags)
        setClinicalNotes(parsed.notes)
      }
      setLoading(false)
    }
    load()
  }, [params, recarregar])

  async function loadInvoices(list: Payment[]) {
    if (list.length === 0) { setInvoices([]); return }
    const { data } = await createClient().from('fiscal_invoices').select('*').in('payment_id', list.map(p => p.id))
    setInvoices((data as FiscalInvoice[]) || [])
  }

  async function reloadPayments() {
    if (!patient) return
    const supabase = createClient()
    const { data } = await supabase.from('payments').select('*').eq('patient_id', patient.id).order('due_date', { ascending: false })
    setPayments(data || [])
    await loadInvoices(data || [])
  }

  async function handleSaveTags(newTags: string[]) {
    if (!patient) return
    const supabase = createClient()
    const newNotes = serializePatientNotes(newTags, clinicalNotes)
    await supabase.from('patients').update({ notes: newNotes }).eq('id', patient.id)
    setTags(newTags)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-56px)]">
        <div className="w-8 h-8 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!patient) {
    return <div className="p-6 text-tinta-3">Paciente não encontrado.</div>
  }

  const firstAppointment = appointments.length > 0
    ? appointments[appointments.length - 1]
    : null

  const lastEvolutions = evolutions.slice(0, 5)
  const waDisabledHint = patient.whatsapp_opt_out
    ? 'Paciente optou por não receber WhatsApp'
    : (normalizePhone(patient.whatsapp ?? null) ?? normalizePhone(patient.phone ?? null)) ? null : 'Sem WhatsApp válido'
  const patientCode = patient.id.replace(/-/g, '').slice(0, 6).toUpperCase()
  // Abas que o cargo vê; se a pedida (?aba=) não está entre elas, abre a primeira.
  const abas = permissoes === null ? [] : TABS.filter((t) => abaPermitida(t.id, permissoes, isOwner))
  const aba: Tab | null = abas.some((t) => t.id === activeTab) ? activeTab : (abas[0]?.id ?? null)

  return (
    <div className="min-h-screen bg-porcelana">
      {/* Header */}
      <div className="border-b border-linha">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="pt-4 pb-2">
            {clinicId && <FaixaEmAtendimento patientId={patient.id} clinicId={clinicId} />}
            <Link href="/pacientes" className="inline-flex items-center gap-1 text-sm text-tinta-3 hover:text-tinta mb-4">
              <ChevronLeft className="w-4 h-4" />
              Pacientes
            </Link>

            <div className="flex items-start gap-4">
              {/* Avatar */}
              <div
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center text-white text-lg font-bold shrink-0"
                style={{ backgroundColor: getAvatarColor(patient.name) }}
              >
                {getInitials(patient.name)}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-tinta uppercase tracking-wide">
                  {patient.name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm text-tinta-3">
                  {patient.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5 text-[#25D366]" />
                      {formatPhone(patient.phone)}
                    </span>
                  )}
                  {firstAppointment && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Primeiro atendimento:{' '}
                      {format(parseISO(firstAppointment.start_time), "dd/MM/yyyy", { locale: ptBR })}
                    </span>
                  )}
                </div>

                {patient.source === 'whatsapp' && !patient.cpf && (
                  <p className="mt-2 inline-flex items-center rounded-md bg-[#FEF3C7] px-2.5 py-1 text-xs font-medium text-[#92400E]">
                    Cadastrado pelo WhatsApp — complete CPF e dados no atendimento
                  </p>
                )}

                {/* Tags */}
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold text-white"
                      style={{ backgroundColor: CATEGORIA_COLORS[tag] || '#5E6E75' }}
                    >
                      {tag}
                    </span>
                  ))}
                  {editarPaciente && <button
                    onClick={() => setModalCatOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border border-dashed border-linha-forte text-tinta-3 hover:border-petroleo hover:text-petroleo transition-colors"
                  >
                    <Tag className="w-3 h-3" />
                    Categorizar
                  </button>}
                </div>

                <PortalDoPaciente patientId={patient.id} podeEscrever={editarPaciente} />
              </div>

              {/* Ações */}
              <div className="flex items-center gap-2 shrink-0">
                {enviarMensagem && <button
                  onClick={() => setModalWaOpen(true)}
                  disabled={!!waDisabledHint}
                  title={waDisabledHint ?? undefined}
                  className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg border border-linha text-sm font-medium text-tinta-2 hover:bg-porcelana transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent">
                  <MessageCircle className="w-4 h-4 text-[#25D366]" />
                  <span className="hidden sm:inline">Enviar WhatsApp</span>
                </button>}
                {editarPaciente && <button
                  onClick={() => setModalEditOpen(true)}
                  className="hidden sm:flex items-center gap-2 px-4 py-2 rounded-lg border border-linha text-sm font-medium text-tinta-2 hover:bg-porcelana transition-colors">
                  <Edit2 className="w-4 h-4" />
                  Editar
                </button>}
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex overflow-x-auto -mb-px mt-3 gap-0 scrollbar-hide">
            {abas.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 sm:px-4 py-3 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                  aba === tab.id
                    ? 'border-petroleo text-petroleo'
                    : 'border-transparent text-tinta-3 hover:text-tinta'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Conteúdo das abas */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* ── Visão Geral ─────────────────────────────────────────────────── */}
        {aba === 'visao-geral' && (
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Coluna esquerda */}
            <div className="lg:w-80 xl:w-96 shrink-0 space-y-4">

              {/* Card Informações */}
              <div className="bg-white rounded-xl border border-linha p-4">
                <h3 className="text-sm font-semibold text-tinta mb-4">Informações</h3>
                <div className="space-y-3">
                  <InfoRow label="Código do paciente" value={patientCode} />
                  <InfoRow
                    label="Preferência de lembretes"
                    value={patient.whatsapp ? 'WhatsApp' : patient.phone ? 'Telefone' : 'E-mail'}
                  />
                  {patient.phone && (
                    <InfoRow label="Celular" value={formatPhone(patient.phone)} />
                  )}
                  {patient.birthdate && (
                    <InfoRow
                      label="Data de nascimento"
                      value={`${format(parseISO(patient.birthdate), 'dd/MM/yyyy')} — ${calcAge(patient.birthdate)} anos`}
                    />
                  )}
                  {patient.gender && (
                    <InfoRow label="Gênero" value={GENDER_PT[patient.gender] || patient.gender} />
                  )}
                  <InfoRow
                    label="Convênio"
                    value={patient.insurance_plan?.name || 'Particular'}
                  />
                  {patient.cpf && (
                    <InfoRow label="CPF" value={exibirCpfCnpj(patient.cpf)} />
                  )}
                  {(patient.payer_name || patient.payer_cpf) && (
                    <InfoRow
                      label="Responsável pelo pagamento"
                      value={[patient.payer_name, patient.payer_cpf ? formatCpf(patient.payer_cpf) : null].filter(Boolean).join(' · ')}
                    />
                  )}
                  {patient.email && (
                    <InfoRow label="E-mail" value={patient.email} />
                  )}
                  {clinicalNotes && (
                    <div>
                      <p className="text-xs text-tinta-4 mb-0.5">Observações clínicas</p>
                      <p className="text-sm text-tinta-2 whitespace-pre-wrap">{clinicalNotes}</p>
                    </div>
                  )}
                </div>
              </div>

            </div>

            {/* Coluna direita */}
            <div className="flex-1 min-w-0 space-y-4">

              {/* Card Odontograma */}
              <div className="bg-white rounded-xl border border-linha p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-tinta mb-4">Odontograma</h3>
                <Odontograma
                  patientId={patient.id}
                  clinicId={clinicId || ''}
                  refreshKey={treatRefresh}
                />
              </div>

              {/* Card Últimas Evoluções (só com acesso ao prontuário) */}
              {verProntuario && <div className="bg-white rounded-xl border border-linha p-4 sm:p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-tinta">Últimas Evoluções</h3>
                  {escreverProntuario && <button
                    type="button"
                    onClick={() => setEvolucaoAberta(true)}
                    disabled={!clinicId}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-linha text-xs font-medium text-tinta-2 hover:bg-porcelana transition-colors disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>}
                </div>

                {lastEvolutions.length === 0 ? (
                  <p className="text-sm text-tinta-4">Nenhuma evolução registrada.</p>
                ) : (
                  <div className="space-y-3">
                    {lastEvolutions.map((ev) => (
                      <EvolutionCard key={ev.id} ev={ev} />
                    ))}
                  </div>
                )}
              </div>}
            </div>
          </div>
        )}

        {/* ── Consultas ───────────────────────────────────────────────────── */}
        {aba === 'consultas' && (
          <TabConsultas consultas={appointments} evolucoes={evolutions} />
        )}

        {/* ── Tratamentos ─────────────────────────────────────────────────── */}
        {aba === 'tratamentos' && clinicId && (
          <TabTratamentos
            patientId={patient.id}
            clinicId={clinicId}
            onTreatmentSaved={() => setTreatRefresh(v => v + 1)}
          />
        )}

        {/* ── Próteses ────────────────────────────────────────────────────── */}
        {aba === 'proteses' && clinicId && (
          <TabProteses patient={{ id: patient.id, name: patient.name }} />
        )}

        {/* ── Pagamentos ──────────────────────────────────────────────────── */}
        {aba === 'pagamentos' && (
          <>
          <div className="bg-white rounded-xl border border-linha overflow-hidden">
            <div className="px-5 py-4 border-b border-linha flex items-center justify-between">
              <h3 className="text-sm font-semibold text-tinta">Pagamentos</h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-tinta-3">{payments.length} lançamento(s)</span>
                {cobrar && (
                  <button onClick={() => setModalCobrancaOpen(true)}
                    className="flex items-center gap-1.5 px-3 h-8 bg-petroleo text-white text-xs font-medium rounded-lg hover:bg-petroleo-escuro transition-colors">
                    <Plus className="w-3.5 h-3.5" /> Nova cobrança
                  </button>
                )}
              </div>
            </div>
            <ListaPagamentos payments={payments} invoices={invoices} onChanged={reloadPayments} />

            {/* Totalizador */}
            {payments.length > 0 && (
              <div className="px-5 py-3 bg-porcelana-2 border-t border-linha flex items-center justify-between">
                <span className="text-xs font-medium text-tinta-3">Total pago</span>
                <span className="text-sm font-bold text-[#10B981]">
                  {formatCurrency(payments.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0))}
                </span>
              </div>
            )}
          </div>
          <HistoricoAnterior patientId={patient.id} />
          </>
        )}

        {/* ── Evoluções ───────────────────────────────────────────────────── */}
        {aba === 'evolucoes' && (
          <div className="space-y-3">
            <div className="bg-white rounded-xl border border-linha px-5 py-3.5 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-tinta">
                Evoluções
                {evolutions.length > 0 && <span className="ml-1.5 font-normal text-tinta-4">{evolutions.length}</span>}
              </h3>
              {escreverProntuario && (
                <button
                  type="button"
                  onClick={() => setEvolucaoAberta(true)}
                  disabled={!clinicId}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-petroleo text-white text-xs font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nova evolução
                </button>
              )}
            </div>
            {evolutions.length === 0 ? (
              <div className="bg-white rounded-xl border border-linha flex items-center justify-center h-40 text-sm text-tinta-4">
                Nenhuma evolução registrada.
              </div>
            ) : (
              evolutions.map((ev) => (
                <EvolutionCard key={ev.id} ev={ev} full />
              ))
            )}
          </div>
        )}

        {/* ── Anamneses ───────────────────────────────────────────────────── */}
        {aba === 'anamneses' && clinicId && (
          <TabAnamneses patientId={patient.id} clinicId={clinicId} />
        )}

        {/* ── Orçamentos ──────────────────────────────────────────────────── */}
        {aba === 'orcamentos' && clinicId && (
          <TabOrcamentos patientId={patient.id} clinicId={clinicId} patient={patient} />
        )}

        {/* ── Documentos ──────────────────────────────────────────────────── */}
        {aba === 'documentos' && clinicId && (
          <TabDocumentos
            patientId={patient.id}
            clinicId={clinicId}
            paciente={{ id: patient.id, name: patient.name, cpf: patient.cpf ?? null, nascimento: patient.birthdate ?? null, sexo: patient.gender ? (GENDER_PT[patient.gender] || patient.gender) : null }}
            consultas={appointments.map(a => ({ id: a.id, start_time: a.start_time, end_time: a.end_time, status: a.status, professional_id: a.professional_id }))}
            professionals={professionals}
          />
        )}
      </div>

      {/* Modal Categoria */}
      <ModalCategoria
        open={modalCatOpen}
        currentTags={tags}
        onClose={() => setModalCatOpen(false)}
        onSave={handleSaveTags}
      />

      {waNotice && (
        <div role="status" className="fixed bottom-4 right-4 z-50 bg-tinta text-white text-sm px-4 py-2 rounded-lg shadow-lg">
          Mensagem enviada
        </div>
      )}

      {evolucaoAberta && clinicId && (
        <ModalEvolucao
          open={true}
          appointment={evolucaoVoz?.appointment ?? null}
          paciente={{ id: patient.id, name: patient.name }}
          profissionalInicial={evolucaoVoz?.prof ?? profissionalPadrao(professionals, userId, appointments.map((a) => a.professional_id))}
          professionals={professionals}
          clinicId={clinicId}
          onClose={() => { setEvolucaoAberta(false); setEvolucaoVoz(null) }}
          onSaved={(r) => {
            setEvolucaoAberta(false)
            setEvolucaoVoz(null)
            setRecarregar((k) => k + 1)
            if (r) setRetorno(r)
          }}
        />
      )}

      {retorno && clinicId && (
        <ModalNovaConsulta
          open={true}
          onClose={() => setRetorno(null)}
          onSaved={() => {
            setRetorno(null)
            setRecarregar((k) => k + 1)
            // Retorno marcado: some a pendência de retorno do Ok Dental deste paciente.
            const v = useVozStore.getState()
            v.setPendencias(semRetorno(v.pendencias, patient.id))
          }}
          initialDate={(() => { const [y, m, d] = retorno.data.split('-').map(Number); return new Date(y, m - 1, d) })()}
          initialPatientId={patient.id}
          initialProfessionalId={retorno.professionalId}
          initialNotes={retorno.motivo ? `Retorno: ${retorno.motivo}` : 'Retorno'}
          clinicId={clinicId}
          professionals={professionals}
          patients={[patient]}
          insurancePlans={insurancePlans}
        />
      )}

      {modalWaOpen && (
        <ModalEnviarWhatsApp
          patient={patient}
          appointments={appointments}
          onClose={() => setModalWaOpen(false)}
          onSent={() => { setWaNotice(true); setTimeout(() => setWaNotice(false), 4000) }}
        />
      )}

      {modalCobrancaOpen && (
        <ModalNovaCobranca
          patient={patient}
          onClose={() => setModalCobrancaOpen(false)}
          onCreated={reloadPayments}
        />
      )}

      {/* Modal Editar Paciente */}
      {modalEditOpen && (
        <ModalEditarPaciente
          open={modalEditOpen}
          patient={patient}
          onClose={() => setModalEditOpen(false)}
          onSaved={(updated) => { setPatient(updated); setModalEditOpen(false) }}
          onExcluido={() => router.push('/pacientes')}
        />
      )}
    </div>
  )
}

// ─── sub-componentes ─────────────────────────────────────────────────────────

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-tinta-4 mb-0.5">{label}</p>
      <p className="text-sm text-tinta font-medium">{value}</p>
    </div>
  )
}

function EvolutionCard({ ev, full = false }: { ev: PatientEvolution; full?: boolean }) {
  const name = ev.professional?.name || 'Profissional'
  const initials = ev.professional ? getInitials(ev.professional.name) : 'D'
  const fotos = (ev.images ?? []).filter((u) => /^https?:\/\//.test(u))
  return (
    <div className="bg-white rounded-xl border border-linha p-4">
      <div className="flex items-start gap-3">
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
          style={{ backgroundColor: ev.professional?.color || '#173B47' }}
        >
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs text-tinta-3">
              {name} ·{' '}
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {format(parseISO(ev.date), "d 'de' MMMM 'de' yyyy", { locale: ptBR })}
              </span>
            </p>
            {ev.ai_used && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#7C3AED] text-[10px] font-semibold">
                IA
              </span>
            )}
          </div>
          <p className={`mt-1.5 text-sm text-tinta leading-relaxed whitespace-pre-line ${full ? '' : 'line-clamp-3'}`}>
            {ev.description}
          </p>
          {full && fotos.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {fotos.map((url) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="Foto da evolução" className="w-20 h-20 object-cover rounded-lg border border-linha" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
