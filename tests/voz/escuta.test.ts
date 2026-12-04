import { describe, it, expect } from 'vitest'
import { criarEscuta, type EstadoEscuta } from '@/lib/voz/escuta'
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

describe('criarEscuta', () => {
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

  it('6 onend seguidos sem resultado falham (indicador reflete falha após reinícios)', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 5; i++) r.onend?.()
    expect(r.starts).toBe(6)
    expect(estados.at(-1)?.[0]).toBe('ouvindo')
    r.onend?.()
    expect(estados.at(-1)).toEqual(['falhou', 'A escuta parou.'])
    expect(r.starts).toBe(6)
  })

  it('resultado final zera o contador de reinícios', () => {
    const { escuta, estados, rec } = montar()
    escuta.iniciar()
    const r = rec()
    for (let i = 0; i < 4; i++) r.onend?.()
    r.final('oi')
    for (let i = 0; i < 5; i++) r.onend?.()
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
    expect(rec().starts).toBe(2)
    expect(estados.some(([e]) => e === 'falhou')).toBe(false)
  })

  it('ao desistir após erro de rede usa a mensagem do erro', () => {
    const { escuta, estados, rec } = montar(1)
    escuta.iniciar()
    rec().onerror?.({ error: 'network' })
    rec().onend?.()
    rec().onend?.()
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

  it('start que lança conta como reinício e falha ao passar do limite', () => {
    const estados: EstadoEscuta[] = []
    class Quebrado extends Falso {
      start() {
        throw new Error('InvalidStateError')
      }
    }
    criarEscuta(Quebrado, { onFinal() {}, onEstado: (e) => estados.push(e) }, { maxReinicios: 2 }).iniciar()
    expect(estados).toEqual(['falhou'])
  })
})
