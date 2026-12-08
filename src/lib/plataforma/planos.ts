import { MODULOS_ESSENCIAIS, MODULOS_OPCIONAIS_DE_PLANO, type Modulo, type ModuloDePlano } from '@/lib/acesso/modulos'

export type PlanoInput = {
  nome: string
  descricao: string
  precoCentavos: number
  maxProfissionais: number | null
  diasTeste: number
  /** Só os opcionais (e os de plano, como o portal): os essenciais valem sempre e são descartados. */
  modulos: ModuloDePlano[]
  publico: boolean
  ativo: boolean
  ordem: number
}

/** Plano em branco do formulário do Admin: o portal do paciente já vem marcado. */
export function planoVazio(): Pick<PlanoInput, 'modulos'> {
  return { modulos: ['portal_paciente'] }
}

type Resultado = { ok: true; input: Partial<PlanoInput> } | { ok: false; error: string }

const inteiro = (v: unknown, min: number, max = Infinity): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/**
 * Valida o corpo de criar/editar plano. Completo: nome e preço são obrigatórios e o resto
 * tem padrão. Parcial: só valida e devolve os campos presentes.
 */
export function validarPlano(raw: unknown, { parcial = false }: { parcial?: boolean } = {}): Resultado {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Dados inválidos.' }
  const r = raw as Record<string, unknown>
  const tem = (k: string) => r[k] !== undefined
  const out: Partial<PlanoInput> = {}

  if (!parcial || tem('nome')) {
    const nome = typeof r.nome === 'string' ? r.nome.trim() : ''
    if (nome.length < 1 || nome.length > 60) return { ok: false, error: 'O nome deve ter de 1 a 60 caracteres.' }
    out.nome = nome
  }
  if (!parcial || tem('precoCentavos')) {
    if (!inteiro(r.precoCentavos, 0)) return { ok: false, error: 'Preço inválido.' }
    out.precoCentavos = r.precoCentavos
  }
  if (tem('descricao')) {
    if (typeof r.descricao !== 'string' || r.descricao.length > 500) return { ok: false, error: 'Descrição inválida.' }
    out.descricao = r.descricao.trim()
  } else if (!parcial) out.descricao = ''
  if (tem('maxProfissionais')) {
    if (r.maxProfissionais !== null && !inteiro(r.maxProfissionais, 1, 999)) {
      return { ok: false, error: 'Máximo de dentistas deve ser vazio (sem limite) ou de 1 a 999.' }
    }
    out.maxProfissionais = r.maxProfissionais as number | null
  } else if (!parcial) out.maxProfissionais = null
  if (tem('diasTeste')) {
    if (!inteiro(r.diasTeste, 0, 90)) return { ok: false, error: 'Dias de teste deve ser de 0 a 90.' }
    out.diasTeste = r.diasTeste
  } else if (!parcial) out.diasTeste = 14
  if (tem('modulos')) {
    if (!Array.isArray(r.modulos)) return { ok: false, error: 'Módulos inválidos.' }
    const lista: ModuloDePlano[] = []
    for (const m of r.modulos) {
      if (MODULOS_ESSENCIAIS.includes(m as Modulo)) continue
      if (!MODULOS_OPCIONAIS_DE_PLANO.includes(m as ModuloDePlano)) return { ok: false, error: 'Módulo inválido.' }
      if (!lista.includes(m as ModuloDePlano)) lista.push(m as ModuloDePlano)
    }
    out.modulos = lista
  } else if (!parcial) out.modulos = []
  for (const k of ['publico', 'ativo'] as const) {
    if (tem(k)) {
      if (typeof r[k] !== 'boolean') return { ok: false, error: 'Dados inválidos.' }
      out[k] = r[k] as boolean
    } else if (!parcial) out[k] = k === 'ativo'
  }
  if (tem('ordem')) {
    if (!inteiro(r.ordem, -1_000_000, 1_000_000)) return { ok: false, error: 'Ordem inválida.' }
    out.ordem = r.ordem
  } else if (!parcial) out.ordem = 0

  return { ok: true, input: out }
}
