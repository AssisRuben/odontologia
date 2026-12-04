import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

const MARCA = '-- ── Policies por módulo e nível'

// Seção das policies novas, sem comentários de linha.
const secao = (sql: string) => {
  const inicio = sql.indexOf(MARCA)
  expect(inicio, 'seção de policies').toBeGreaterThan(-1)
  return sql.slice(inicio).replace(/--[^\n]*/g, '')
}

// Uma policy inteira: do CREATE POLICY "<nome>" até o ponto e vírgula.
const policy = (sql: string, nome: string) => {
  const m = sql.match(new RegExp(`CREATE POLICY "${nome}"[^;]*;`))
  expect(m, `policy ${nome}`).not.toBeNull()
  return m![0]
}

const TABELAS = [
  'clinics', 'professionals', 'insurance_plans', 'patients', 'appointments', 'anamneses', 'evolutions',
  'treatments', 'treatment_teeth', 'anamnesis_templates', 'documents', 'budgets', 'budget_items',
  'budget_signatures', 'budget_events', 'payments', 'expenses', 'expense_recurrences', 'cash_balances',
  'health_receipts', 'fiscal_invoices', 'commission_closings', 'legacy_payments', 'insurance_plan_procedures',
  'insurance_guides', 'insurance_guide_items', 'insurance_batches', 'messages', 'conversations',
  'message_settings', 'prosthetics', 'prosthetic_events', 'laboratories', 'inventory_items', 'inventory_lots',
  'inventory_kits', 'inventory_kit_items', 'inventory_movements',
]

