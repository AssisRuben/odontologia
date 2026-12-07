import { describe, it, expect, vi } from 'vitest'
import { fakeAdmin } from '../fakeSupabase'
import {
  HORAS_LIVRES, podeAlterar, horariosRemarcar, horariosMarcar, diasDisponiveis, executarAcao, consultarHorarios, lerAcao, semExpediente,
  ERRO_BLOQUEADA, ERRO_MUDOU, ERRO_PRAZO, ERRO_OCUPADO, ERRO_LIMITE, ERRO_TIPO, AVISO_SEM_EXPEDIENTE, ERRO_NAO_MARCOU,
  type PortalAgendaDeps,
} from '@/lib/portal/agenda'
import { createPortalAgendaDeps, type ConsultaPortal, type EventoPortal } from '@/lib/portal/repo'
import type { SessaoPortal } from '@/lib/portal/contexto'
import type { ProfissionalAgenda } from '@/lib/agente/agendamento/horarios'
import type { TipoConsulta } from '@/lib/agente/agendamento/config'
import { createAgendaDeps } from '@/lib/agente/agendamento/repo'
import { formatHora, todayYmd } from '@/lib/messaging/time'
import { PORTAL_CONFIG_PADRAO } from '@/lib/portal/config'

const TZ = 'America/Sao_Paulo'
// 2026-12-07 é segunda-feira; 12:00Z = 09:00 em SP.
const AGORA = new Date('2026-12-07T12:00:00Z')
const P1 = '11111111-1111-4111-8111-111111111111'
const P2 = '22222222-2222-4222-8222-222222222222'
const C1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const SEMANA = { '1': [['08:00', '12:00']], '2': [['08:00', '12:00']], '3': [['08:00', '12:00']], '4': [['08:00', '12:00']], '5': [['08:00', '12:00']] } as ProfissionalAgenda['workingHours']
const CLINICA = { '1': ['08:00', '18:00'], '2': ['08:00', '18:00'], '3': ['08:00', '18:00'], '4': ['08:00', '18:00'], '5': ['08:00', '18:00'] } as Record<string, [string, string]>
const regras = { antecedencia_h: 24, dias_a_frente: 7, intervalo_min: 30 as const }

const anne = { id: P1, nome: 'Dra. Anne', workingHours: SEMANA }
const bruno = { id: P2, nome: 'Dr. Bruno', workingHours: SEMANA }
const avaliacao: TipoConsulta = { id: 'avaliacao', nome: 'Avaliação', duracao_min: 30, profissionais: null, ativo: true }

/** Quinta 10/12 10:00–11:00 em SP, 60 min, com a Dra. Anne. */
function consulta(over: Partial<ConsultaPortal> = {}): ConsultaPortal {
  return {
    id: C1, start_time: '2026-12-10T13:00:00.000Z', end_time: '2026-12-10T14:00:00.000Z', status: 'scheduled',
    procedure: 'Manutenção', professional_id: P1, professional_name: 'Anne', source: null, ...over,
  }
}

function sessao(over: Partial<SessaoPortal> = {}, portal: Partial<SessaoPortal['clinica']['portal_config']> = {}): SessaoPortal {
  return {
    linkId: 'link-1', clinicId: 'cli-1', patientId: 'pac-1', primeiroNome: 'Maria', somenteLeitura: false,
    clinica: {
      name: 'Clínica', status: 'ativa', trial_ends_at: null, modulo_liberado: true, timezone: TZ, whatsapp: null,
      portal_config: { ...PORTAL_CONFIG_PADRAO, enabled: true, booking_enabled: true, tipos_liberados: ['avaliacao'], horas_minimas_alterar: 24, ...portal },
    },
    ...over,
  }
}

