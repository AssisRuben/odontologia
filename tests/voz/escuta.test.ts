import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ATRASO_REINICIO_MS, SESSAO_CURTA_MS, criarEscuta, type EstadoEscuta } from '@/lib/voz/escuta'
import type { SpeechRecognitionLike, SpeechResultEvent } from '@/components/ia/fala'

class Falso implements SpeechRecognitionLike {
  static ultimo: Falso
  lang = ''
  continuous = false
  interimResults = true
  onresult: ((e: SpeechResultEvent) => void) | null = null
  onerror: ((e: { error?: string }) => void) | null = null
  onend: (() => void) | null = null
  starts = 0
  aborts = 0
  constructor() {
    Falso.ultimo = this
  }
  start() {
    this.starts++
  }
  stop() {}
  abort() {
    this.aborts++
  }
  final(t: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: t } }] })
  }
}

function montar(max?: number) {
  const finais: string[] = []
  const estados: Array<[EstadoEscuta, string | undefined]> = []
  const escuta = criarEscuta(Falso, { onFinal: (t) => finais.push(t), onEstado: (e, m) => estados.push([e, m]) }, { maxReinicios: max })
  return { escuta, finais, estados, rec: () => Falso.ultimo }
}

const passo = () => vi.advanceTimersByTime(ATRASO_REINICIO_MS)

