import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

const ARQUIVO = '2026-12-04-documentos-clinicos.sql'

// Corpo de uma função: do CREATE OR REPLACE até o fim do bloco $...$ que a fecha.
const funcao = (sql: string, nome: string) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`)
  expect(inicio, `função ${nome}`).toBeGreaterThan(-1)
  const resto = sql.slice(inicio)
  const tag = resto.match(/AS (\$[a-z]*\$)/)![1]
  const abre = resto.indexOf(tag)
  return resto.slice(0, resto.indexOf(tag, abre + tag.length) + tag.length)
}

describe.each([ARQUIVO, 'schema.sql'])('%s: documentos clínicos', (file) => {
  const sql = read(file)

  it('tabela e restrições', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS issued_documents')
    expect(sql).toContain(
      "CHECK (kind IN ('atestado_afastamento','atestado_periodo','declaracao_comparecimento','declaracao_acompanhante','receituario'))",
    )
    expect(sql).toContain("CONSTRAINT issued_documents_header_objeto CHECK (jsonb_typeof(header) = 'object')")
    expect(sql).toContain('CHECK (copies IN (1,2))')
    expect(sql).toContain("CHECK (copies = 1 OR kind = 'receituario')")
  })

  it('funções idênticas no arquivo e no schema, como definer', () => {
    const outro = read(file === ARQUIVO ? 'schema.sql' : ARQUIVO)
    for (const nome of ['pode_emitir_em_nome', 'issued_documents_valida']) {
      expect(funcao(sql, nome), nome).toBe(funcao(outro, nome))
      expect(funcao(sql, nome), nome).toContain('SECURITY DEFINER SET search_path = public')
    }
  })

  it('sem UPDATE nem DELETE', () => {
    expect(sql).not.toContain('ON issued_documents FOR UPDATE')
    expect(sql).not.toContain('ON issued_documents FOR DELETE')
  })

  it('policies por módulo', () => {
    const ler = sql.slice(sql.indexOf('CREATE POLICY "issued_documents_ler"'), sql.indexOf('CREATE POLICY "issued_documents_inserir"'))
    const inserir = sql.slice(sql.indexOf('CREATE POLICY "issued_documents_inserir"'))
    expect(ler).toContain("clinicas_leitura(ARRAY['prontuario'])")
    expect(ler).toContain("clinicas_leitura(ARRAY['pacientes'])")
    expect(inserir).toContain("clinicas_escrita(ARRAY['prontuario'])")
    expect(inserir).toContain("clinicas_escrita(ARRAY['pacientes'])")
    expect(inserir).toContain('public.pode_emitir_em_nome(clinic_id, professional_id)')
  })
})