function deps(over: Partial<PortalAgendaDeps> = {}) {
  const eventos: EventoPortal[] = []
  const d = {
    consulta: vi.fn(async (_c: string, _p: string, id: string) => (id === C1 ? consulta() : null)),
    contarFuturasPortal: vi.fn(async () => 0),
    configAgenda: vi.fn(async () => ({ hours: CLINICA, tipos: [avaliacao], regras })),
    carregar: vi.fn(async () => ({
      profissionais: [{ ...anne, whatsappBooking: true }, { ...bruno, whatsappBooking: false }],
      ocupados: [{ professional_id: P1, start: '2026-12-10T13:00:00.000Z', end: '2026-12-10T14:00:00.000Z' }],
    })),
    gravar: vi.fn(async () => ({ ok: true as const, id: 'novo-1' })),
    desmarcar: vi.fn(async () => true),
    confirmar: vi.fn(async () => true),
    registrarEvento: vi.fn(async (e: EventoPortal) => { eventos.push(e) }),
    ...over,
  }
  return { d: d as PortalAgendaDeps & typeof d, eventos }
}

const horas = (cs: { start: string }[]) => cs.map((c) => formatHora(new Date(c.start), TZ))

describe('podeAlterar', () => {
  const em = (h: number, status = 'scheduled') => consulta({ status, start_time: new Date(AGORA.getTime() + h * 3_600_000).toISOString() })
  it('respeita a antecedência mínima', () => {
    expect(podeAlterar(em(23), AGORA, 24)).toBe(false)
    expect(podeAlterar(em(25), AGORA, 24)).toBe(true)
    expect(podeAlterar(em(25, 'confirmed'), AGORA, 24)).toBe(true)
  })
  it('só scheduled/confirmed', () => {
    expect(podeAlterar(em(48, 'waiting'), AGORA, 24)).toBe(false)
    expect(podeAlterar(em(48, 'cancelled'), AGORA, 24)).toBe(false)
  })
})

describe('horariosRemarcar', () => {
  const base = {
    consulta: consulta(), profissional: anne as ProfissionalAgenda | undefined, ocupados: [] as { professional_id: string; start: string; end: string }[],
    clinicHours: CLINICA, regras, agora: AGORA, tz: TZ, dia: '2026-12-11',
  }
  it('usa a duração da consulta e só o dentista dela', () => {
    const r = horariosRemarcar(base)
    if (r === 'sem_expediente') throw new Error('esperava horários')
    expect(r.length).toBeGreaterThan(0)
    for (const c of r) {
      expect(new Date(c.end).getTime() - new Date(c.start).getTime()).toBe(60 * 60_000)
      expect(c.professional_id).toBe(P1)
      expect(todayYmd(new Date(c.start), TZ)).toBe('2026-12-11')
    }
    expect(horas(r)).toEqual(['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00'])
  })
  it('a própria consulta não ocupa o horário', () => {
    const r = horariosRemarcar({ ...base, dia: '2026-12-10', ocupados: [{ professional_id: P1, start: '2026-12-10T13:00:00.000Z', end: '2026-12-10T14:00:00.000Z' }] })
    expect(horas(r as { start: string }[])).toContain('10:00')
    const outra = horariosRemarcar({ ...base, dia: '2026-12-10', ocupados: [{ professional_id: P1, start: '2026-12-10T11:00:00.000Z', end: '2026-12-10T12:00:00.000Z' }] })
    expect(horas(outra as { start: string }[])).not.toContain('08:00')
  })
  it('clinicHours null usa HORAS_LIVRES', () => {
    expect(Object.keys(HORAS_LIVRES)).toHaveLength(7)
    const r = horariosRemarcar({ ...base, clinicHours: null })
    expect(horas(r as { start: string }[])).toContain('08:00')
    const vazio = horariosRemarcar({ ...base, clinicHours: {} })
    expect(horas(vazio as { start: string }[])).toContain('08:00')
  })
  it('semExpediente: dentista ausente ou sem working_hours', () => {
    expect(semExpediente(undefined)).toBe(true)
    expect(semExpediente({ ...anne, workingHours: {} })).toBe(true)
    expect(semExpediente(anne)).toBe(false)
  })
  it('dentista sem working_hours ou ausente → sem_expediente', () => {
    expect(horariosRemarcar({ ...base, profissional: { ...anne, workingHours: {} } })).toBe('sem_expediente')
    expect(horariosRemarcar({ ...base, profissional: undefined })).toBe('sem_expediente')
  })
})

