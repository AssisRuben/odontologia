import { statusExibido } from '@/lib/payments/statusExibido'
import type { PaymentStatus } from '@/types'
import type { PortalConfig } from './config'
import type { ConsultaPortal, ParcelaPortal, TratamentoPortal } from './repo'

export type InicioView = {
  proxima: ConsultaPortal | null
  parcelaDestaque: ParcelaPortal | null
  tratamento: { feitos: number; total: number }
  emAberto: number
  podeMarcar: boolean
  orcamentoToken: string | null
}

export type ParcelaLista = {
  id: string
  valor: number
  vencimento: string | null
  rotulo: string
  situacao: 'pendente' | 'atrasada' | 'paga'
  pagavel: boolean
}

/** Data (aaaa-mm-dd) de `agora` no fuso da clínica. */
export function hojeNoFuso(agora: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
}

export function situacaoDe(p: ParcelaPortal, hoje: string): ParcelaLista['situacao'] | null {
  const s: PaymentStatus = statusExibido({ status: p.status as PaymentStatus, due_date: p.due_date }, hoje)
  if (s === 'paid') return 'paga'
  if (s === 'overdue') return 'atrasada'
  if (s === 'pending') return 'pendente'
  return null // canceladas e estornadas não aparecem ao paciente
}

const porVencimento = (a: ParcelaPortal, b: ParcelaPortal) =>
  (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31')

/**
 * Regra única do "Marcar consulta" (Início e Consultas): marcação ligada, sessão que
 * pode alterar (não somente leitura) e ao menos um tipo liberado que ainda está ativo
 * no agente.
 */
export function podeMarcarPortal(config: PortalConfig, somenteLeitura: boolean, idsTiposAtivos: Set<string>): boolean {
  return !somenteLeitura && config.booking_enabled && config.tipos_liberados.some((t) => idsTiposAtivos.has(t))
}

export function montarInicio(args: {
  consultas: ConsultaPortal[]
  parcelas: ParcelaPortal[]
  tratamentos: TratamentoPortal[]
  orcamento: { token: string } | null
  agora: Date
  config: PortalConfig
  tz: string
  somenteLeitura: boolean
  idsTiposAtivos: Set<string>
}): InicioView {
  const { agora, config } = args
  const hoje = hojeNoFuso(agora, args.tz)

  const proxima =
    args.consultas
      .filter((c) => (c.status === 'scheduled' || c.status === 'confirmed') && new Date(c.start_time) > agora)
      .sort((a, b) => a.start_time.localeCompare(b.start_time))[0] ?? null

  const abertas = args.parcelas.filter((p) => {
    const s = situacaoDe(p, hoje)
    return s === 'pendente' || s === 'atrasada'
  })
  const ordenadas = [...abertas].sort(porVencimento)
  const parcelaDestaque = ordenadas.find((p) => situacaoDe(p, hoje) === 'atrasada') ?? ordenadas[0] ?? null

  const validos = args.tratamentos.filter((t) => t.status !== 'cancelled')
  return {
    proxima,
    parcelaDestaque,
    tratamento: { feitos: validos.filter((t) => t.status === 'completed').length, total: validos.length },
    emAberto: abertas.length,
    podeMarcar: podeMarcarPortal(config, args.somenteLeitura, args.idsTiposAtivos),
    orcamentoToken: args.orcamento?.token ?? null,
  }
}

export function separarTratamento(t: TratamentoPortal[]): { falta: TratamentoPortal[]; feito: TratamentoPortal[] } {
  const validos = t.filter((x) => x.status !== 'cancelled')
  return {
    falta: validos.filter((x) => x.status !== 'completed'),
    feito: validos
      .filter((x) => x.status === 'completed')
      .sort((a, b) => (b.executado_em ?? '').localeCompare(a.executado_em ?? '')),
  }
}

export function listarParcelas(p: ParcelaPortal[], hoje: string): ParcelaLista[] {
  const linhas = p.flatMap((x) => {
    const situacao = situacaoDe(x, hoje)
    if (!situacao) return []
    const rotulo =
      x.installment_number && x.installment_count
        ? `Parcela ${x.installment_number}/${x.installment_count}`
        : x.description?.trim() || 'Pagamento'
    return [{
      x,
      linha: {
        id: x.id,
        valor: x.amount,
        vencimento: x.due_date,
        rotulo,
        situacao,
        pagavel: situacao !== 'paga' && !!x.invoice_url,
      } satisfies ParcelaLista,
    }]
  })
  const abertas = linhas.filter((l) => l.linha.situacao !== 'paga').sort((a, b) => porVencimento(a.x, b.x))
  const pagas = linhas.filter((l) => l.linha.situacao === 'paga').sort((a, b) => porVencimento(b.x, a.x))
  return [...abertas, ...pagas].map((l) => l.linha)
}
