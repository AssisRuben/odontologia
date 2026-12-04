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
