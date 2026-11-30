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

  it('handle_new_user não cria clínica para convidado (invited_at, não user_metadata)', () => {
    const corpo = funcao(sql, 'handle_new_user')
    const releitura = corpo.indexOf('SELECT u.invited_at INTO v_invited_at FROM auth.users u WHERE u.id = NEW.id')
    const convite = corpo.indexOf('v_invited_at IS NOT NULL')
    expect(releitura).toBeGreaterThan(-1)
    expect(convite).toBeGreaterThan(releitura)
    expect(corpo.indexOf('INSERT INTO clinics')).toBeGreaterThan(convite)
    expect(corpo).not.toContain("raw_user_meta_data->>'convite'")
    expect(corpo).toContain('seed_clinic_roles')
    expect(corpo).toContain('INSERT INTO clinic_users')
  })

  it('gatilho de cadastro roda no fim da transação (o Supabase grava invited_at depois do INSERT)', () => {
    expect(sql).toMatch(/CREATE CONSTRAINT TRIGGER on_auth_user_created\s+AFTER INSERT ON auth\.users\s+DEFERRABLE INITIALLY DEFERRED\s+FOR EACH ROW EXECUTE FUNCTION public\.handle_new_user\(\);/)
  })

  it('migração só cria Dono em clínica ainda sem vínculos e explica como destravar', () => {
    const mig = sql.slice(sql.indexOf('DO $mig$'), sql.indexOf('END $mig$;'))
    const filtro = 'AND NOT EXISTS (SELECT 1 FROM clinic_users cu2 WHERE cu2.clinic_id = p.clinic_id)'
    expect(mig.split(filtro).length - 1).toBe(3)
    expect(mig).toMatch(/RAISE EXCEPTION[^;]*UPDATE professionals SET user_id = NULL[^;]*Configurações → Usuários/)
    expect(mig).not.toContain('vincule manualmente')
  })

  it('guarda o último Dono e pré-verifica a migração', () => {
    expect(sql).toContain("'ULTIMO_DONO'")
    expect(sql).toMatch(/CREATE TRIGGER clinic_users_guarda_dono\s+BEFORE UPDATE OR DELETE ON clinic_users/)
    expect(sql).toMatch(/RAISE EXCEPTION 'Migração de cargos parada/)
  })

  it('auth_user_id_by_email só para o servidor', () => {
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.auth_user_id_by_email(text) TO service_role')
    expect(sql).not.toMatch(/GRANT[^;]*auth_user_id_by_email[^;]*authenticated/)
    expect(funcao(sql, 'auth_user_id_by_email')).toContain('AND email_confirmed_at IS NOT NULL')
  })

  it('funções de acesso liberadas para authenticated', () => {
    for (const f of ['meu_acesso()', 'clinicas_leitura(text[])', 'clinicas_escrita(text[])', 'nivel_efetivo(uuid, text)', 'user_clinic_ids()']) {
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${f} TO authenticated`)
    }
  })
})
