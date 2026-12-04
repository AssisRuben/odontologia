import { describe, it, expect } from 'vitest'
import { agendaDoProfissional, horariosRetorno, HORARIO_PADRAO } from '@/lib/voz/retorno'
import { zonedParts } from '@/lib/messaging/time'

const TZ = 'America/Sao_Paulo'
const prof = { id: 'p1', nome: 'Dra. Ana', workingHours: {} }
const base = {
  profissional: prof, ocupados: [], clinicHours: {}, intervaloMin: 30,
  dataAlvo: '2027-06-03', periodo: null as 'manha' | 'tarde' | null,
  now: new Date('2027-05-01T12:00:00Z'), timezone: TZ,
}
const ymd = (iso: string) => {
  const p = zonedParts(new Date(iso), TZ)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

describe('agendaDoProfissional', () => {
  it('sem horário do profissional nem da clínica usa seg–sex 8–18', () => {
    expect(agendaDoProfissional(prof, {}).workingHours).toEqual(HORARIO_PADRAO)
  })
  it('sem horário do profissional usa o da clínica', () => {
    expect(agendaDoProfissional(prof, { '2': ['09:00', '12:00'] }).workingHours).toEqual({ '2': [['09:00', '12:00']] })
  })
  it('mantém o horário do profissional', () => {
    const p = { ...prof, workingHours: { '1': [['10:00', '11:00']] as [string, string][] } }
    expect(agendaDoProfissional(p, {})).toBe(p)
  })
})

describe('horariosRetorno', () => {
  it('devolve 3 horários na janela de 31/05 a 04/06, em ordem cronológica', () => {
    const r = horariosRetorno(base)
    expect(r).toHaveLength(3)
    for (const c of r) {
      expect(ymd(c.start) >= '2027-05-31' && ymd(c.start) <= '2027-06-04').toBe(true)
    }
    expect(r.map((c) => c.start)).toEqual([...r.map((c) => c.start)].sort())
  })
  it('periodo tarde → todos a partir das 12h', () => {
    const r = horariosRetorno({ ...base, periodo: 'tarde' })
    expect(r.length).toBeGreaterThan(0)
    for (const c of r) expect(zonedParts(new Date(c.start), TZ).hour).toBeGreaterThanOrEqual(12)
  })
  it('horário ocupado não aparece', () => {
    const ini = '2027-06-03T12:00:00.000Z' // 09:00 em São Paulo
    const r = horariosRetorno({ ...base, ocupados: [{ professional_id: 'p1', start: ini, end: '2027-06-03T12:30:00.000Z' }] })
    expect(r.some((c) => c.start === ini)).toBe(false)
  })
  it('nunca devolve antes de now', () => {
    const now = new Date('2027-06-02T20:00:00Z')
    const r = horariosRetorno({ ...base, now })
    expect(r.length).toBeGreaterThan(0)
    for (const c of r) expect(new Date(c.start).getTime()).toBeGreaterThanOrEqual(now.getTime())
  })
})
