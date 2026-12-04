// Texto falado: ativação "Ok Dental" e comandos curtos reconhecidos localmente.

import { semAcento } from '@/lib/busca/texto'

/** Minúsculas, sem acento, sem pontuação, espaços únicos. */
export function normalizarFala(s: string): string {
  return semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim()
}

const ATIVACAO = /(?<![a-z0-9])(?:ok dental|okay dental|oque dental|o que dental|ok dentau)(?![a-z0-9])/

const BORDAS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

function aparar(s: string): string {
  return s.replace(BORDAS, '')
}

/** Divide o texto na primeira ativação; `antes`/`depois` vêm do texto original, aparados. */
export function separarAtivacao(texto: string): { antes: string; ativou: boolean; depois: string } {
  // Normaliza guardando, para cada caractere normalizado, o índice no original.
  let norm = ''
  const mapa: number[] = []
  let i = 0
  for (const ch of texto) {
    const base = semAcento(ch)
    for (const c of base) {
      const novo = /[a-z0-9]/.test(c) ? c : ' '
      if (novo === ' ' && (norm === '' || norm.endsWith(' '))) continue
      norm += novo
      mapa.push(i)
    }
    i += ch.length
  }

  const m = ATIVACAO.exec(norm)
  if (!m) return { antes: aparar(texto), ativou: false, depois: '' }
  const ini = mapa[m.index]
  const fim = mapa[m.index + m[0].length - 1] + 1
  return { antes: aparar(texto.slice(0, ini)), ativou: true, depois: aparar(texto.slice(fim)) }
}

export type ComandoLocal =
  | { tipo: 'confirmar' }
  | { tipo: 'negar' }
  | { tipo: 'numero'; n: number }
  | { tipo: 'salvar' }
  | { tipo: 'cancelar' }
  | { tipo: 'parar' }
  | { tipo: 'trocarModelo'; nome: string }

const NUMEROS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
}

const SIMPLES: Record<string, ComandoLocal> = {
  confirma: { tipo: 'confirmar' }, confirmo: { tipo: 'confirmar' }, confirmar: { tipo: 'confirmar' },
  sim: { tipo: 'confirmar' }, pode: { tipo: 'confirmar' },
  cancela: { tipo: 'negar' }, nao: { tipo: 'negar' },
  salvar: { tipo: 'salvar' }, salva: { tipo: 'salvar' }, salve: { tipo: 'salvar' }, gravar: { tipo: 'salvar' },
  cancelar: { tipo: 'cancelar' }, descartar: { tipo: 'cancelar' },
  parar: { tipo: 'parar' }, 'parar de ouvir': { tipo: 'parar' }, pare: { tipo: 'parar' },
  'para de ouvir': { tipo: 'parar' }, dormir: { tipo: 'parar' },
}

/** Confirmações frouxas: valem só logo depois do "Ok Dental" (a fala do paciente "Sim." não confirma nada). */
const SO_COM_ATIVACAO = new Set(['sim', 'pode'])

/**
 * A frase inteira precisa ser só o comando; qualquer outra coisa devolve null.
 * `comAtivacao: false` (resposta a painel sem "Ok Dental"): "sim"/"pode" não contam como confirmar.
 */
export function comandoLocal(texto: string, opts: { comAtivacao?: boolean } = {}): ComandoLocal | null {
  const t = normalizarFala(texto)
  if (!t) return null
  if (opts.comAtivacao === false && SO_COM_ATIVACAO.has(t)) return null
  if (Object.hasOwn(SIMPLES, t)) return SIMPLES[t]

  const num = /^(?:(?:numero|opcao|o) )?(\S+)$/.exec(t)
  if (num && Object.hasOwn(NUMEROS, num[1])) return { tipo: 'numero', n: NUMEROS[num[1]] }

  const modelo = /^(?:usar (?:o )?|trocar (?:para o |o )?)modelo (.+)$/.exec(t)
  if (modelo) return { tipo: 'trocarModelo', nome: modelo[1] }

  return null
}
