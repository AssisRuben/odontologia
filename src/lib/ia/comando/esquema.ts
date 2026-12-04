import { z } from 'zod'
import { addDays, addMonths, addWeeks, addYears, format } from 'date-fns'

/** Modo estrito da OpenAI: todos os campos obrigatórios; opcionais viram anuláveis. */
export const ComandoIaSchema = z.object({
  acao: z.enum([
    'abrir_paciente', 'preencher_anamnese', 'registrar_evolucao', 'agendar_retorno',
    'salvar', 'cancelar', 'parar', 'trocar_modelo', 'desconhecido',
  ]),
  paciente: z.string().nullable(),
  modelo: z.string().nullable(),
  dentista: z.string().nullable(),
  prazo: z.object({
    quantidade: z.number(),
    unidade: z.enum(['dias', 'semanas', 'meses', 'anos']),
  }).nullable(),
  data: z.string().nullable(),
  periodo: z.enum(['manha', 'tarde']).nullable(),
})

export type ComandoIa = z.infer<typeof ComandoIaSchema>

export const COMANDO_SYSTEM = `Você interpreta comandos falados por um dentista dentro de um sistema de consultório odontológico. O texto vem de uma transcrição de voz, em português do Brasil.

Devolva a ação pedida (acao), uma destas:
- abrir_paciente: abrir a ficha de um paciente.
- preencher_anamnese: preencher a anamnese do paciente.
- registrar_evolucao: registrar a evolução (o que foi feito na consulta).
- agendar_retorno: agendar um retorno ou nova consulta.
- salvar: confirmar e salvar o que está em andamento.
- cancelar: cancelar o que está em andamento.
- parar: parar de ouvir.
- trocar_modelo: trocar o modelo de anamnese.
- desconhecido: o texto não corresponde a nenhuma ação acima.

Regras:
- Escreva em português do Brasil.
- Não invente nome de paciente: preencha paciente somente com o nome dito; se nenhum nome foi dito, use null.
- modelo: nome do modelo de anamnese, só quando o dentista citar; senão null.
- dentista: nome do dentista, só quando citado; senão null.
- prazo: use para "daqui a N ..." ou "em N ..." (ex.: "daqui a 6 meses" = quantidade 6, unidade meses). Senão null.
- data: preencha somente quando o dentista disser uma data, uma semana ou um mês específicos, no formato YYYY-MM-DD; use a data de hoje informada para resolver "dia 15", "semana que vem", "mês que vem" etc. Caso contrário, null.
- periodo: "manha" ou "tarde" quando citado; senão null.
- Todo campo não citado deve ser null.`

export type Comando = {
  acao: ComandoIa['acao']
  paciente: string | null
  modelo: string | null
  dentista: string | null
  dataAlvo: string | null
  periodo: 'manha' | 'tarde' | null
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/

/** Maior prazo aceito ("daqui a N ..."), em qualquer unidade; fora de [0, 120] o prazo é ignorado. */
export const PRAZO_MAX = 120

/** Data civil (meio-dia local, sem efeito de fuso); null se não for uma data real em YYYY-MM-DD. */
function parseYmd(s: string): Date | null {
  const m = YMD.exec(s)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(y, mo - 1, d, 12)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null
  return dt
}

function limpo(s: string | null): string | null {
  const t = (s ?? '').trim().slice(0, 120).trim()
  return t === '' ? null : t
}

export function resolverComando(ia: ComandoIa, hojeYmd: string): Comando {
  const hoje = parseYmd(hojeYmd)
  let dataAlvo: string | null = null
  const dt = ia.data ? parseYmd(ia.data) : null
  if (dt && ia.data && hoje && ia.data >= hojeYmd) {
    dataAlvo = ia.data
  } else if (ia.prazo && hoje && Number.isFinite(ia.prazo.quantidade) && ia.prazo.quantidade >= 0 && ia.prazo.quantidade <= PRAZO_MAX) {
    const q = Math.trunc(ia.prazo.quantidade)
    const soma = { dias: addDays, semanas: addWeeks, meses: addMonths, anos: addYears }[ia.prazo.unidade]
    const alvo = soma(hoje, q)
    // Data inválida nunca derruba o comando: fica sem data-alvo.
    dataAlvo = Number.isNaN(alvo.getTime()) ? null : format(alvo, 'yyyy-MM-dd')
  }
  return {
    acao: ia.acao,
    paciente: limpo(ia.paciente),
    modelo: limpo(ia.modelo),
    dentista: limpo(ia.dentista),
    dataAlvo,
    periodo: ia.periodo,
  }
}

export function parseComandoBody(body: unknown): { ok: true; texto: string } | { ok: false; status: 422; error: string } {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>).texto : undefined
  const texto = typeof raw === 'string' ? raw.trim() : ''
  if (texto.length < 1 || texto.length > 500) {
    return { ok: false, status: 422, error: 'Comando inválido: envie um texto de 1 a 500 caracteres.' }
  }
  return { ok: true, texto }
}