describe('horariosMarcar', () => {
  const base = {
    tipo: avaliacao, profissionais: [{ ...anne, whatsappBooking: true }, { ...bruno, whatsappBooking: false }],
    profissionalId: null as string | null, ocupados: [], clinicHours: CLINICA as Record<string, [string, string]> | null, regras, agora: AGORA, tz: TZ, dia: '2026-12-11',
  }
  it('sem clinicHours → sem_horario_clinica', () => {
    expect(horariosMarcar({ ...base, clinicHours: null })).toBe('sem_horario_clinica')
    expect(horariosMarcar({ ...base, clinicHours: {} })).toBe('sem_horario_clinica')
  })
  it('dentista sem whatsappBooking nunca aparece', () => {
    const r = horariosMarcar(base)
    if (r === 'sem_horario_clinica') throw new Error('esperava horários')
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((c) => c.professional_id === P1)).toBe(true)
    expect(horariosMarcar({ ...base, profissionalId: P2 })).toEqual([])
  })
  it('filtra pelos profissionais do tipo e pelo dia', () => {
    const r = horariosMarcar({ ...base, tipo: { ...avaliacao, profissionais: [P2] } })
    expect(r).toEqual([])
    const ok = horariosMarcar({ ...base, profissionalId: P1 }) as { start: string }[]
    expect(ok.every((c) => todayYmd(new Date(c.start), TZ) === '2026-12-11')).toBe(true)
  })
})

describe('diasDisponiveis', () => {
  it('de hoje até dias_a_frente', () => {
    const d = diasDisponiveis(regras, AGORA, TZ)
    expect(d[0]).toBe('2026-12-07')
    expect(d).toHaveLength(8)
    expect(d[7]).toBe('2026-12-14')
  })
})

