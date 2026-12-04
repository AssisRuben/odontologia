import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ERRO_AGORA, PRAZO_REDE_MS, PRAZO_TELA_MS, criarExecutor, type DepsExecutor } from '@/components/voz/executarEfeito'
import type { EstadoVoz, EventoVoz, OfertaVoz } from '@/lib/voz/maquina'
import type { AlvoVoz } from '@/store/vozStore'

const oferta: OfertaVoz = { n: 1, start: '2027-06-01T12:00:00Z', end: '2027-06-01T12:30:00Z', professional_id: 'd1', texto: 'ter 01/06, 9h' }

function resposta(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
}

/** fetch que só termina quando o sinal aborta. */
const fetchPendurado = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_, rej) => {
  init?.signal?.addEventListener('abort', () => rej(new DOMException('abortado', 'AbortError')))
}))

function montar(o: Partial<DepsExecutor> = {}, fase: EstadoVoz['fase'] = 'executando') {
  const eventos: EventoVoz[] = []
  const avisos: string[] = []
  const urls: string[] = []
  const deps: DepsExecutor = {
    despachar: (e) => { eventos.push(e) },
    fase: () => fase,
    alvo: () => null,
    navegar: (u) => { urls.push(u) },
    avisar: (t) => { avisos.push(t) },
    bip: () => {},
    pararEscuta: () => {},
    buscarPacientes: async () => [],
    retornoMarcado: () => {},
    fetch: fetchPendurado as unknown as typeof fetch,
    ...o,
  }
  return { ex: criarExecutor(deps), eventos, avisos, urls }
}

function alvo(o: Partial<AlvoVoz> = {}): AlvoVoz {
  return {
    tipo: 'evolucao', pacienteId: 'p1', sujo: () => true, precisaOrganizar: () => false,
    ditar: () => {}, organizar: async () => ({ ok: true }), salvar: async () => ({ ok: true }), cancelar: () => {}, ...o,
  }
}

