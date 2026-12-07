import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

const ARQUIVO = '2026-12-03-excluir-paciente.sql'

const funcao = (sql: string, nome: string) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`)
  expect(inicio, `função ${nome}`).toBeGreaterThan(-1)
  const resto = sql.slice(inicio)
  const tag = resto.match(/AS (\$[a-z]*\$)/)![1]
  const abre = resto.indexOf(tag)
  return resto.slice(0, resto.indexOf(tag, abre + tag.length) + tag.length)
}

describe.each([ARQUIVO, 'schema.sql'])('%s: excluir paciente', (file) => {
  const sql = read(file)

  it('função roda com os direitos do banco, não com a RLS de quem chama', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id UUID)')
    expect(funcao(sql, 'excluir_paciente')).toContain('SECURITY DEFINER SET search_path = public')
  })

  it('trava o paciente, confere a permissão e olha todas as tabelas ligadas a ele', () => {
    const f = funcao(sql, 'excluir_paciente')
    expect(f).toContain('FOR UPDATE')
    // Com cargos, exige escrita em Pacientes; sem cargos (produção antes da etapa), basta ser da clínica.
    expect(f).toContain("to_regprocedure('public.nivel_efetivo(uuid,text)')")
    expect(f).toContain("USING v_clinic, 'pacientes'")
    expect(f).toContain("confrelid = 'public.patients'::regclass")
  })

  it('só usuários logados podem chamar', () => {
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.excluir_paciente(UUID) FROM PUBLIC, anon, authenticated;')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.excluir_paciente(uuid) TO authenticated;')
  })
})

it('o arquivo novo tira a permissão de apagar paciente direto na tabela', () => {
  expect(read(ARQUIVO)).toContain('DROP POLICY IF EXISTS "patients_apagar" ON patients;')
})

it('o schema.sql não cria mais a permissão de apagar paciente direto', () => {
  expect(read('schema.sql')).not.toContain('CREATE POLICY "patients_apagar"')
})

it('o vínculo de importação também conta como histórico', () => {
  expect(funcao(read(ARQUIVO), 'excluir_paciente')).toContain("entity = 'paciente'")
})

it('banco sem cargos: troca a policy única de pacientes por ler/inserir/alterar (sem apagar)', () => {
  const sql = read(ARQUIVO)
  expect(sql).toContain(`policyname = 'clinic_member'`)
  expect(sql).toContain('DROP POLICY "clinic_member" ON patients;')
  expect(sql).not.toMatch(/CREATE POLICY "clinic_member_[a-z]+" ON patients FOR (DELETE|ALL)/)
})

it('a função do arquivo de 2026-12-03 é a do schema.sql sem a exceção do portal (redefinida depois)', () => {
  const semPortal = funcao(read('schema.sql'), 'excluir_paciente').replace(
    /\n {7}-- Link e eventos do portal[^\n]*\n[^\n]*\n[^\n]*portal_events'\)\)/,
    '',
  )
  expect(semPortal).toBe(funcao(read(ARQUIVO), 'excluir_paciente'))
})

describe.each(['2026-12-04-portal-paciente.sql', 'schema.sql'])('%s: link do portal não impede excluir paciente', (file) => {
  it('excluir_paciente ignora patient_portal_links e portal_events na checagem', () => {
    const f = funcao(read(file), 'excluir_paciente')
    expect(f).toContain("t.relname IN ('patient_portal_links', 'portal_events')")
  })
})

it('a versão do arquivo do portal é idêntica à do schema.sql', () => {
  expect(funcao(read('2026-12-04-portal-paciente.sql'), 'excluir_paciente')).toBe(funcao(read('schema.sql'), 'excluir_paciente'))
})