describe('lerAcao', () => {
  it('valida ids e horário', () => {
    expect(lerAcao('confirmar', { consultaId: C1 })).toEqual({ tipo: 'confirmar', consultaId: C1 })
    expect(lerAcao('confirmar', { consultaId: 'x' })).toBeNull()
    expect(lerAcao('remarcar', { consultaId: C1, inicio: 'ontem' })).toBeNull()
    expect(lerAcao('marcar', { tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }))
      .toEqual({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' })
    expect(lerAcao('marcar', { tipoId: 'avaliacao', profissionalId: 'qualquer', inicio: '2026-12-11T11:00:00.000Z' })).toBeNull()
    expect(lerAcao('outra', { consultaId: C1 })).toBeNull()
  })
})

describe('executarAcao', () => {
  it('sessão somenteLeitura → 403 sem gravar', async () => {
    const { d } = deps()
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao({ somenteLeitura: true }), AGORA, d)
    expect(r).toEqual({ status: 403, body: { error: ERRO_BLOQUEADA } })
    const c = await executarAcao({ tipo: 'confirmar', consultaId: C1 }, sessao({ somenteLeitura: true }), AGORA, d)
    expect(c.status).toBe(403)
    expect(d.gravar).not.toHaveBeenCalled()
    expect(d.confirmar).not.toHaveBeenCalled()
  })

  it('consulta de outro paciente → 409 ERRO_MUDOU (busca filtrada pela sessão)', async () => {
    const { d } = deps({ consulta: vi.fn(async () => null) })
    const r = await executarAcao({ tipo: 'desmarcar', consultaId: C1 }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
    expect(d.consulta).toHaveBeenCalledWith('cli-1', 'pac-1', C1)
    expect(d.desmarcar).not.toHaveBeenCalled()
  })

  it('consulta já cancelada → 409 ERRO_MUDOU', async () => {
    const { d } = deps({ consulta: vi.fn(async () => consulta({ status: 'cancelled' })) })
    for (const acao of [{ tipo: 'confirmar' as const, consultaId: C1 }, { tipo: 'desmarcar' as const, consultaId: C1 }]) {
      expect(await executarAcao(acao, sessao(), AGORA, d)).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
    }
  })

  it('desmarcar com 2 h de antecedência → 409 com o prazo', async () => {
    const perto = consulta({ start_time: '2026-12-07T14:00:00.000Z', end_time: '2026-12-07T15:00:00.000Z' })
    const { d } = deps({ consulta: vi.fn(async () => perto) })
    const r = await executarAcao({ tipo: 'desmarcar', consultaId: C1 }, sessao({}, { horas_minimas_alterar: 24 }), AGORA, d)
    expect(r).toEqual({ status: 409, body: { error: ERRO_PRAZO.replace('{h}', '24') } })
    expect(r.body.error).toBe('Faltam menos de 24 horas. Fale com a clínica.')
    expect(d.desmarcar).not.toHaveBeenCalled()
  })

  it('desmarcar ok → evento desmarcou; desmarcar false → 409', async () => {
    const { d, eventos } = deps()
    const r = await executarAcao({ tipo: 'desmarcar', consultaId: C1 }, sessao(), AGORA, d)
    expect(r.status).toBe(200)
    expect(d.desmarcar).toHaveBeenCalledWith('cli-1', 'pac-1', C1)
    expect(eventos).toEqual([{ clinic_id: 'cli-1', patient_id: 'pac-1', link_id: 'link-1', kind: 'desmarcou', appointment_id: C1 }])
    const falha = deps({ desmarcar: vi.fn(async () => false) })
    expect(await executarAcao({ tipo: 'desmarcar', consultaId: C1 }, sessao(), AGORA, falha.d)).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
  })

  it('marcar tipo fora de tipos_liberados → 422', async () => {
    const { d } = deps()
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'retorno', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 422, body: { error: ERRO_TIPO } })
    const desligado = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao({}, { booking_enabled: false }), AGORA, d)
    expect(desligado.status).toBe(422)
    expect(d.gravar).not.toHaveBeenCalled()
  })

  it('marcar com uma futura do portal → 409 ERRO_LIMITE', async () => {
    const { d } = deps({ contarFuturasPortal: vi.fn(async () => 1) })
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 409, body: { error: ERRO_LIMITE } })
    expect(d.contarFuturasPortal).toHaveBeenCalledWith('cli-1', 'pac-1', AGORA)
    expect(d.gravar).not.toHaveBeenCalled()
  })

  it('marcar com início fora dos candidatos → 409 ERRO_OCUPADO', async () => {
    const { d } = deps()
    const fora = [
      { profissionalId: P1, inicio: '2026-12-11T11:10:00.000Z' }, // fora da grade
      { profissionalId: P1, inicio: '2026-12-07T13:00:00.000Z' }, // dentro da antecedência
      { profissionalId: P2, inicio: '2026-12-11T11:00:00.000Z' }, // dentista sem agendamento pelo portal
      { profissionalId: P1, inicio: '2026-12-10T13:00:00.000Z' }, // ocupado
    ]
    for (const f of fora) {
      expect(await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', ...f }, sessao(), AGORA, d)).toEqual({ status: 409, body: { error: ERRO_OCUPADO } })
    }
    expect(d.gravar).not.toHaveBeenCalled()
  })

  it('gravar devolvendo HORARIO_OCUPADO → 409 ERRO_OCUPADO', async () => {
    const { d, eventos } = deps({ gravar: vi.fn(async () => ({ ok: false as const, erro: 'HORARIO_OCUPADO' as const })) })
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 409, body: { error: ERRO_OCUPADO } })
    expect(eventos).toEqual([])
  })

  it('gravar devolvendo LIMITE_PORTAL (corrida com outra marcação) → 409 ERRO_LIMITE; CONSULTA_INVALIDA → mensagem genérica', async () => {
    const acao = { tipo: 'marcar' as const, tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }
    const limite = deps({ gravar: vi.fn(async () => ({ ok: false as const, erro: 'LIMITE_PORTAL' as const })) })
    expect(await executarAcao(acao, sessao(), AGORA, limite.d)).toEqual({ status: 409, body: { error: ERRO_LIMITE } })
    expect(limite.eventos).toEqual([])
    const invalida = deps({ gravar: vi.fn(async () => ({ ok: false as const, erro: 'CONSULTA_INVALIDA' as const })) })
    expect(await executarAcao(acao, sessao(), AGORA, invalida.d)).toEqual({ status: 409, body: { error: ERRO_NAO_MARCOU } })
  })

  it('marcar ok → gravar com source portal e evento marcou', async () => {
    const { d, eventos } = deps()
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00Z' }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 200, body: { ok: true, id: 'novo-1' } })
    expect(d.gravar).toHaveBeenCalledWith({
      clinicId: 'cli-1', patientId: 'pac-1', professionalId: P1,
      start: '2026-12-11T11:00:00.000Z', end: '2026-12-11T11:30:00.000Z',
      procedure: 'Avaliação', replaceId: null, source: 'portal',
    })
    expect(eventos).toEqual([{ clinic_id: 'cli-1', patient_id: 'pac-1', link_id: 'link-1', kind: 'marcou', appointment_id: 'novo-1' }])
  })

  it('marcar sem horário da clínica → 422', async () => {
    const { d } = deps({ configAgenda: vi.fn(async () => ({ hours: {}, tipos: [avaliacao], regras })) })
    const r = await executarAcao({ tipo: 'marcar', tipoId: 'avaliacao', profissionalId: P1, inicio: '2026-12-11T11:00:00.000Z' }, sessao(), AGORA, d)
    expect(r.status).toBe(422)
    expect(d.gravar).not.toHaveBeenCalled()
  })

  it('remarcar ok → gravar com replaceId, mesmo dentista e procedimento; evento remarcou', async () => {
    const { d, eventos } = deps({
      carregar: vi.fn(async () => ({ profissionais: [{ ...anne, whatsappBooking: false }], ocupados: [] })),
      configAgenda: vi.fn(async () => ({ hours: {}, tipos: [avaliacao], regras })),
    })
    const r = await executarAcao({ tipo: 'remarcar', consultaId: C1, inicio: '2026-12-11T11:00:00.000Z' }, sessao(), AGORA, d)
    expect(r).toEqual({ status: 200, body: { ok: true, id: 'novo-1' } })
    expect(d.gravar).toHaveBeenCalledWith({
      clinicId: 'cli-1', patientId: 'pac-1', professionalId: P1,
      start: '2026-12-11T11:00:00.000Z', end: '2026-12-11T12:00:00.000Z',
      procedure: 'Manutenção', replaceId: C1,
    })
    expect(eventos).toEqual([{ clinic_id: 'cli-1', patient_id: 'pac-1', link_id: 'link-1', kind: 'remarcou', appointment_id: 'novo-1' }])
  })

  it('remarcar: gravar CONSULTA_INVALIDA → 409 ERRO_MUDOU; HORARIO_OCUPADO → 409 ERRO_OCUPADO; sem evento', async () => {
    const acao = { tipo: 'remarcar' as const, consultaId: C1, inicio: '2026-12-11T11:00:00.000Z' }
    const invalida = deps({ gravar: vi.fn(async () => ({ ok: false as const, erro: 'CONSULTA_INVALIDA' as const })) })
    expect(await executarAcao(acao, sessao(), AGORA, invalida.d)).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
    const ocupado = deps({ gravar: vi.fn(async () => ({ ok: false as const, erro: 'HORARIO_OCUPADO' as const })) })
    expect(await executarAcao(acao, sessao(), AGORA, ocupado.d)).toEqual({ status: 409, body: { error: ERRO_OCUPADO } })
    expect([...invalida.eventos, ...ocupado.eventos]).toEqual([])
  })

  it('remarcar em cima da hora → 409 prazo, sem gravar', async () => {
    const { d } = deps()
    const r = await executarAcao({ tipo: 'remarcar', consultaId: C1, inicio: '2026-12-11T11:00:00.000Z' }, sessao({}, { horas_minimas_alterar: 168 }), AGORA, d)
    expect(r).toEqual({ status: 409, body: { error: 'Faltam menos de 168 horas. Fale com a clínica.' } })
    expect(d.gravar).not.toHaveBeenCalled()
  })

  it('confirmar: só scheduled; 0 linhas → 409; ok → evento confirmou', async () => {
    const { d, eventos } = deps()
    expect(await executarAcao({ tipo: 'confirmar', consultaId: C1 }, sessao(), AGORA, d)).toEqual({ status: 200, body: { ok: true } })
    expect(d.confirmar).toHaveBeenCalledWith('cli-1', 'pac-1', C1)
    expect(eventos.map((e) => e.kind)).toEqual(['confirmou'])

    const zero = deps({ confirmar: vi.fn(async () => false) })
    expect(await executarAcao({ tipo: 'confirmar', consultaId: C1 }, sessao(), AGORA, zero.d)).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
    expect(zero.eventos).toEqual([])

    const ja = deps({ consulta: vi.fn(async () => consulta({ status: 'confirmed' })) })
    expect((await executarAcao({ tipo: 'confirmar', consultaId: C1 }, sessao(), AGORA, ja.d)).status).toBe(409)
    expect(ja.d.confirmar).not.toHaveBeenCalled()
  })

  it('falha ao registrar o evento não desfaz o sucesso', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { d } = deps({ registrarEvento: vi.fn(async () => { throw new Error('rede') }) })
    const r = await executarAcao({ tipo: 'confirmar', consultaId: C1 }, sessao(), AGORA, d)
    expect(r.status).toBe(200)
    expect(erro).toHaveBeenCalledWith(expect.any(String), 'rede')
    erro.mockRestore()
  })
})