describe('executor do Ok Dental', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('interpretar: resposta → interpretado', async () => {
    const comando = { acao: 'abrir_paciente', paciente: 'Maria', modelo: null, dentista: null, dataAlvo: null, periodo: null }
    const f = vi.fn(async () => resposta(200, comando))
    const { ex, eventos } = montar({ fetch: f as unknown as typeof fetch })
    ex.executar({ tipo: 'interpretar', texto: 'abrir paciente Maria' })
    await vi.runAllTimersAsync()
    expect(f).toHaveBeenCalledWith('/api/ia/comando', expect.objectContaining({ method: 'POST', body: JSON.stringify({ texto: 'abrir paciente Maria' }) }))
    expect(eventos).toEqual([{ tipo: 'interpretado', comando }])
  })

  it('interpretar: erro da rota → falhaIa com a mensagem dela', async () => {
    const { ex, eventos } = montar({ fetch: (async () => resposta(422, { error: 'IA não conectada' })) as unknown as typeof fetch })
    ex.executar({ tipo: 'interpretar', texto: 'x' })
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([{ tipo: 'falhaIa', mensagem: 'IA não conectada' }])
  })

  it('interpretar: sem resposta em 20 s → falhaIa', async () => {
    const { ex, eventos } = montar()
    ex.executar({ tipo: 'interpretar', texto: 'x' })
    await vi.advanceTimersByTimeAsync(PRAZO_REDE_MS - 1)
    expect(eventos).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(eventos).toEqual([{ tipo: 'falhaIa', mensagem: ERRO_AGORA }])
  })

  it('buscarPacientes: lista e falha (falhou fecha a busca)', async () => {
    const lista = [{ id: 'p1', nome: 'Maria', idade: 30 }]
    const a = montar({ buscarPacientes: async () => lista })
    a.ex.executar({ tipo: 'buscarPacientes', nome: 'Maria' })
    await vi.runAllTimersAsync()
    expect(a.eventos).toEqual([{ tipo: 'pacientes', lista }])

    const b = montar({ buscarPacientes: async () => { throw new Error('rede') } })
    b.ex.executar({ tipo: 'buscarPacientes', nome: 'Maria' })
    await vi.runAllTimersAsync()
    expect(b.eventos).toEqual([{ tipo: 'falhou', mensagem: ERRO_AGORA }])
  })

  it('buscarHorarios: ofertas sem o nome do dentista; relaxou avisa', async () => {
    const f = vi.fn(async () => resposta(200, { ofertas: [{ ...oferta, professional_name: 'Ana' }], relaxou: true }))
    const { ex, eventos, avisos } = montar({ fetch: f as unknown as typeof fetch })
    ex.executar({ tipo: 'buscarHorarios', dentistaId: 'd1', dataAlvo: '2027-06-03', periodo: 'manha' })
    await vi.runAllTimersAsync()
    expect(f).toHaveBeenCalledWith('/api/voz/retorno/horarios', expect.objectContaining({
      body: JSON.stringify({ professionalId: 'd1', dataAlvo: '2027-06-03', periodo: 'manha' }),
    }))
    expect(eventos).toEqual([{ tipo: 'horarios', ofertas: [oferta] }])
    expect(avisos).toHaveLength(1)
  })

  it('marcarRetorno: 200 → concluido; 409 → falhou com reofertar', async () => {
    const marcados: string[] = []
    const ok = montar({ fetch: (async () => resposta(200, { id: 'a1' })) as unknown as typeof fetch, retornoMarcado: (id) => { marcados.push(id) } })
    ok.ex.executar({ tipo: 'marcarRetorno', pacienteId: 'p1', oferta, motivo: 'limpeza' })
    await vi.runAllTimersAsync()
    expect(ok.eventos).toEqual([{ tipo: 'concluido', mensagem: 'Retorno marcado: ter 01/06, 9h' }])
    expect(marcados).toEqual(['p1'])

    const f = vi.fn(async () => resposta(409, { error: 'Esse horário acabou de ser ocupado.', codigo: 'HORARIO_OCUPADO' }))
    const ocupado = montar({ fetch: f as unknown as typeof fetch, retornoMarcado: (id) => { marcados.push(id) } })
    ocupado.ex.executar({ tipo: 'marcarRetorno', pacienteId: 'p1', oferta, motivo: null })
    await vi.runAllTimersAsync()
    expect(f).toHaveBeenCalledWith('/api/voz/retorno', expect.objectContaining({
      body: JSON.stringify({ patientId: 'p1', professionalId: 'd1', start: oferta.start, end: oferta.end, motivo: null }),
    }))
    expect(ocupado.eventos).toEqual([{ tipo: 'falhou', mensagem: 'Esse horário acabou de ser ocupado.', reofertar: true }])
    expect(marcados).toEqual(['p1'])
  })

  it('salvarTela: resultado do alvo vira concluido/falhou', async () => {
    const a = montar({ alvo: () => alvo({ salvar: async () => ({ ok: true, mensagem: 'Evolução salva' }) }) })
    a.ex.executar({ tipo: 'salvarTela' })
    await vi.runAllTimersAsync()
    expect(a.eventos).toEqual([{ tipo: 'concluido', mensagem: 'Evolução salva' }])

    const b = montar({ alvo: () => alvo({ organizar: async () => ({ ok: false, mensagem: 'IA fora' }) }) })
    b.ex.executar({ tipo: 'organizarTela' })
    await vi.runAllTimersAsync()
    expect(b.eventos).toEqual([{ tipo: 'falhou', mensagem: 'IA fora' }])
  })

  it('salvarTela sem tela aberta → falhou', async () => {
    const { ex, eventos } = montar()
    ex.executar({ tipo: 'salvarTela' })
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([{ tipo: 'falhou', mensagem: 'Nada aberto para salvar' }])
  })

  it('salvarTela que não termina em 60 s → falhou', async () => {
    const { ex, eventos } = montar({ alvo: () => alvo({ salvar: () => new Promise(() => {}) }) })
    ex.executar({ tipo: 'salvarTela' })
    await vi.advanceTimersByTimeAsync(PRAZO_TELA_MS)
    expect(eventos).toEqual([{ tipo: 'falhou', mensagem: ERRO_AGORA }])
  })

  it('pausado durante executando: desfecho vira aviso, não evento', async () => {
    const { ex, eventos, avisos } = montar({ alvo: () => alvo({ salvar: async () => ({ ok: true, mensagem: 'Salvo' }) }) }, 'pausado')
    ex.executar({ tipo: 'salvarTela' })
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([])
    expect(avisos).toEqual(['Salvo'])
  })

  it('pausa/retomada: interpretar/buscar de antes são descartados; salvar/marcar viram aviso', async () => {
    let soltar: (r: Response) => void = () => {}
    const f = vi.fn(() => new Promise<Response>((res) => { soltar = res }))
    let liberarBusca: (l: never[]) => void = () => {}
    const { ex, eventos, avisos } = montar({
      fetch: f as unknown as typeof fetch,
      buscarPacientes: () => new Promise((res) => { liberarBusca = res }),
    })
    ex.executar({ tipo: 'interpretar', texto: 'abrir Maria' })
    const soltarInterpretar = soltar
    ex.executar({ tipo: 'buscarPacientes', nome: 'Maria' })
    ex.executar({ tipo: 'buscarHorarios', dentistaId: 'd1', dataAlvo: '2027-06-01', periodo: null })
    const soltarHorarios = soltar
    ex.executar({ tipo: 'marcarRetorno', pacienteId: 'p1', oferta, motivo: null })
    const soltarMarcar = soltar
    ex.executar({ tipo: 'pararEscuta' }) // pausou
    ex.novaGeracao() // retomou
    soltarInterpretar(resposta(200, { acao: 'abrir_paciente', paciente: 'Maria', modelo: null, dentista: null, dataAlvo: null, periodo: null }))
    liberarBusca([])
    soltarHorarios(resposta(200, { ofertas: [oferta], relaxou: true }))
    soltarMarcar(resposta(200, {}))
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([])
    expect(avisos).toEqual([`Retorno marcado: ${oferta.texto}`])
  })

  it('novaGeracao sozinha (retomar) também descarta o interpretar pendente', async () => {
    const comando = { acao: 'abrir_paciente', paciente: 'Maria', modelo: null, dentista: null, dataAlvo: null, periodo: null }
    let soltar: (r: Response) => void = () => {}
    const f = vi.fn(() => new Promise<Response>((res) => { soltar = res }))
    const { ex, eventos } = montar({ fetch: f as unknown as typeof fetch })
    ex.executar({ tipo: 'interpretar', texto: 'x' })
    const soltarVelho = soltar
    ex.novaGeracao()
    ex.executar({ tipo: 'interpretar', texto: 'y' })
    const soltarNovo = soltar
    soltarVelho(resposta(200, { ...comando, paciente: 'Velho' }))
    soltarNovo(resposta(200, comando))
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([{ tipo: 'interpretado', comando }])
  })

  it('encerrar aborta o que está pendente sem despachar', async () => {
    const { ex, eventos } = montar()
    ex.executar({ tipo: 'interpretar', texto: 'x' })
    ex.encerrar()
    await vi.runAllTimersAsync()
    expect(eventos).toEqual([])
  })

  it('efeitos de tela, navegação e escuta', () => {
    const ditar = vi.fn()
    const cancelar = vi.fn()
    const trocarModelo = vi.fn(() => false)
    const pararEscuta = vi.fn()
    const { ex, urls, avisos } = montar({ alvo: () => alvo({ ditar, cancelar, trocarModelo }), pararEscuta })
    ex.executar({ tipo: 'ditar', texto: 'dor no 36' })
    ex.executar({ tipo: 'cancelarTela' })
    ex.executar({ tipo: 'trocarModelo', nome: 'Infantil' })
    ex.executar({ tipo: 'abrir', paciente: { id: 'p1', nome: 'Maria', idade: null }, destino: 'ficha', modelo: null, dentistaId: null })
    ex.executar({ tipo: 'pararEscuta' })
    expect(ditar).toHaveBeenCalledWith('dor no 36')
    expect(cancelar).toHaveBeenCalled()
    expect(trocarModelo).toHaveBeenCalledWith('Infantil')
    expect(avisos).toEqual(['Modelo "Infantil" não encontrado'])
    expect(urls).toEqual(['/pacientes/p1'])
    expect(pararEscuta).toHaveBeenCalled()
  })
})
