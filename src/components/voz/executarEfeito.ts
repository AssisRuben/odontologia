// Executa os efeitos da máquina do Ok Dental (rede, tela aberta, navegação) e devolve o resultado como evento.
// Toda espera tem prazo: nenhuma fase de espera da máquina fica presa.

import { TEXTO_OCUPADO } from '@/lib/agente/agendamento/ofertas'
import type { Comando } from '@/lib/ia/comando/esquema'
import { urlDoAbrir } from '@/lib/voz/contexto'
import type { EfeitoVoz, EstadoVoz, EventoVoz, OfertaVoz, PacienteVoz } from '@/lib/voz/maquina'
import type { AlvoVoz } from '@/store/vozStore'

export const PRAZO_REDE_MS = 20_000
export const PRAZO_TELA_MS = 60_000
export const ERRO_AGORA = 'Não foi possível agora. Tente de novo.'
const TXT_RELAXOU = 'Não achei perto dessa data ou período; estes são os mais próximos'
const TXT_NADA_SALVAR = 'Nada aberto para salvar'

export type DepsExecutor = {
  despachar(e: EventoVoz): void
  /** Fase atual da máquina: o desfecho de salvar/marcar vira aviso se ela já saiu de `executando` (pausou). */
  fase(): EstadoVoz['fase']
  alvo(): AlvoVoz | null
  navegar(url: string): void
  avisar(texto: string): void
  bip(): void
  pararEscuta(): void
  buscarPacientes(nome: string, signal: AbortSignal): Promise<PacienteVoz[]>
  /** Retorno marcado por voz: a pendência de retorno desse paciente some. */
  retornoMarcado(pacienteId: string): void
  fetch: typeof fetch
}

type Desfecho = { tipo: 'concluido'; mensagem: string } | { tipo: 'falhou'; mensagem: string; reofertar?: boolean }

class Encerrado extends Error {}

