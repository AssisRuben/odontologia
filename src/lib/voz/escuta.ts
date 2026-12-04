import { mensagemErroDitado, type SpeechRecognitionLike } from '@/components/ia/fala'

export type EstadoEscuta = 'ouvindo' | 'parada' | 'falhou'

/** Espera antes de cada reinício automático, para não esgotar as tentativas em milissegundos. */
export const ATRASO_REINICIO_MS = 500

/**
 * Sessão mais curta que isso conta como falha rápida (laço de reinício). Sessões normais sem erro — e
 * as que o Chrome encerra por silêncio ('no-speech') — não contam; as sem erro zeram o contador.
 * Sessão que termina em outro erro (ex.: 'network') conta, seja qual for a duração.
 */
export const SESSAO_CURTA_MS = 2000

const ERROS_FATAIS = new Set(['not-allowed', 'audio-capture', 'service-not-allowed', 'language-not-supported'])

/**
 * Escuta contínua do "Ok Dental": reinicia sozinha quando o navegador encerra o reconhecimento
 * e desiste após `maxReinicios` falhas seguidas (sessão < `SESSAO_CURTA_MS`, sessão encerrada por
 * erro ou start() que lança). Silêncio ('no-speech') nunca conta.
 */
export function criarEscuta(
  Ctor: new () => SpeechRecognitionLike,
  h: { onFinal(texto: string): void; onEstado(e: EstadoEscuta, erro?: string): void },
  opts: { maxReinicios?: number } = {},
): { iniciar(): void; parar(): void } {
  const maxReinicios = opts.maxReinicios ?? 5
  let rec: SpeechRecognitionLike | null = null
  let ativa = false
  let reinicios = 0
  let ultimoErro: string | undefined
  /** Erro recebido na sessão atual (zerado a cada start bem-sucedido). */
  let erroSessao: string | undefined
  /** Momento do último start bem-sucedido; null se a última tentativa lançou. */
  let inicioSessao: number | null = null
  let anunciou = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function cancelarTimer() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function falhar(erro?: string) {
    ativa = false
    cancelarTimer()
    desmontar()
    h.onEstado('falhou', mensagemErroDitado(erro) ?? 'A escuta parou.')
  }

  function desmontar() {
    if (!rec) return
    const r = rec
    rec = null
    r.onresult = null
    r.onerror = null
    r.onend = null
    try {
      r.abort()
    } catch {
      // já parado
    }
  }

  /** Tenta (re)iniciar; devolve false se start() lançou. */
  function comecar(): boolean {
    if (!rec) return false
    try {
      rec.start()
      inicioSessao = Date.now()
      erroSessao = undefined
      if (!anunciou) {
        anunciou = true
        h.onEstado('ouvindo')
      }
      return true
    } catch {
      inicioSessao = null
      return false
    }
  }

  /**
   * Um encerramento (ou start que lançou): falha rápida ou sessão com erro conta; sessão de duração
   * normal sem erro zera o contador; 'no-speech' nunca conta. Reinicia, ou falha ao passar do limite.
   */
  function reiniciarOuFalhar() {
    if (!ativa) return
    const rapida = inicioSessao === null || Date.now() - inicioSessao < SESSAO_CURTA_MS
    if (erroSessao === 'no-speech') {
      // silêncio: não conta
    } else if (rapida || erroSessao) {
      // falha rápida, ou sessão que terminou em erro (ex.: 'network' com rede instável) seja qual for a duração
      reinicios++
    } else {
      reinicios = 0
    }
    if (reinicios > maxReinicios) {
      falhar(ultimoErro)
      return
    }
    cancelarTimer()
    timer = setTimeout(() => {
      timer = null
      if (!ativa) return
      if (!comecar()) reiniciarOuFalhar()
    }, ATRASO_REINICIO_MS)
  }

  return {
    iniciar() {
      if (ativa) return
      desmontar()
      const r = new Ctor()
      r.lang = 'pt-BR'
      r.continuous = true
      r.interimResults = false
      r.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]
          if (!res.isFinal) continue
          const texto = res[0].transcript.trim()
          if (!texto) continue
          reinicios = 0
          ultimoErro = undefined
          h.onFinal(texto)
        }
      }
      r.onerror = (e) => {
        if (!ativa) return
        ultimoErro = e.error
        erroSessao = e.error
        if (e.error && ERROS_FATAIS.has(e.error)) falhar(e.error)
      }
      r.onend = () => reiniciarOuFalhar()
      rec = r
      ativa = true
      reinicios = 0
      ultimoErro = undefined
      erroSessao = undefined
      inicioSessao = null
      anunciou = false
      if (!comecar()) reiniciarOuFalhar()
    },
    parar() {
      ativa = false
      cancelarTimer()
      desmontar()
      h.onEstado('parada')
    },
  }
}
