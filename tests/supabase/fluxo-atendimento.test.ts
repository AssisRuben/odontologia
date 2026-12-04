import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

describe.each(['2026-12-03-fluxo-atendimento.sql', 'schema.sql'])('%s', (file) => {
  const sql = read(file)

  it('cria as quatro colunas de horário', () => {
    for (const c of ['arrived_at', 'started_at', 'finished_at', 'checked_out_at']) {
      expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${c} TIMESTAMPTZ`)
    }
  })

  it('cria a opção de fechar o dia', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS auto_close_since TIMESTAMPTZ')
  })

  it('carimba chegada e início só se vazios', () => {
    expect(sql).toContain("NEW.status = 'waiting' AND NEW.arrived_at IS NULL")
    expect(sql).toContain("NEW.status = 'in_progress' AND NEW.started_at IS NULL")
    const drop = sql.indexOf('DROP TRIGGER IF EXISTS appointments_stamp_times ON appointments;')
    const create = sql.indexOf('CREATE TRIGGER appointments_stamp_times')
    expect(drop).toBeGreaterThan(-1)
    expect(create).toBeGreaterThan(drop)
    expect(sql.slice(create, create + 120)).toContain('BEFORE INSERT OR UPDATE')
  })

  it('o gatilho não mexe em finished_at', () => {
    const start = sql.indexOf('FUNCTION public.appointments_stamp_times()')
    const end = sql.indexOf('$fn$;', sql.indexOf('$fn$', start) + 4)
    expect(start).toBeGreaterThan(-1)
    expect(sql.slice(start, end)).not.toContain('finished_at')
  })

  it('fechamento só para clínicas com a opção e desde quando ligou', () => {
    expect(sql).toContain('auto_close_since IS NOT NULL')
    expect(sql).toContain('start_time >= c.auto_close_since')
    expect(sql).toMatch(/status IN \('scheduled','confirmed'\)[\s\S]*'no_show'|'no_show'[\s\S]*status IN \('scheduled','confirmed'\)/)
    expect(sql).toContain("status IN ('waiting','in_progress')")
    expect(sql).toContain('finished_at = COALESCE(finished_at, end_time)')
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.fechar_dia_atendimentos() FROM PUBLIC, anon, authenticated')
  })

  it('o fechamento valida o fuso e isola cada clínica', () => {
    const start = sql.indexOf('FUNCTION public.fechar_dia_atendimentos()')
    const body = sql.slice(start, sql.indexOf('REVOKE EXECUTE ON FUNCTION public.fechar_dia_atendimentos()'))
    expect(body).toContain('pg_timezone_names')
    expect(body).toContain("'America/Sao_Paulo'")
    expect(body).toMatch(/EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/)
  })

  it('ligar o fechamento carimba agora no servidor', () => {
    expect(sql).toContain('DROP TRIGGER IF EXISTS clinics_stamp_auto_close ON clinics;')
    expect(sql).toMatch(/CREATE TRIGGER clinics_stamp_auto_close\s+BEFORE INSERT OR UPDATE ON clinics/)
    expect(sql).toContain('OLD.auto_close_since IS DISTINCT FROM NEW.auto_close_since')
    expect(sql).toContain('NEW.auto_close_since := now();')
  })

  it('indexa pagamentos por consulta', () => {
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS payments_appointment_idx ON payments (appointment_id) WHERE appointment_id IS NOT NULL;')
  })
})

describe('agendamentos.sql', () => {
  const sql = read('agendamentos.sql')

  it('agenda o fechamento do dia de hora em hora', () => {
    expect(sql).toContain("cron.schedule('fechar-dia', '20 * * * *'")
    expect(sql).toContain('public.fechar_dia_atendimentos()')
    expect(sql).toContain("'fechar-dia'] LOOP")
  })
})
