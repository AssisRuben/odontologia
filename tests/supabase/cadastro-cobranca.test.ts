import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const RAIZ = path.resolve(__dirname, '../..')
const read = (f: string) =>
  readFileSync(path.resolve(RAIZ, 'supabase', f), 'utf8').replace(/\r\n/g, '\n')

const ARQUIVO = '2026-12-02-cadastro-cobranca.sql'

// Corpo de uma função: do CREATE OR REPLACE até o fim do bloco $...$ que a fecha.
const funcao = (sql: string, nome: string) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`)
  expect(inicio, `função ${nome}`).toBeGreaterThan(-1)
  const resto = sql.slice(inicio)
  const tag = resto.match(/AS (\$[a-z]*\$)/)![1]
  const abre = resto.indexOf(tag)
  const fecha = resto.indexOf(tag, abre + tag.length)
  return resto.slice(0, fecha + tag.length)
}

const TABELAS_SERVIDOR = ['subscription_payments', 'subscription_events', 'signup_attempts']

describe.each([ARQUIVO, 'schema.sql'])('%s cadastro e cobrança', (file) => {
  const sql = read(file)

  it('clinics ganha signup_pending e cancel_at', () => {
    expect(sql).toContain('ALTER TABLE clinics ADD COLUMN IF NOT EXISTS signup_pending BOOLEAN NOT NULL DEFAULT FALSE;')
    expect(sql).toContain('ALTER TABLE clinics ADD COLUMN IF NOT EXISTS cancel_at DATE;')
  })

  it('assinatura do Asaas é única por clínica', () => {
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS clinics_asaas_subscription_uidx ON clinics (asaas_subscription_id) WHERE asaas_subscription_id IS NOT NULL;',
    )
  })

  it.each(TABELAS_SERVIDOR)('%s: RLS ligada, sem policy, sem acesso para anon/authenticated', (t) => {
    expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${t} (`)
    expect(sql).toMatch(new RegExp(`ALTER TABLE ${t}\\s+ENABLE ROW LEVEL SECURITY`))
    expect(sql).toContain(`REVOKE ALL ON TABLE ${t} FROM PUBLIC, anon, authenticated;`)
    expect(sql).not.toMatch(new RegExp(`CREATE POLICY [^;]* ON ${t} `))
  })

  it('subscription_payments: uma linha por cobrança do Asaas na clínica', () => {
    const t = sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS subscription_payments ('))
    expect(t.slice(0, t.indexOf(');'))).toContain('UNIQUE (clinic_id, asaas_payment_id)')
  })

  it('subscription_events: asaas_event_id único (webhook idempotente)', () => {
    const t = sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS subscription_events ('))
    expect(t.slice(0, t.indexOf(');'))).toMatch(/asaas_event_id\s+TEXT NOT NULL UNIQUE/)
  })

  it('criar_clinica_cadastro: só service_role executa', () => {
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.criar_clinica_cadastro(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;',
    )
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.criar_clinica_cadastro(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT) TO service_role;',
    )
  })

  it('criar_clinica_cadastro: plano público e ativo, um teste por documento, evento sem documento', () => {
    const corpo = funcao(sql, 'criar_clinica_cadastro')
    expect(corpo).toContain('SECURITY DEFINER SET search_path = public')
    expect(corpo).toMatch(/WHERE id = p_plano AND public AND active/)
    expect(corpo).toContain("RAISE EXCEPTION 'PLANO_INVALIDO'")
    expect(corpo).toContain("RAISE EXCEPTION 'FORMA_INVALIDA'")
    expect(corpo).toContain("p_documento IS NULL OR p_documento !~ '^([0-9]{11}|[0-9]{14})$'")
    expect(corpo).toContain("RAISE EXCEPTION 'DOCUMENTO_INVALIDO'")
    expect(corpo).toContain('IF EXISTS (SELECT 1 FROM clinic_users WHERE user_id = p_user) THEN')
    expect(corpo).toContain("RAISE EXCEPTION 'JA_CADASTRADO'")
    // Validações antes do lock e de qualquer INSERT.
    expect(corpo.indexOf('DOCUMENTO_INVALIDO')).toBeLessThan(corpo.indexOf('pg_advisory_xact_lock'))
    expect(corpo.indexOf('JA_CADASTRADO')).toBeLessThan(corpo.indexOf('INSERT INTO'))
    expect(corpo).toContain('billing_document = p_documento')
    expect(corpo).toContain("(now() AT TIME ZONE 'America/Sao_Paulo')::date")
    expect(corpo).toContain('seed_message_settings')
    expect(corpo).toContain('seed_clinic_roles')
    expect(corpo).toContain('INSERT INTO clinic_users')
    const evento = corpo.slice(corpo.indexOf('INSERT INTO clinic_events'))
    expect(evento).toContain("jsonb_build_object('plano', v_plano.name, 'forma', p_forma, 'semTeste', v_sem_teste)")
    expect(evento).not.toContain('p_documento')
  })

  it('handle_new_user não cria mais nada (cadastro é da rota /api/public/cadastro)', () => {
    const corpo = funcao(sql, 'handle_new_user')
    expect(corpo).toContain('/api/public/cadastro')
    expect(corpo).not.toContain('INSERT INTO')
    expect(corpo).toMatch(/BEGIN\s+RETURN NEW;\s+END;/)
    expect(sql).toMatch(/CREATE TRIGGER on_auth_user_created\s+AFTER INSERT ON auth\.users\s+FOR EACH ROW EXECUTE FUNCTION public\.handle_new_user\(\);/)
  })
})

describe(ARQUIVO, () => {
  const sql = read(ARQUIVO)

  it('roda dentro de uma transação', () => {
    expect(sql.trimStart().split('\n').filter((l) => l.trim() && !l.startsWith('--'))[0]).toBe('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('não mexe no GRANT UPDATE por coluna de clinics (signup_pending e cancel_at ficam de fora)', () => {
    expect(sql).not.toMatch(/^\s*(GRANT|REVOKE) UPDATE/m)
  })

  // criar_clinica_cadastro ganhou depois a linha das etiquetas padrão (2026-12-04-etiquetas-consulta.sql).
  const semEtiquetas = (s: string) => s.replace('  PERFORM public.seed_appointment_tags(v_clinica);\n', '')
  it.each(['criar_clinica_cadastro', 'handle_new_user'])('%s é idêntica no schema.sql', (nome) => {
    expect(semEtiquetas(funcao(read('schema.sql'), nome))).toBe(semEtiquetas(funcao(sql, nome)))
  })
})

describe('2026-12-01-planos-admin.sql', () => {
  it('avisa para não rodar de novo depois da etapa 3', () => {
    const cab = read('2026-12-01-planos-admin.sql').split('BEGIN;')[0]
    expect(cab).toContain('2026-12-02-cadastro-cobranca.sql')
  })
})

describe('schema.sql', () => {
  it('GRANT UPDATE por coluna de clinics não inclui signup_pending nem cancel_at', () => {
    const m = read('schema.sql').match(/GRANT UPDATE \(([^)]+)\) ON (?:TABLE )?clinics TO authenticated;/)
    expect(m).not.toBeNull()
    expect(m![1]).not.toContain('signup_pending')
    expect(m![1]).not.toContain('cancel_at')
  })
})