describe('criarEscuta', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('configura o reconhecimento e avisa que está ouvindo', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    expect(rec().lang).toBe('pt-BR')
    expect(rec().continuous).toBe(true)
    expect(rec().interimResults).toBe(false)
    expect(rec().starts).toBe(1)
    expect(estados).toEqual([['ouvindo', undefined]])
  })

  it('onend reinicia sem repetir o estado', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    rec().onend?.()
    expect(rec().starts).toBe(1)
    passo()
    expect(rec().starts).toBe(2)
    expect(estados).toHaveLength(1)
  })

  it('resultado final chama onFinal com o texto aparado e ignora vazio', () => {
    const { escuta, finais, rec } = montar()
    escuta.iniciar()
    rec().final('  ok dental agenda  ')
    rec().final('   ')
    expect(finais).toEqual(['ok dental agenda'])
  })

  it('laço rápido: 6 sessões curtas (< SESSAO_CURTA_MS) seguidas falham', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 5; i++) {
      r.onend?.()
      passo()
    }
    expect(r.starts).toBe(6)
    expect(estados.at(-1)?.[0]).toBe('ouvindo')
    r.onend?.()
    passo()
    expect(estados.at(-1)).toEqual(['falhou', 'A escuta parou.'])
    expect(r.starts).toBe(6)
  })

  it('sessões longas em silêncio (20 de 8 s sem resultado) nunca falham', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(8000)
      r.onerror?.({ error: 'no-speech' })
      r.onend?.()
      passo()
    }
    expect(r.starts).toBe(21)
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('sessões longas sem erro também não contam (zeram o contador)', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(8000)
      r.onend?.()
      passo()
    }
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('rede instável: sessões longas que terminam em erro de rede contam e falham com a mensagem', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(8000)
      r.onerror?.({ error: 'network' })
      r.onend?.()
      passo()
    }
    expect(estados.at(-1)?.[0]).toBe('ouvindo')
    vi.advanceTimersByTime(8000)
    r.onerror?.({ error: 'network' })
    r.onend?.()
    passo()
    expect(estados.at(-1)?.[0]).toBe('falhou')
    expect(estados.at(-1)?.[1]).not.toBe('A escuta parou.')
    expect(r.starts).toBe(6)
  })

  it('um erro de rede isolado entre sessões normais não acumula', () => {
    const { escuta, estados, rec } = montar(2)
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(8000)
      r.onerror?.({ error: 'network' })
      r.onend?.()
      passo()
      vi.advanceTimersByTime(8000)
      r.onend?.()
      passo()
    }
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('no-speech em sessão curta não conta', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 10; i++) {
      r.onerror?.({ error: 'no-speech' })
      r.onend?.()
      passo()
    }
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('laço rápido com sessões logo abaixo de SESSAO_CURTA_MS falha após maxReinicios', () => {
    const { escuta, estados, rec } = montar(3)
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(SESSAO_CURTA_MS - 100)
      r.onend?.()
      passo()
    }
    expect(estados.at(-1)?.[0]).toBe('ouvindo')
    vi.advanceTimersByTime(SESSAO_CURTA_MS - 100)
    r.onend?.()
    expect(estados.at(-1)?.[0]).toBe('falhou')
  })

  it('uma sessão normal no meio de falhas rápidas zera o contador', () => {
    const { escuta, estados, rec } = montar(3)
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 3; i++) {
      r.onend?.()
      passo()
    }
    vi.advanceTimersByTime(SESSAO_CURTA_MS)
    r.onend?.()
    passo()
    for (let i = 0; i < 3; i++) {
      r.onend?.()
      passo()
    }
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('resultado final zera o contador de reinícios', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 4; i++) {
      r.onend?.()
      passo()
    }
    r.final('oi')
    for (let i = 0; i < 5; i++) {
      r.onend?.()
      passo()
    }
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('not-allowed falha com a mensagem e não reinicia', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    r.onerror?.({ error: 'not-allowed' })
    expect(estados.at(-1)).toEqual(['falhou', 'Permita o uso do microfone no navegador.'])
    r.onend?.()
    expect(r.starts).toBe(1)
  })

  it('erro transitório não falha na hora; reinicia no onend', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    rec().onerror?.({ error: 'no-speech' })
    rec().onend?.()
    passo()
    expect(rec().starts).toBe(2)
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('ao desistir após erro de rede usa a mensagem do erro', () => {
    const { escuta, estados, rec } = montar(1)
    escuta.iniciar()
    rec().onerror?.({ error: 'network' })
    rec().onend?.()
    passo()
    rec().onend?.()
    passo()
    expect(estados.at(-1)).toEqual(['falhou', 'Sem conexão com o serviço de ditado.'])
  })

  it('parar não reinicia, remove handlers e aborta', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    escuta.parar()
    expect(r.aborts).toBe(1)
    expect(r.onend).toBeNull()
    expect(estados.at(-1)).toEqual(['parada', undefined])
    expect(r.starts).toBe(1)
  })

  it('start que lança tenta maxReinicios + 1 vezes, com atraso, e falha', () => {
    const estados: EstadoEscuta[] = []
    let tentativas = 0
    class Quebrado extends Falso {
      start() {
        tentativas++
        throw new Error('InvalidStateError')
      }
    }
    criarEscuta(Quebrado, { onFinal() {}, onEstado: (e) => estados.push(e) }, { maxReinicios: 2 }).iniciar()
    expect(tentativas).toBe(1)
    vi.advanceTimersByTime(ATRASO_REINICIO_MS * 5)
    expect(tentativas).toBe(3)
    expect(estados).toEqual(['falhou'])
  })

  it('start que lança uma vez e depois funciona anuncia ouvindo uma única vez', () => {
    const estados: EstadoEscuta[] = []
    let n = 0
    class Uma extends Falso {
      start() {
        if (n++ === 0) throw new Error('InvalidStateError')
      }
    }
    criarEscuta(Uma, { onFinal() {}, onEstado: (e) => estados.push(e) }).iniciar()
    expect(estados).toEqual([])
    passo()
    expect(estados).toEqual(['ouvindo'])
    Falso.ultimo.onend?.()
    passo()
    expect(estados).toEqual(['ouvindo'])
  })

  it('parar durante um reinício pendente impede o start', () => {
    const { escuta, rec } = montar()
    escuta.iniciar()
    const r = rec()
    r.onend?.()
    escuta.parar()
    vi.advanceTimersByTime(ATRASO_REINICIO_MS * 2)
    expect(r.starts).toBe(1)
  })
})
