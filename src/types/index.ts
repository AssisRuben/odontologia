export interface Clinic {
  id: string
  name: string
  cnpj?: string
  phone?: string
  address?: string
  /** Taxas da maquininha por faixa (ver lib/payments/taxasMaquininha). */
  card_rates?: Record<string, number | string>
  whatsapp_key?: string
  whatsapp_phone?: string
  budget_validity_days?: number
  /** Quando o fechamento automático do dia foi ligado (null/ausente = desligado). */
  auto_close_since?: string | null
  created_at: string
}

export type AiTier = 'economico' | 'caprichado'

export interface AnamnesisQuestion {
  id: string
  text: string
  type: 'text' | 'yesno' | 'options'
  options?: string[]
}

export interface AnamnesisTemplate {
  id: string
  clinic_id: string
  name: string
  questions: AnamnesisQuestion[]
  is_default?: boolean
  created_at: string
}

export interface Professional {
  id: string
  clinic_id: string
  user_id?: string
  name: string
  cro?: string
  specialty?: string
  color: string
  working_hours?: Record<string, unknown>
  whatsapp_booking: boolean
  commission_rate: number | null
  commission_rate_insurance: number | null
  /** Dia 1 do mês a partir do qual há comissão (YYYY-MM-DD). */
  commission_start: string | null
  created_at: string
}

export interface InsurancePlan {
  id: string
  clinic_id: string
  name: string
  ans_registry: string | null
  provider_code: string | null
  closing_day: number | null
  submission_days: number
  payment_days: number
  appeal_days: number
  active: boolean
  created_at: string
}

export interface Patient {
  id: string
  clinic_id: string
  name: string
  cpf?: string
  phone?: string
  whatsapp?: string
  email?: string
  birthdate?: string
  gender?: string
  address?: {
    street?: string
    number?: string
    complement?: string
    neighborhood?: string
    city?: string
    state?: string
    zip?: string
  }
  insurance_plan_id?: string
  insurance_plan?: InsurancePlan
  insurance_card: string | null
  insurance_card_valid_until: string | null
  notes?: string
  whatsapp_opt_out?: boolean
  source: string | null
  payer_name?: string | null
  payer_cpf?: string | null
  created_at: string
}

// Helpers para persistir tags no campo notes como JSON
export function parsePatientNotes(raw?: string): { tags: string[]; notes: string } {
  if (!raw) return { tags: [], notes: '' }
  try {
    const obj = JSON.parse(raw)
    if (obj && typeof obj === 'object' && 'tags' in obj) {
      return { tags: obj.tags ?? [], notes: obj.notes ?? '' }
    }
  } catch {
    // notas em formato texto puro
  }
  return { tags: [], notes: raw }
}

export function serializePatientNotes(tags: string[], notes: string): string {
  if (tags.length === 0) return notes
  return JSON.stringify({ tags, notes })
}

export type AppointmentStatus =
  | 'scheduled'
  | 'confirmed'
  | 'waiting'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show'

/** Quem cancelou a consulta. */
export type CanceladoPor = 'patient' | 'professional'

export interface Appointment {
  id: string
  clinic_id: string
  patient_id: string
  professional_id: string
  start_time: string
  end_time: string
  status: AppointmentStatus
  /** Quem cancelou (só em consulta cancelada; vazio nos cancelamentos antigos). */
  cancelled_by?: CanceladoPor | null
  /** Horários do fluxo de atendimento (carimbados pelo banco / pelas ações da agenda). */
  arrived_at?: string | null
  started_at?: string | null
  finished_at?: string | null
  checked_out_at?: string | null
  procedure?: string
  notes?: string
  color?: string
  /** Ids das etiquetas da consulta (máx. 10). */
  tag_ids?: string[]
  source: string | null
  created_at: string
  patient?: Patient
  professional?: Professional
}

export type PaymentMethod =
  | 'dinheiro'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'pix'
  | 'boleto'
  | 'convenio'

export type PaymentStatus = 'pending' | 'paid' | 'overdue' | 'cancelled' | 'refunded'

export type ChargeKind = 'manual' | 'avulsa' | 'carne' | 'cartao_parcelado'

