import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODULOS_ESSENCIAIS, MODULOS_OPCIONAIS } from '@/lib/acesso/modulos'
import { SITUACOES } from '@/lib/plataforma/situacao'
import { COLUNAS_CLINICA_EDITAVEIS } from '@/lib/plataforma/clinica'

const RAIZ = path.resolve(__dirname, '../..')
const read = (f: string) =>
  readFileSync(path.resolve(RAIZ, 'supabase', f), 'utf8').replace(/\r\n/g, '\n')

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

const lista = (s: string) =>
  s.split(',').map((x) => x.trim().replace(/^'|'$/g, '')).filter(Boolean)

// Colunas no GRANT UPDATE (...) ON clinics TO authenticated.
const colunasGrant = (sql: string) => {
  const m = sql.match(/GRANT UPDATE \(([^)]+)\) ON (?:TABLE )?clinics TO authenticated;/)
  expect(m, 'GRANT UPDATE (...) ON clinics TO authenticated').not.toBeNull()
  return lista(m![1])
}

const COLUNAS_NOVAS = [
  'plan_id', 'status', 'trial_ends_at', 'manual_suspension', 'grace_days', 'cancelled_at',
  'delete_after', 'billing_document', 'billing_email', 'billing_method',
  'asaas_customer_id', 'asaas_subscription_id',
]

