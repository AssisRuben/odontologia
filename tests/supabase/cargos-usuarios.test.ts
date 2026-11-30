import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MODULOS } from '@/lib/acesso/modulos'
import { CARGOS_PRONTOS } from '@/lib/acesso/cargosProntos'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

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

describe.each(['2026-11-29-cargos-usuarios.sql', 'schema.sql'])('%s', (file) => {
  const sql = read(file)

  it('cria clinic_roles e clinic_users com RLS ligada', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS clinic_roles')
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS clinic_users')
    expect(sql).toMatch(/ALTER TABLE clinic_roles\s+ENABLE ROW LEVEL SECURITY/)
    expect(sql).toMatch(/ALTER TABLE clinic_users\s+ENABLE ROW LEVEL SECURITY/)
  })

  it('clinic_roles e clinic_users não têm policy', () => {
    expect(sql).not.toMatch(/CREATE POLICY[^;]*ON clinic_(roles|users)\b/)
  })

  it('modulos_sistema() lista exatamente os módulos do código', () => {
    const corpo = funcao(sql, 'modulos_sistema')
    const lista = corpo.match(/ARRAY\[([^\]]+)\]/)![1]
    const chaves = lista.split(',').map((s) => s.trim().replace(/^'|'$/g, ''))
    expect(chaves).toEqual([...MODULOS])
  })

  it.each(CARGOS_PRONTOS.map((c, i) => [c.nome, i] as const))(
    'seed_clinic_roles cria %s com as permissões do código',
    (nome, i) => {
      const corpo = funcao(sql, 'seed_clinic_roles')
      const depois = corpo.slice(corpo.indexOf(`-- cargo:${nome}`))
      const json = depois.match(/'(\{[^']*\})'::jsonb/)![1]
      expect(JSON.parse(json)).toEqual(CARGOS_PRONTOS[i].permissoes)
    },
  )

  it('user_clinic_ids lê clinic_users, não professionals', () => {
    const corpo = funcao(sql, 'user_clinic_ids')
    expect(corpo).toContain('FROM clinic_users')
    expect(corpo).not.toContain('FROM professionals WHERE user_id = auth.uid()')
  })

  it('handle_new_user não cria clínica para convidado', () => {
    const corpo = funcao(sql, 'handle_new_user')
    const convite = corpo.indexOf("raw_user_meta_data->>'convite'")
    expect(convite).toBeGreaterThan(-1)
    expect(corpo.indexOf('INSERT INTO clinics')).toBeGreaterThan(convite)
    expect(corpo).toContain('seed_clinic_roles')
    expect(corpo).toContain('INSERT INTO clinic_users')
  })

  it('guarda o último Dono e pré-verifica a migração', () => {
    expect(sql).toContain("'ULTIMO_DONO'")
    expect(sql).toMatch(/CREATE TRIGGER clinic_users_guarda_dono\s+BEFORE UPDATE OR DELETE ON clinic_users/)
    expect(sql).toMatch(/RAISE EXCEPTION[^;]*vincule manualmente antes de rodar/)
  })

  it('auth_user_id_by_email só para o servidor', () => {
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role')
    expect(sql).not.toMatch(/GRANT[^;]*auth_user_id_by_email[^;]*authenticated/)
  })

  it('funções de acesso liberadas para authenticated', () => {
    for (const f of ['meu_acesso()', 'clinicas_leitura(text[])', 'clinicas_escrita(text[])', 'nivel_efetivo(uuid, text)', 'user_clinic_ids()']) {
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${f} TO authenticated`)
    }
  })
})
