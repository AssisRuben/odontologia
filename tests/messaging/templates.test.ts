import { describe, it, expect } from 'vitest'
import { renderTemplate, findUnknownVariables, buildContext, DEFAULT_TEMPLATES } from '@/lib/messaging/templates'
import { zonedDateTime, todayYmd } from '@/lib/messaging/time'
import type { PatientRow } from '@/lib/messaging/types'

const patient: PatientRow = {
  id: 'p1', name: 'Maria Silva Santos', phone: null, whatsapp: null, birthdate: null, whatsapp_opt_out: false,
}

describe('renderTemplate', () => {
  it('substitui variáveis', () => {
    expect(renderTemplate('Oi {paciente} às {hora}', { paciente: 'Maria', hora: '14:30' })).toBe('Oi Maria às 14:30')
  })
  it('variável conhecida sem valor vira vazio', () => {
    expect(renderTemplate('{paciente}|{valor}', { paciente: 'A' })).toBe('A|')
  })
  it('renderTemplate fills {link}', () => {
    expect(renderTemplate('Pague: {link}', { link: 'https://x.y/z' })).toBe('Pague: https://x.y/z')
  })
  it("charge default with empty link has no trailing 'Pague por aqui'", () => {
    const out = renderTemplate(DEFAULT_TEMPLATES.charge, { paciente: 'Ana', valor: 'R$ 10,00', vencimento: '01/01/2026', clinica: 'X', link: '' })
    expect(out).not.toContain('Pague por aqui')
    expect(out).toBe(out.trimEnd())
    expect(out.endsWith('mensagem.')).toBe(true)
  })
  it('variável desconhecida fica literal', () => {
    expect(renderTemplate('Oi {pacinete}', {})).toBe('Oi {pacinete}')
    expect(findUnknownVariables('Oi {pacinete} {paciente}')).toEqual(['pacinete'])
  })
})

describe('buildContext', () => {
  it('monta contexto da consulta', () => {
    const ctx = buildContext({
      patient, clinicName: 'Clínica X', tz: 'America/Sao_Paulo',
      appointment: { id: 'a1', patient_id: 'p1', professional_name: 'Dr. João', start_time: '2026-11-04T17:30:00Z', status: 'scheduled' },
    })
    expect(ctx.paciente).toBe('Maria')
    expect(ctx.paciente_completo).toBe('Maria Silva Santos')
    expect(ctx.data).toBe('quarta, 04/11')
    expect(ctx.hora).toBe('14:30')
    expect(ctx.profissional).toBe('Dr. João')
    expect(ctx.clinica).toBe('Clínica X')
  })
  it('monta contexto do pagamento', () => {
    const ctx = buildContext({
      patient, clinicName: 'C', tz: 'America/Sao_Paulo',
      payment: { id: 'x', patient_id: 'p1', amount: 150, due_date: '2026-11-04', status: 'pending', invoice_url: null, provider_state: null },
    })
    expect(ctx.valor).toBe('R$ 150,00')
    expect(ctx.vencimento).toBe('04/11/2026')
  })
})

describe('time', () => {
  it('zonedDateTime', () => {
    expect(zonedDateTime('2026-11-04', '09:00', 'America/Sao_Paulo').toISOString()).toBe('2026-11-04T12:00:00.000Z')
  })
  it('todayYmd respeita o fuso', () => {
    expect(todayYmd(new Date('2026-11-05T01:00:00Z'), 'America/Sao_Paulo')).toBe('2026-11-04')
  })
})

describe('{portal}', () => {
  it('sem valor remove a linha inteira', () => {
    expect(renderTemplate('Olá\n\nVeja: {portal}', {})).toBe('Olá')
    expect(renderTemplate('Olá\nVeja: {portal}', { portal: '' })).toBe('Olá')
  })
  it('sem valor no meio remove só a linha dele', () => {
    expect(renderTemplate('A\nVeja: {portal}\nB', {})).toBe('A\nB')
  })
  it('linha do portal entre parágrafos não deixa linhas em branco sobrando', () => {
    expect(renderTemplate('A\n\nVeja: {portal}\n\nB', {})).toBe('A\n\nB')
  })
  it('sem linha do portal removida, linhas em branco do modelo ficam como estão', () => {
    expect(renderTemplate('A\n\n\nB {paciente}', { paciente: 'Ana' })).toBe('A\n\n\nB Ana')
    expect(renderTemplate('A\n\n\nVeja: {portal}', { portal: 'u' })).toBe('A\n\n\nVeja: u')
  })
  it('com valor preenche', () => {
    expect(renderTemplate('Olá\n\nVeja: {portal}', { portal: 'https://x/p/T' })).toBe('Olá\n\nVeja: https://x/p/T')
  })
  it('é variável conhecida', () => {
    expect(findUnknownVariables('{portal}')).toEqual([])
  })
  it('buildContext coloca portal', () => {
    expect(buildContext({ patient, clinicName: 'X', tz: 'America/Sao_Paulo', portal: 'u' }).portal).toBe('u')
  })
  it('confirmação e lembrete padrão trazem a linha do portal', () => {
    expect(DEFAULT_TEMPLATES.confirmation.endsWith('\n\nVeja, confirme ou remarque: {portal}')).toBe(true)
    expect(DEFAULT_TEMPLATES.reminder.endsWith('\n\nVeja, confirme ou remarque: {portal}')).toBe(true)
  })
})
