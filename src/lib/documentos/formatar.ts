import { TZDate } from '@date-fns/tz'

const TZ = 'America/Sao_Paulo'

export function formatarCro(cro: string | null | undefined): string | null {
  const t = (cro ?? '').trim()
  if (!t) return null
  return /^cro/i.test(t) ? t : `CRO ${t}`
}

const UNIDADES = [
  '', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
  'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
]
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos',
  'seiscentos', 'setecentos', 'oitocentos', 'novecentos',
]

/** Número de 1 a 999 por extenso, em formas masculinas ("um", "dois"). */
export function porExtenso(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 999) return String(n)
  if (n === 100) return 'cem'
  const partes: string[] = []
  const c = Math.floor(n / 100)
  const resto = n % 100
  if (c) partes.push(CENTENAS[c])
  if (resto) {
    if (resto < 20) partes.push(UNIDADES[resto])
    else {
      const d = DEZENAS[Math.floor(resto / 10)]
      const u = resto % 10
      partes.push(u ? `${d} e ${UNIDADES[u]}` : d)
    }
  }
  return partes.join(' e ')
}

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

function partesIso(iso: string): [number, number, number] {
  const [a, m, d] = iso.split('-').map(Number)
  return [a, m, d]
}

export function dataPorExtenso(iso: string): string {
  const [a, m, d] = partesIso(iso)
  return `${d} de ${MESES[m - 1]} de ${a}`
}

export function dataCurta(iso: string): string {
  const [a, m, d] = partesIso(iso)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`
}

/** Cidade do último trecho no formato "Cidade - UF" ou "Cidade/UF" (sem números). */
export function cidadeDoEndereco(endereco: string | null): string | null {
  if (!endereco) return null
  const trechos = endereco.split(',').map((t) => t.trim())
  for (let i = trechos.length - 1; i >= 0; i--) {
    const m = trechos[i].match(/^(.+?)\s*(?:-|\/)\s*[A-Z]{2}$/)
    if (!m) continue
    const pedacos = m[1].split(' - ')
    const cidade = pedacos[pedacos.length - 1].trim()
    if (cidade && !/\d/.test(cidade)) return cidade
  }
  return null
}

/** Idade em anos completos na data do documento (ambas ISO yyyy-mm-dd), ou null. */
export function idadeEm(nascimento: string | null | undefined, dataIso: string): number | null {
  if (!nascimento || !/^\d{4}-\d{2}-\d{2}/.test(nascimento)) return null
  const [na, nm, nd] = partesIso(nascimento.slice(0, 10))
  const [a, m, d] = partesIso(dataIso)
  const idade = a - na - (m < nm || (m === nm && d < nd) ? 1 : 0)
  return idade >= 0 ? idade : null
}

export function localEData(cidade: string | null, iso: string): string {
  const data = dataPorExtenso(iso)
  const c = (cidade ?? '').trim()
  return c ? `${c}, ${data}` : data
}

function hhmm(iso: string): string {
  const z = new TZDate(new Date(iso).getTime(), TZ)
  return `${String(z.getHours()).padStart(2, '0')}:${String(z.getMinutes()).padStart(2, '0')}`
}

function diaSp(iso: string): string {
  const z = new TZDate(new Date(iso).getTime(), TZ)
  return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`
}

/** Primeira consulta do dia (America/Sao_Paulo) que não foi cancelada nem falta. */
export function consultaDoDia<C extends { start_time: string; status: string }>(
  consultas: C[],
  dataIso: string,
): C | null {
  const validas = consultas
    .filter((c) => c.status !== 'cancelled' && c.status !== 'no_show' && diaSp(c.start_time) === dataIso)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
  return validas[0] ?? null
}

/** Horário (America/Sao_Paulo) da primeira consulta do dia que não foi cancelada nem falta. */
export function horarioDaConsulta(
  consultas: { start_time: string; end_time: string; status: string }[],
  dataIso: string,
): { inicio: string; fim: string } | null {
  const c = consultaDoDia(consultas, dataIso)
  return c ? { inicio: hhmm(c.start_time), fim: hhmm(c.end_time) } : null
}
