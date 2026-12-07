export const TEXTO_ESPERA = 'Muitas tentativas. Tente de novo em 15 minutos.'
export const TEXTO_BLOQUEADO = 'Acesso travado por segurança. Fale com a clínica para liberar.'
export const TEXTO_INDISPONIVEL = 'Portal indisponível. Fale com a clínica.'
export const TEXTO_DATA_ERRADA = 'Data de nascimento não confere.'
export const TEXTO_DATA_FORMATO = 'Digite a data como dd/mm/aaaa.'

const FORMATOS = [/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, /^(\d{1,2})-(\d{1,2})-(\d{4})$/, /^(\d{2})(\d{2})(\d{4})$/]

export function parseDataNascimento(texto: string, agora: Date = new Date()): string | null {
  const t = texto.trim()
  const m = FORMATOS.map((re) => re.exec(t)).find((x) => x)
  if (!m) return null
  const dia = Number(m[1])
  const mes = Number(m[2])
  const ano = Number(m[3])
  if (ano < 1900) return null
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  const hoje = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate())
  if (d.getTime() > hoje) return null
  const p = (n: number, w: number) => String(n).padStart(w, '0')
  return `${p(ano, 4)}-${p(mes, 2)}-${p(dia, 2)}`
}

export type EstadoLink = { revoked_at: string | null; blocked_at: string | null; locked_until: string | null }

export function situacaoDoLink(l: EstadoLink, agora: Date): 'ok' | 'revogado' | 'bloqueado' | 'espera' {
  if (l.revoked_at) return 'revogado'
  if (l.blocked_at) return 'bloqueado'
  if (l.locked_until && new Date(l.locked_until).getTime() > agora.getTime()) return 'espera'
  return 'ok'
}