export interface Payment {
  id: string
  clinic_id: string
  patient_id: string
  appointment_id?: string
  amount: number
  payment_method?: PaymentMethod
  status: PaymentStatus
  due_date?: string
  paid_at?: string
  description?: string
  budget_id?: string
  charge_kind: ChargeKind
  charge_group_id?: string
  installment_number?: number
  installment_count?: number
  provider_charge_id?: string
  provider_installment_id?: string
  provider_state?: 'creating' | 'active'
  invoice_url?: string
  net_amount?: number
  alert?: 'chargeback' | 'refunded_with_invoice'
  updated_at?: string
  created_at: string
  patient?: Patient
}

export type FiscalInvoiceStatus = 'scheduled' | 'authorized' | 'error' | 'cancelling' | 'cancelled'

export interface FiscalInvoice {
  id: string
  clinic_id: string
  payment_id: string
  provider_invoice_id: string
  status: FiscalInvoiceStatus
  number?: string
  value: number
  description: string
  pdf_url?: string
  xml_url?: string
  error?: string
  created_at: string
  updated_at: string
}

export type ExpenseCategory =
  | 'aluguel' | 'contas' | 'material' | 'laboratorio' | 'servicos' | 'manutencao'
  | 'marketing' | 'conselho' | 'iptu_taxas' | 'tarifas' | 'salarios' | 'emolumentos'
  | 'equipamentos' | 'reformas' | 'cursos' | 'comissoes' | 'outras'

export type DeductionGroup = 'custeio' | 'pessoal' | 'emolumentos'

export interface Expense {
  id: string
  clinic_id: string
  description: string
  amount: number
  category: ExpenseCategory
  deduction_group: DeductionGroup | null
  payment_method?: PaymentMethod | null
  professional_id?: string | null
  notes?: string | null
  receipt_path?: string | null
  receipt_name?: string | null
  receipt_size?: number | null
  receipt_type?: string | null
  due_date?: string
  paid_at?: string
  status: 'pending' | 'paid' | 'overdue'
  recurrence_id?: string | null
  recurrence_month?: string | null
  created_at: string
  updated_at: string
}

export interface CashBalance {
  id: string
  clinic_id: string
  balance_date: string
  amount: number
  created_by: string | null
  created_at: string
}

export interface ExpenseRecurrence {
  id: string
  clinic_id: string
  description: string
  amount: number
  category: ExpenseCategory
  deduction_group: DeductionGroup | null
  payment_method: PaymentMethod | null
  day_of_month: number
  start_month: string
  end_month: string | null
  generated_until: string | null
  created_at: string
  updated_at: string
}

export interface HealthReceipt {
  payment_id: string
  clinic_id: string
  issued_at: string
  issued_by: string | null
}

export type ProstheticStatus = 'requested' | 'sent_to_lab' | 'returned' | 'installed'

export interface Laboratory {
  id: string
  clinic_id: string
  name: string
  phone?: string | null
  notes?: string | null
  active: boolean
}

export interface ProstheticEvent {
  id: string
  prosthetic_id: string
  from_status: ProstheticStatus | null
  to_status: ProstheticStatus
  note: string | null
  created_at: string
}

export interface Prosthetic {
  id: string
  clinic_id: string
  patient_id: string
  professional_id?: string
  laboratory?: string
  laboratory_id?: string | null
  tooth_region?: string | null
  lab_cost?: number | null
  expense_id?: string | null
  expense_generated?: boolean
  type?: string
  status: ProstheticStatus
  requested_at: string
  expected_at?: string
  notes?: string
  updated_at?: string
  patient?: Patient
  professional?: Professional
  lab?: Laboratory | null
  events?: ProstheticEvent[]
}

export type MovementKind = 'compra' | 'devolucao' | 'ajuste' | 'uso' | 'perda' | 'vencido'

export interface InventoryLot {
  id: string
  item_id: string
  lot_code: string | null
  expires_at: string | null
  quantity: number
  created_at: string
}

export interface InventoryItem {
  id: string
  clinic_id: string
  name: string
  category?: string
  quantity: number
  min_quantity: number
  unit?: string
  created_at: string
  active: boolean
  tracks_expiry: boolean
  ideal_quantity?: number | null
  supplier?: string | null
  updated_at?: string
  lots?: InventoryLot[]
}

