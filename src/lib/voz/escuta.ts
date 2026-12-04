import { mensagemErroDitado, type SpeechRecognitionLike } from '@/components/ia/fala'

export type EstadoEscuta = 'ouvindo' | 'parada' | 'falhou'

/** Espera antes de cada reinício automático, para não esgotar as tentativas em milissegundos. */
export const ATRASO_REINICIO_MS = 500

const ERROS_FATAIS = new Set(['not-allowed', 'audio-capture', 'service-not-allowed', 'language-not-supported'])

/**
 * Escuta contínua do "Ok Dental": reinicia sozinha quando o navegador encerra o reconhecimento
 * e desiste após `maxReinicios` reinícios seguidos sem nenhum resultado final.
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
      if (!anunciou) {
        anunciou = true
        h.onEstado('ouvindo')
      }
      return true
    } catch {
      return false
    }
  }

  /** Um encerramento sem resultado: conta e reinicia, ou falha ao passar do limite. */
  function reiniciarOuFalhar() {
    if (!ativa) return
    reinicios++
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
        if (e.error && ERROS_FATAIS.has(e.error)) falhar(e.error)
      }
      r.onend = () => reiniciarOuFalhar()
      rec = r
      ativa = true
      reinicios = 0
      ultimoErro = undefined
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