describe.each(['2026-12-01-planos-admin.sql', 'schema.sql'])('%s planos e situação', (file) => {
  const sql = read(file)

  it('modulos_essenciais() lista exatamente MODULOS_ESSENCIAIS', () => {
    const corpo = funcao(sql, 'modulos_essenciais')
    expect(corpo).toContain('IMMUTABLE')
    expect(lista(corpo.match(/ARRAY\[([^\]]+)\]/)![1])).toEqual([...MODULOS_ESSENCIAIS])
  })

  it('status de clinics aceita exatamente as situações do código', () => {
    const m = sql.match(/status\s+TEXT NOT NULL DEFAULT 'em_teste'\s+CHECK \(status IN \(([^)]+)\)\)/)
    expect(m).not.toBeNull()
    expect(lista(m![1])).toEqual([...SITUACOES])
  })

  it('cria plans com leitura para authenticated e nada mais', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS plans')
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS plans_name_uidx ON plans (lower(name))')
    expect(sql).toMatch(/ALTER TABLE plans\s+ENABLE ROW LEVEL SECURITY/)
    expect(sql).toMatch(/CREATE POLICY "plans_ler" ON plans FOR SELECT TO authenticated\s+USING \(true\)/)
    expect(sql).toContain('REVOKE ALL ON TABLE plans FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('GRANT SELECT ON TABLE plans TO authenticated;')
  })

  it('GRANT UPDATE por coluna em clinics = COLUNAS_CLINICA_EDITAVEIS, sem colunas da etapa 2', () => {
    expect(sql).toContain('REVOKE UPDATE ON TABLE clinics FROM PUBLIC, anon, authenticated;')
    const grant = colunasGrant(sql)
    // Colunas liberadas depois da etapa 2 entram só no schema.sql e no SQL da própria entrega.
    const depoisDaEtapa2 = ['auto_close_since']
    const esperadas = file === 'schema.sql'
      ? COLUNAS_CLINICA_EDITAVEIS
      : COLUNAS_CLINICA_EDITAVEIS.filter((c) => !depoisDaEtapa2.includes(c))
    expect([...grant].sort()).toEqual([...esperadas].sort())
    for (const c of COLUNAS_NOVAS) expect(grant).not.toContain(c)
    expect(sql.indexOf('REVOKE UPDATE ON TABLE clinics')).toBeLessThan(sql.indexOf('GRANT UPDATE ('))
  })

  it('clinica_bloqueada: suspensa, cancelada ou teste vencido em São Paulo', () => {
    const corpo = funcao(sql, 'clinica_bloqueada')
    expect(corpo).toContain("c.status IN ('suspensa','cancelada')")
    expect(corpo).toContain("c.status = 'em_teste' AND c.trial_ends_at < (now() AT TIME ZONE 'America/Sao_Paulo')::date")
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.clinica_bloqueada(uuid) TO authenticated, service_role;')
  })

  it('nivel_efetivo aplica plano e situação', () => {
    const corpo = funcao(sql, 'nivel_efetivo')
    expect(corpo).toContain('public.modulo_no_plano(p_clinic, p_modulo)')
    expect(corpo).toContain('public.clinica_bloqueada(p_clinic)')
  })

  it('meu_acesso traz situação e plano', () => {
    const corpo = funcao(sql, 'meu_acesso')
    for (const k of ["'status'", "'trial_ends_at'", "'somente_leitura'", "'plano'", "'modulos_plano'"]) {
      expect(corpo).toContain(k)
    }
  })

  // schema.sql: desde a etapa 3 o gatilho não cria nada (ver cadastro-cobranca.test.ts).
  if (file !== 'schema.sql') it('handle_new_user: clínica nasce em teste com o primeiro plano público ativo', () => {
    const corpo = funcao(sql, 'handle_new_user')
    expect(corpo).toMatch(/FROM plans\s+WHERE public AND active\s+ORDER BY sort_order/)
    expect(corpo).toContain("'em_teste'")
    expect(corpo).toContain("(now() AT TIME ZONE 'America/Sao_Paulo')::date + COALESCE(v_dias, 14)")
  })

  it.each(['platform_admins', 'support_sessions', 'admin_audit_log', 'clinic_events'])(
    '%s: RLS ligada, sem policy, sem acesso para anon/authenticated', (t) => {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${t} (`)
      expect(sql).toMatch(new RegExp(`ALTER TABLE ${t}\\s+ENABLE ROW LEVEL SECURITY`))
      expect(sql).toContain(`REVOKE ALL ON TABLE ${t} FROM PUBLIC, anon, authenticated;`)
      expect(sql).not.toMatch(new RegExp(`CREATE POLICY [^;]* ON ${t} `))
    })

  it('suporte e admin entram no acesso', () => {
    expect(funcao(sql, 'nivel_efetivo')).toContain('public.sessao_suporte()')
    expect(funcao(sql, 'user_clinic_ids')).toContain('public.sessao_suporte()')
    expect(funcao(sql, 'meu_acesso')).toContain("'suporte'")
    if (file !== 'schema.sql') {
      expect(funcao(sql, 'handle_new_user')).toContain("NEW.raw_user_meta_data->>'admin_plataforma' = 'true'")
      expect(funcao(sql, 'handle_new_user')).toMatch(/INSERT INTO clinic_events/)
    }
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.sou_admin_plataforma() TO authenticated;')
  })

  it('generate_recurring_expenses não gera para clínica bloqueada', () => {
    expect(funcao(sql, 'generate_recurring_expenses')).toContain('IF public.clinica_bloqueada(p_clinic_id) THEN')
  })

  it('limite de profissionais por plano', () => {
    expect(funcao(sql, 'professionals_limite')).toContain("RAISE EXCEPTION 'LIMITE_PROFISSIONAIS'")
    expect(sql).toMatch(/CREATE TRIGGER professionals_limite\s+BEFORE INSERT ON professionals/)
  })

  it('plano Fundadora: não público, todos os módulos opcionais, sem limite, sem teste', () => {
    const ins = sql.slice(sql.indexOf('INSERT INTO plans'))
    const m = ins.match(/VALUES \('Fundadora', ([^;]+)\)\s+ON CONFLICT/)
    expect(m).not.toBeNull()
    const mods = m![1].match(/ARRAY\[([^\]]+)\]/)![1]
    expect(lista(mods)).toEqual([...MODULOS_OPCIONAIS])
    expect(sql).toMatch(/UPDATE clinics SET plan_id = v_fundadora, status = 'ativa'\s+WHERE plan_id IS NULL AND status = 'em_teste' AND trial_ends_at IS NULL/)
  })
})

describe('2026-12-01-planos-admin.sql', () => {
  const sql = read('2026-12-01-planos-admin.sql')

  it('roda dentro de uma transação', () => {
    expect(sql.trimStart().split('\n').filter((l) => l.trim() && !l.startsWith('--'))[0]).toBe('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it.each([
    'modulos_essenciais', 'clinica_bloqueada', 'modulo_no_plano', 'nivel_efetivo', 'meu_acesso',
    'generate_recurring_expenses', 'professionals_limite',
    'sessao_suporte', 'user_clinic_ids', 'clinicas_leitura', 'clinicas_escrita', 'sou_admin_plataforma',
  ])('%s é idêntica no schema.sql', (nome) => {
    expect(funcao(read('schema.sql'), nome)).toBe(funcao(sql, nome))
  })

  it('recria o gatilho de cadastro depois de handle_new_user', () => {
    const fn = sql.indexOf('CREATE OR REPLACE FUNCTION public.handle_new_user()')
    const drop = sql.indexOf('DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;')
    expect(drop).toBeGreaterThan(fn)
    expect(sql.slice(drop)).toMatch(/CREATE TRIGGER on_auth_user_created\s+AFTER INSERT ON auth\.users\s+FOR EACH ROW EXECUTE FUNCTION public\.handle_new_user\(\);/)
  })
})

// ── Colunas de clinics gravadas pelo código ──────────────────
// Varre src/** atrás de .from('clinics') seguido de .update({...}) / .upsert({...}) e
// extrai as chaves do objeto. Ignora o cliente `admin` (service role, não passa pelo GRANT). Se alguém gravar clinics de outro jeito (objeto montado
// antes, por exemplo), o teste falha e pede para ajustar COLUNAS_CLINICA_EDITAVEIS à mão.

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n)
    if (statSync(p).isDirectory()) return arquivos(p)
    return /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

// Texto de um bloco { ... } a partir da chave que abre em `i`.
function bloco(txt: string, i: number) {
  let prof = 0
  let aspas: string | null = null
  for (let j = i; j < txt.length; j++) {
    const ch = txt[j]
    if (aspas) { if (ch === '\\') j++; else if (ch === aspas) aspas = null; continue }
    if (ch === "'" || ch === '"' || ch === '`') aspas = ch
    else if (ch === '{' || ch === '(' || ch === '[') prof++
    else if (ch === '}' || ch === ')' || ch === ']') { prof--; if (prof === 0) return txt.slice(i + 1, j) }
  }
  throw new Error('bloco sem fim')
}

// Chaves do primeiro nível de um objeto literal (sem as chaves).
function chaves(corpo: string) {
  const partes: string[] = []
  let prof = 0
  let atual = ''
  let aspas: string | null = null
  for (const ch of corpo) {
    if (aspas) { atual += ch; if (ch === aspas) aspas = null; continue }
    if (ch === "'" || ch === '"' || ch === '`') aspas = ch
    if ('{(['.includes(ch)) prof++
    if ('})]'.includes(ch)) prof--
    if (ch === ',' && prof === 0) { partes.push(atual); atual = '' } else atual += ch
  }
  partes.push(atual)
  return partes.map((p) => p.trim()).filter(Boolean).flatMap((p) => {
    // Espalhamento condicional: ...(cond ? { coluna: valor } : {})
    if (p.startsWith('...')) {
      const cond = p.match(/\{\s*(\w+)\s*:/)
      if (!cond) throw new Error(`espalhamento não reconhecido: ${p}`)
      return [cond[1]]
    }
    const m = p.match(/^(\w+)\s*(:|$)/)
    if (!m) throw new Error(`chave não reconhecida: ${p}`)
    return [m[1]]
  })
}

function colunasGravadasEmClinics() {
  const achadas = new Map<string, string[]>()
  for (const f of arquivos(path.join(RAIZ, 'src'))) {
    const txt = readFileSync(f, 'utf8')
    const re = /(\w+)\s*\.from\(\s*['"]clinics['"]\s*\)\s*\.(update|upsert|insert)\(/g
    for (let m; (m = re.exec(txt)); ) {
      // Cliente admin (service role) não depende do GRANT: fica de fora de propósito.
      if (m[1] === 'admin') continue
      const abre = re.lastIndex
      const resto = txt.slice(abre).trimStart()
      if (!resto.startsWith('{')) throw new Error(`${f}: .${m[2]}( de clinics sem objeto literal; ajuste COLUNAS_CLINICA_EDITAVEIS à mão`)
      const ini = abre + txt.slice(abre).indexOf('{')
      for (const c of chaves(bloco(txt, ini))) {
        achadas.set(c, [...(achadas.get(c) ?? []), path.relative(RAIZ, f)])
      }
    }
  }
  return achadas
}

describe('COLUNAS_CLINICA_EDITAVEIS', () => {
  it('é exatamente o conjunto de colunas que src/** grava em clinics', () => {
    const achadas = colunasGravadasEmClinics()
    expect([...achadas.keys()].sort()).toEqual([...COLUNAS_CLINICA_EDITAVEIS].sort())
  })

  it('não tem coluna de plano, situação ou cobrança', () => {
    for (const c of COLUNAS_NOVAS) expect(COLUNAS_CLINICA_EDITAVEIS).not.toContain(c)
  })

  it('não tem agent_config (gravada só pelo servidor, com validação)', () => {
    expect(COLUNAS_CLINICA_EDITAVEIS).not.toContain('agent_config')
  })
})