export interface InventoryMovement {
  id: string
  item_id: string
  type: 'in' | 'out'
  quantity: number
  reason?: string
  created_at: string
  item?: InventoryItem
  kind?: MovementKind | null
  lot_id?: string | null
  expense_id?: string | null
  notes?: string | null
  created_by?: string | null
  lot?: { lot_code: string | null; expires_at: string | null } | null
  treatment_id?: string | null
  treatment?: { id: string; procedure: string; patient?: { id: string; name: string } | null } | null
}

export type MaterialStatus = 'pendente' | 'baixado' | 'dispensado'

export interface KitItem {
  id: string
  item_id: string
  quantity: number
  item?: { id: string; name: string; unit: string | null; quantity: number; active: boolean } | null
}

export interface Kit {
  id: string
  clinic_id: string
  name: string
  active: boolean
  created_at: string
  updated_at: string
  items?: KitItem[]
}

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Agendado',
  confirmed: 'Confirmado',
  waiting: 'Aguardando',
  in_progress: 'Em atendimento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Faltou',
}

/** Cor forte de cada status (etiquetas, faixas). */
export const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  scheduled: '#A86B12',
  confirmed: '#173B47',
  waiting: '#5B4BB0',
  in_progress: '#2F9A5E',
  completed: '#6E7C82',
  cancelled: '#C62828',
  no_show: '#B4531A',
}

/**
 * Fundo + texto de cada status, para os blocos da agenda. Os tons variam também em
 * claro/escuro (não só na cor), para continuarem distintos em monitor de imagem fraca:
 * Confirmado é o único escuro; Concluído e Cancelado, os mais claros.
 */
export const APPOINTMENT_STATUS_SOFT: Record<AppointmentStatus, { bg: string; fg: string }> = {
  scheduled: { bg: '#FFDB70', fg: '#4D3300' },
  confirmed: { bg: '#1F5A6B', fg: '#FFFFFF' },
  waiting: { bg: '#A893F7', fg: '#1E1450' },
  in_progress: { bg: '#8FDBAE', fg: '#0B3D22' },
  completed: { bg: '#E6E9EA', fg: '#4B5A60' },
  cancelled: { bg: '#FFE4E4', fg: '#9C1717' },
  no_show: { bg: '#F59A5A', fg: '#421800' },
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  dinheiro: 'Dinheiro',
  cartao_credito: 'Cartão de Crédito',
  cartao_debito: 'Cartão de Débito',
  pix: 'PIX',
  boleto: 'Boleto',
  convenio: 'Convênio',
}

export type TreatmentStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled'

export interface TreatmentTooth {
  id: string
  treatment_id: string
  tooth_number: number
  faces: string[]
}

export interface Treatment {
  id: string
  clinic_id: string
  patient_id: string
  professional_id?: string
  insurance_plan_id?: string
  procedure: string
  value: number
  date: string
  status: TreatmentStatus
  notes?: string
  insurance_procedure_id?: string | null
  completed_at?: string | null
  material_status?: MaterialStatus | null
  material_kit_id?: string | null
  created_at: string
  professional?: Professional
  insurance_plan?: InsurancePlan
  treatment_teeth?: TreatmentTooth[]
}

// ── Convênios: tabela, guias e lotes ────────────────────────

export interface TussProcedure {
  code: string
  name: string
}

export interface InsurancePlanProcedure {
  id: string
  clinic_id: string
  insurance_plan_id: string
  code: string
  name: string
  value: number
  requires_authorization: boolean
  active: boolean
  created_at: string
}

export type GuideStatus = 'aguardando' | 'liberada' | 'cancelada'

export type ItemAuthorization = 'pendente' | 'autorizado' | 'negado' | 'nao_exige'

export type GuideTooth = { tooth: number; faces: string[] }

export type BatchStatus = 'aberto' | 'enviado' | 'pago'

export type AppealStatus = 'nenhum' | 'em_recurso' | 'aceito' | 'negado'

export interface GlosaReason {
  code: string
  name: string
}

export interface InsuranceGuide {
  id: string
  clinic_id: string
  patient_id: string
  insurance_plan_id: string
  professional_id: string | null
  status: GuideStatus
  guide_number: string | null
  password: string | null
  password_valid_until: string | null
  insurance_card: string | null
  requested_at: string
  responded_at: string | null
  notes: string | null
  created_at: string
  items?: InsuranceGuideItem[]
}