describe('consultarHorarios', () => {
  it('remarcar devolve dias e horários; sem expediente → aviso', async () => {
    const { d } = deps()
    const r = await consultarHorarios({ modo: 'remarcar', consultaId: C1, dia: '2026-12-11' }, sessao(), AGORA, d)
    expect(r.status).toBe(200)
    const body = r.body as { dias: string[]; horarios: { profissionalId: string; profissional: string; inicio: string; fim: string }[] }
    expect(body.dias[0]).toBe('2026-12-07')
    expect(body.horarios[0]).toEqual({ profissionalId: P1, profissional: 'Dra. Anne', inicio: '2026-12-11T11:00:00.000Z', fim: '2026-12-11T12:00:00.000Z' })

    const sem = deps({ carregar: vi.fn(async () => ({ profissionais: [{ ...anne, workingHours: {}, whatsappBooking: true }], ocupados: [] })) })
    const s = await consultarHorarios({ modo: 'remarcar', consultaId: C1, dia: '2026-12-11' }, sessao(), AGORA, sem.d)
    expect(s.body).toEqual({ dias: [], dia: null, horarios: [], aviso: AVISO_SEM_EXPEDIENTE, semExpediente: true })
    expect(AVISO_SEM_EXPEDIENTE).toBe('Para remarcar, fale com a clínica.')
  })
  it('marcar respeita tipo liberado e dentista', async () => {
    const { d } = deps()
    const r = await consultarHorarios({ modo: 'marcar', tipoId: 'avaliacao', profissionalId: null, dia: '2026-12-11' }, sessao(), AGORA, d)
    const body = r.body as { horarios: { profissionalId: string }[] }
    expect(body.horarios.length).toBeGreaterThan(0)
    expect(body.horarios.every((h) => h.profissionalId === P1)).toBe(true)
    expect((await consultarHorarios({ modo: 'marcar', tipoId: 'retorno', profissionalId: null, dia: '2026-12-11' }, sessao(), AGORA, d)).status).toBe(422)
    expect((await consultarHorarios({ modo: 'marcar', tipoId: 'avaliacao', profissionalId: null, dia: '2026-12-11' }, sessao({ somenteLeitura: true }), AGORA, d)).status).toBe(403)
  })
  it('sem dia pedido escolhe o primeiro dia com horário livre', async () => {
    const { d } = deps()
    const r = await consultarHorarios({ modo: 'marcar', tipoId: 'avaliacao', profissionalId: null, dia: null }, sessao(), AGORA, d)
    const body = r.body as { dia: string; horarios: { inicio: string }[] }
    // Hoje (segunda) fica dentro das 24 h de antecedência: o primeiro dia livre é terça, a partir das 09:00.
    expect(body.dia).toBe('2026-12-08')
    expect(horas(body.horarios.map((h) => ({ start: h.inicio })))[0]).toBe('09:00')
    const fora = await consultarHorarios({ modo: 'marcar', tipoId: 'avaliacao', profissionalId: null, dia: '2027-05-01' }, sessao(), AGORA, d)
    expect((fora.body as { dia: string }).dia).toBe('2026-12-08')
  })
  it('consulta de outro paciente → 409', async () => {
    const { d } = deps({ consulta: vi.fn(async () => null) })
    expect(await consultarHorarios({ modo: 'remarcar', consultaId: C1, dia: '2026-12-11' }, sessao(), AGORA, d)).toEqual({ status: 409, body: { error: ERRO_MUDOU } })
  })
})