export function criarExecutor(d: DepsExecutor): { executar(e: EfeitoVoz): void; encerrar(): void; novaGeracao(): void } {
  const ativos = new Set<AbortController>()
  let encerrado = false
  /**
   * Geração: sobe ao pausar (efeito `pararEscuta`) e ao retomar (`novaGeracao`). Resultado de
   * interpretar/buscar iniciado numa geração antiga é descartado; desfecho de salvar/marcar vira aviso.
   */
  let geracao = 0

  function despachar(g: number, e: EventoVoz) {
    if (!encerrado && g === geracao) d.despachar(e)
  }

  /** Desfecho de algo iniciado em `executando`: se a pessoa pausou no meio, ainda mostra o resultado. */
  function desfecho(g: number, e: Desfecho) {
    if (encerrado) return
    if (g === geracao && d.fase() === 'executando') d.despachar(e)
    else d.avisar(e.mensagem)
  }

  async function comPrazo<T>(fn: (s: AbortSignal) => Promise<T>): Promise<T> {
    const c = new AbortController()
    ativos.add(c)
    const t = setTimeout(() => c.abort(), PRAZO_REDE_MS)
    try {
      return await fn(c.signal)
    } finally {
      clearTimeout(t)
      ativos.delete(c)
      if (encerrado) throw new Encerrado()
    }
  }

  async function postar(url: string, corpo: unknown): Promise<{ ok: boolean; status: number; j: Record<string, unknown> }> {
    return comPrazo(async (signal) => {
      const r = await d.fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal,
      })
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>
      return { ok: r.ok, status: r.status, j }
    })
  }

  const erroDe = (j: Record<string, unknown>) => (typeof j.error === 'string' && j.error ? j.error : ERRO_AGORA)

  async function tela(qual: 'organizar' | 'salvar', padrao: string) {
    const g = geracao
    const a = d.alvo()
    if (!a) return desfecho(g, { tipo: 'falhou', mensagem: TXT_NADA_SALVAR })
    let t: ReturnType<typeof setTimeout> | undefined
    try {
      const prazo = new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error('prazo')), PRAZO_TELA_MS) })
      const r = await Promise.race([qual === 'organizar' ? a.organizar() : a.salvar(), prazo])
      desfecho(g, r.ok ? { tipo: 'concluido', mensagem: r.mensagem ?? padrao } : { tipo: 'falhou', mensagem: r.mensagem ?? ERRO_AGORA })
    } catch {
      desfecho(g, { tipo: 'falhou', mensagem: ERRO_AGORA })
    } finally {
      clearTimeout(t)
    }
  }

  async function interpretar(texto: string) {
    const g = geracao
    try {
      const { ok, j } = await postar('/api/ia/comando', { texto })
      if (ok && typeof j.acao === 'string') despachar(g, { tipo: 'interpretado', comando: j as unknown as Comando })
      else despachar(g, { tipo: 'falhaIa', mensagem: ok ? ERRO_AGORA : erroDe(j) })
    } catch (e) {
      if (!(e instanceof Encerrado)) despachar(g, { tipo: 'falhaIa', mensagem: ERRO_AGORA })
    }
  }

  async function buscarPacientes(nome: string) {
    const g = geracao
    try {
      const lista = await comPrazo((s) => d.buscarPacientes(nome, s))
      despachar(g, { tipo: 'pacientes', lista })
    } catch (e) {
      if (!(e instanceof Encerrado)) despachar(g, { tipo: 'falhou', mensagem: ERRO_AGORA })
    }
  }

  async function buscarHorarios(dentistaId: string, dataAlvo: string, periodo: 'manha' | 'tarde' | null) {
    const g = geracao
    try {
      const { ok, j } = await postar('/api/voz/retorno/horarios', { professionalId: dentistaId, dataAlvo, periodo })
      if (!ok || !Array.isArray(j.ofertas)) return despachar(g, { tipo: 'falhou', mensagem: erroDe(j) })
      const ofertas: OfertaVoz[] = (j.ofertas as OfertaVoz[]).map(({ n, start, end, professional_id, texto }) => ({ n, start, end, professional_id, texto }))
      if (j.relaxou === true && ofertas.length > 0 && g === geracao) d.avisar(TXT_RELAXOU)
      despachar(g, { tipo: 'horarios', ofertas })
    } catch (e) {
      if (!(e instanceof Encerrado)) despachar(g, { tipo: 'falhou', mensagem: ERRO_AGORA })
    }
  }

  async function marcarRetorno(pacienteId: string, oferta: OfertaVoz, motivo: string | null) {
    const g = geracao
    try {
      const { ok, status, j } = await postar('/api/voz/retorno', {
        patientId: pacienteId, professionalId: oferta.professional_id, start: oferta.start, end: oferta.end, motivo,
      })
      if (ok) {
        if (!encerrado) d.retornoMarcado(pacienteId)
        desfecho(g, { tipo: 'concluido', mensagem: `Retorno marcado: ${oferta.texto}` })
      }
      else if (status === 409) desfecho(g, { tipo: 'falhou', mensagem: typeof j.error === 'string' ? j.error : TEXTO_OCUPADO, reofertar: true })
      else desfecho(g, { tipo: 'falhou', mensagem: erroDe(j) })
    } catch (e) {
      if (!(e instanceof Encerrado)) desfecho(g, { tipo: 'falhou', mensagem: ERRO_AGORA })
    }
  }

  function executar(e: EfeitoVoz): void {
    if (encerrado) return
    switch (e.tipo) {
      case 'bip': return d.bip()
      case 'aviso': return d.avisar(e.texto)
      case 'interpretar': void interpretar(e.texto); return
      case 'buscarPacientes': void buscarPacientes(e.nome); return
      case 'ditar': d.alvo()?.ditar(e.texto); return
      case 'abrir': return d.navegar(urlDoAbrir(e))
      case 'organizarTela': void tela('organizar', "Confira o que a IA preencheu e diga 'Ok Dental, salvar'"); return
      case 'salvarTela': void tela('salvar', 'Salvo'); return
      case 'cancelarTela': d.alvo()?.cancelar(); return
      case 'trocarModelo': {
        const a = d.alvo()
        const ok = a?.trocarModelo?.(e.nome) ?? false
        return d.avisar(ok ? `Modelo: ${e.nome}` : `Modelo "${e.nome}" não encontrado`)
      }
      case 'buscarHorarios': void buscarHorarios(e.dentistaId, e.dataAlvo, e.periodo); return
      case 'marcarRetorno': void marcarRetorno(e.pacienteId, e.oferta, e.motivo); return
      case 'pararEscuta':
        geracao++
        return d.pararEscuta()
    }
  }

  return {
    executar,
    novaGeracao() {
      geracao++
    },
    encerrar() {
      encerrado = true
      ativos.forEach((c) => c.abort())
      ativos.clear()
    },
  }
}
