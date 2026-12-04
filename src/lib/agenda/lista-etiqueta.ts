import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { todayYmd, zonedDateTime } from '@/lib/messaging/time'

/** "qui, 3 dez" no fuso da clínica (o "EEEEEE" do ptBR vem sem acento no sábado). */
export function diaDaLista(iso: string, tz: string): string {
  return format(new TZDate(new Date(iso).getTime(), tz), 'EEEEEE, d MMM', { locale: ptBR }).replace(/^sab/, 'sáb')
}

/** Instante da meia-noite de hoje no fuso da clínica (não do navegador), em ISO. */
export function inicioDeHojeIso(agora: Date, tz: string): string {
  return zonedDateTime(todayYmd(agora, tz), '00:00', tz).toISOString()
}

/** Acrescenta a página nova sem repetir ids (a ordem pode mudar entre uma página e outra). */
export function juntarPaginas<T extends { id: string }>(atual: T[], nova: T[]): T[] {
  const vistos = new Set(atual.map((x) => x.id))
  return [...atual, ...nova.filter((x) => !vistos.has(x.id))]
}

/**
 * Foco preso no painel: índice do elemento focável que deve receber o foco com Tab (ou Shift+Tab),
 * dado o total de focáveis e o índice do que tem o foco agora (-1: o próprio painel ou fora dele).
 * -1 = manter o foco no painel (não há nada focável); null = deixar o navegador seguir a ordem normal.
 */
export function destinoDoTab(total: number, atual: number, voltando: boolean): number | null {
  if (total <= 0) return -1
  if (atual < 0) return voltando ? total - 1 : 0
  if (voltando && atual === 0) return total - 1
  if (!voltando && atual === total - 1) return 0
  return null
}

/** Esc fecha a lista, salvo se outro componente aberto por cima já tratou a tecla. */
export function fechaComEsc(e: { key: string; defaultPrevented: boolean }): boolean {
  return e.key === 'Escape' && !e.defaultPrevented
}