export interface InsuranceGuideItem {
  id: string
  clinic_id: string
  guide_id: string
  treatment_id: string | null
  code: string
  name: string
  teeth: GuideTooth[]
  value: number | null
  requires_authorization: boolean | null
  authorization: ItemAuthorization
  denial_reason: string | null
  active: boolean
  executed_at: string | null
  batch_id: string | null
  defer_until: string | null
  typed: boolean
  paid_value: number | null
  glosa_value: number | null
  glosa_code: string | null
  glosa_note: string | null
  payment_id: string | null
  appeal_status: AppealStatus
  appeal_at: string | null
  appeal_text: string | null
  appeal_result_at: string | null
  recovered_value: number | null
  recovered_payment_id: string | null
  created_at: string
}

export interface InsuranceBatch {
  id: string
  clinic_id: string
  insurance_plan_id: string
  period_start: string
  period_end: string
  due_date: string
  status: BatchStatus
  protocol: string | null
  sent_at: string | null
  paid_at: string | null
  deposit_amount: number | null
  created_at: string
}

// ── Orçamentos: funil e assinatura ──────────────────────────

export type BudgetStatus = 'draft' | 'sent' | 'approved' | 'rejected' | 'expired' | 'completed'

export type LostReason = 'preco' | 'pensar' | 'outro_lugar' | 'tempo' | 'medo' | 'sem_resposta' | 'outro'

export type BudgetItemStatus = 'pending' | 'in_progress' | 'completed'

export interface BudgetItem {
  id: string
  budget_id: string
  procedure: string
  tooth: string | null
  quantity: number
  unit_price: number
  status: BudgetItemStatus
  approved: boolean | null
  created_at?: string
}

export interface Budget {
  id: string
  clinic_id: string
  patient_id: string
  professional_id: string | null
  status: BudgetStatus
  notes: string | null
  total: number
  approved_total: number | null
  sent_at: string | null
  viewed_at: string | null
  decided_at: string | null
  valid_until: string | null
  lost_reason: LostReason | null
  followup_at: string | null
  approval_seen_at: string | null
  imported_from?: string | null
  created_at: string
  updated_at: string
  items?: BudgetItem[]
}

export type BudgetEventType =
  | 'sent' | 'resent' | 'reminder' | 'viewed' | 'contact'
  | 'approved' | 'rejected' | 'expired' | 'reopened' | 'edited'

export type BudgetContactOutcome = 'nao_atendeu' | 'pensar' | 'aprovou' | 'perdido'

export interface BudgetEvent {
  id: string
  budget_id: string
  clinic_id: string
  type: BudgetEventType
  outcome: BudgetContactOutcome | null
  reason: string | null
  note: string | null
  created_by: string | null
  created_at: string
}

export type BudgetSignatureProvider = 'app' | 'reception'

export interface BudgetSignature {
  budget_id: string
  clinic_id: string
  provider: BudgetSignatureProvider
  provider_ref: string | null
  signer_name: string
  signer_cpf: string | null
  snapshot: Record<string, unknown>
  document_hash: string
  ip: string | null
  user_agent: string | null
  signed_at: string
  approved_by: string | null
}

export interface ConversationOffer {
  n: number
  professional_id: string
  professional_name: string
  start: string
  end: string
  tipo: string
  expires_at: string
}

export interface BookingDraft {
  tipo: string
  replace_appointment_id?: string
}

export interface Conversation {
  id: string
  clinic_id: string
  phone: string
  patient_id: string | null
  contact_name: string | null
  handler: 'agent' | 'human'
  handoff_reason: string | null
  handler_since: string
  last_message_at: string
  unread: boolean
  offers: ConversationOffer[]
  booking_draft: BookingDraft | null
  searches: string[]
  created_at: string
}

export type CommissionClosingStatus = 'fechado' | 'pago'

export interface CommissionClosing {
  id: string
  clinic_id: string
  professional_id: string
  period: string
  amount: number
  statement: unknown
  status: CommissionClosingStatus
  closed_at: string
  paid_at: string | null
  payment_method: PaymentMethod | null
  expense_id: string | null
}