describe.each(['2026-11-29-cargos-usuarios.sql', 'schema.sql'])('%s policies por módulo', (file) => {
  const sql = read(file)
  const sec = secao(sql)

  it.each(TABELAS)('%s tem policy de leitura', (t) => {
    expect(sec).toContain(`CREATE POLICY "${t}_ler" ON ${t} FOR SELECT TO authenticated`)
  })

  it('apaga todas as policies antigas das tabelas pelo pg_policies', () => {
    expect(sec).toMatch(/FROM pg_policies\s+WHERE schemaname = 'public' AND tablename = t/)
    const lista = sec.match(/FOREACH t IN ARRAY ARRAY\[([^\]]+)\]/)![1]
    const nomes = lista.split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
    // appointment_tags veio depois (2026-12-04-etiquetas-consulta.sql); só o schema.sql a lista aqui.
    const esperadas = file === 'schema.sql' ? [...TABELAS, 'appointment_tags'] : TABELAS
    expect([...nomes].sort()).toEqual([...esperadas].sort())
  })

  it('payments_ler usa só financeiro', () => {
    expect(policy(sec, 'payments_ler')).toContain("clinicas_leitura(ARRAY['financeiro'])")
  })

  it.each(['anamneses', 'evolutions'])('%s: só prontuario lê e escreve', (t) => {
    const ler = policy(sec, `${t}_ler`)
    expect(ler).toContain("clinicas_leitura(ARRAY['prontuario'])")
    expect(ler).not.toContain("'pacientes'")
    for (const op of ['inserir', 'alterar', 'apagar']) {
      expect(policy(sec, `${t}_${op}`)).toContain("clinicas_escrita(ARRAY['prontuario'])")
    }
  })

  it.each([
    'messages', 'conversations', 'fiscal_invoices', 'commission_closings', 'legacy_payments',
    'insurance_guides', 'insurance_guide_items', 'insurance_batches', 'budget_signatures',
  ])('%s fica só de leitura', (t) => {
    expect(sec).not.toMatch(new RegExp(`CREATE POLICY[^;]*ON ${t} FOR (INSERT|UPDATE|DELETE|ALL)`))
  })

  it('clinics: só UPDATE por configuracoes', () => {
    expect(policy(sec, 'clinics_alterar')).toContain("id IN (SELECT public.clinicas_escrita(ARRAY['configuracoes']))")
    expect(sec).not.toMatch(/CREATE POLICY[^;]*ON clinics FOR (INSERT|DELETE|ALL)/)
  })

  it('message_settings: só UPDATE por mensagens', () => {
    expect(policy(sec, 'message_settings_alterar')).toContain("clinicas_escrita(ARRAY['mensagens'])")
    expect(sec).not.toMatch(/CREATE POLICY[^;]*ON message_settings FOR (INSERT|DELETE|ALL)/)
  })

  it('budget_events: INSERT só de contato do próprio usuário, por orcamentos', () => {
    const p = policy(sec, 'budget_events_inserir')
    expect(p).toContain("clinicas_escrita(ARRAY['orcamentos'])")
    expect(p).toMatch(/ON budget_events FOR INSERT TO authenticated\s+WITH CHECK \([^;]*type = 'contact' AND created_by = auth\.uid\(\)\)/)
    expect(sec).not.toMatch(/CREATE POLICY[^;]*ON budget_events FOR (UPDATE|DELETE|ALL)/)
  })

  it('health_receipts: INSERT e DELETE por financeiro, com o lançamento da mesma clínica', () => {
    expect(policy(sec, 'health_receipts_inserir')).toMatch(/clinicas_escrita\(ARRAY\['financeiro'\]\)[^;]*p\.clinic_id = health_receipts\.clinic_id/)
    expect(policy(sec, 'health_receipts_apagar')).toContain("clinicas_escrita(ARRAY['financeiro'])")
    expect(sec).not.toMatch(/CREATE POLICY[^;]*ON health_receipts FOR (UPDATE|ALL)/)
  })

  it.each([
    ['treatment_teeth', 'treatments'],
    ['budget_items', 'budgets'],
    ['inventory_movements', 'inventory_items'],
  ])('%s testa o registro pai (%s)', (t, pai) => {
    for (const op of ['ler', 'inserir', 'alterar', 'apagar']) {
      expect(policy(sec, `${t}_${op}`)).toMatch(new RegExp(`EXISTS \\(SELECT 1 FROM ${pai} `))
    }
  })

  it('storage: documentos por pacientes e comprovantes por financeiro', () => {
    for (const [b, nome, mod] of [['anneOdonto', 'anneOdonto', 'pacientes'], ['expense-receipts', 'expense_receipts', 'financeiro']]) {
      expect(policy(sec, `${nome}_ler`)).toMatch(new RegExp(`ON storage\\.objects FOR SELECT[^;]*bucket_id = '${b}'[^;]*clinicas_leitura\\(ARRAY\\['${mod}'\\]\\)`))
      expect(policy(sec, `${nome}_inserir`)).toMatch(new RegExp(`ON storage\\.objects FOR INSERT[^;]*bucket_id = '${b}'[^;]*clinicas_escrita\\(ARRAY\\['${mod}'\\]\\)`))
      expect(policy(sec, `${nome}_apagar`)).toMatch(new RegExp(`ON storage\\.objects FOR DELETE[^;]*bucket_id = '${b}'[^;]*clinicas_escrita\\(ARRAY\\['${mod}'\\]\\)`))
    }
    for (const velho of ['anneOdonto_select', 'anneOdonto_insert', 'anneOdonto_delete', 'expense_receipts_select', 'expense_receipts_insert', 'expense_receipts_delete']) {
      expect(sec).toContain(`DROP POLICY IF EXISTS "${velho}" ON storage.objects;`)
    }
  })

  it('user_clinic_ids() só sobra em clinics, professionals e insurance_plans', () => {
    const comUci = sec.split(';').filter((s) => s.includes('user_clinic_ids()'))
    expect(comUci.length).toBeGreaterThan(0)
    for (const s of comUci) expect(s).toMatch(/CREATE POLICY "(clinics|professionals|insurance_plans)_ler"/)
  })

  it('nenhuma policy das tabelas fica fora da seção nova', () => {
    const antes = sql.slice(0, sql.indexOf(MARCA))
    for (const t of TABELAS) expect(antes).not.toMatch(new RegExp(`CREATE POLICY[^;]*ON ${t}\\b`))
    expect(antes).not.toMatch(/CREATE POLICY[^;]*ON storage\.objects/)
  })
})