describe('repo', () => {
  it('gravar mapeia LIMITE_PORTAL (P0001)', async () => {
    const g = createAgendaDeps({ rpc: async () => ({ data: null, error: { code: 'P0001', message: 'LIMITE_PORTAL' } }) } as never)
    const args = { clinicId: 'k1', patientId: 'pa', professionalId: 'p1', start: 's', end: 'e', procedure: 'X', replaceId: null, source: 'portal' as const }
    expect(await g.gravar(args)).toEqual({ ok: false, erro: 'LIMITE_PORTAL' })
  })

  it('gravar envia p_source (padrão whatsapp)', async () => {
    const rpc = vi.fn(async () => ({ data: 'ap9', error: null }))
    const g = createAgendaDeps({ rpc } as never)
    const args = { clinicId: 'k1', patientId: 'pa', professionalId: 'p1', start: 's', end: 'e', procedure: 'X', replaceId: null }
    await g.gravar(args)
    await g.gravar({ ...args, source: 'portal' })
    expect(rpc).toHaveBeenNthCalledWith(1, 'book_whatsapp_appointment', expect.objectContaining({ p_source: 'whatsapp' }))
    expect(rpc).toHaveBeenNthCalledWith(2, 'book_whatsapp_appointment', expect.objectContaining({ p_source: 'portal' }))
  })

  it('confirmar: update condicional filtrado por clínica e paciente', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [], error: null }))
    expect(await createPortalAgendaDeps(admin).confirmar('k1', 'pa', C1)).toBe(false)
    const c = queries[0].calls
    expect(queries[0].table).toBe('appointments')
    expect(c).toContainEqual(['update', { status: 'confirmed' }])
    expect(c).toContainEqual(['eq', 'id', C1])
    expect(c).toContainEqual(['eq', 'clinic_id', 'k1'])
    expect(c).toContainEqual(['eq', 'patient_id', 'pa'])
    expect(c).toContainEqual(['eq', 'status', 'scheduled'])
  })

  it('consulta e contarFuturasPortal filtram clínica e paciente', async () => {
    const { admin, queries } = fakeAdmin((q) => (q.calls.some((x) => x[0] === 'maybeSingle') ? { data: null, error: null } : { count: 1, error: null }))
    const r = createPortalAgendaDeps(admin)
    expect(await r.consulta('k1', 'pa', C1)).toBeNull()
    expect(await r.contarFuturasPortal('k1', 'pa', AGORA)).toBe(1)
    for (const q of queries) {
      expect(q.calls).toContainEqual(['eq', 'clinic_id', 'k1'])
      expect(q.calls).toContainEqual(['eq', 'patient_id', 'pa'])
    }
    expect(queries[1].calls).toContainEqual(['eq', 'source', 'portal'])
    expect(queries[1].calls).toContainEqual(['gt', 'start_time', AGORA.toISOString()])
    expect(queries[1].calls).toContainEqual(['in', 'status', ['scheduled', 'confirmed']])
  })
})

describe('partesDataHora', () => {
  it('dia abreviado, data curta e hora no fuso da clínica', async () => {
    const { partesDataHora } = await import('@/components/portal/formato')
    expect(partesDataHora('2026-12-08T13:00:00Z', TZ)).toEqual({ semana: 'Ter', data: '8/12', hora: '10:00' })
    expect(partesDataHora('2026-12-12T03:05:00Z', TZ)).toEqual({ semana: 'Sáb', data: '12/12', hora: '00:05' })
  })
})
