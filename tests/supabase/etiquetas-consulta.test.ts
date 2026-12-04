import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (f: string) =>
  readFileSync(path.resolve(__dirname, '../../supabase', f), 'utf8').replace(/\r\n/g, '\n')

const ARQUIVO = '2026-12-04-etiquetas-consulta.sql'

// Corpo de uma função: do CREATE OR REPLACE até o fim do bloco $...$ que a fecha.
const funcao = (sql: string, nome: string) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${nome}(`)
  expect(inicio, `função ${nome}`).toBeGreaterThan(-1)
  const resto = sql.slice(inicio)
  const tag = resto.match(/AS (\$[a-z]*\$)/)![1]
  const abre = resto.indexOf(tag)
  return resto.slice(0, resto.indexOf(tag, abre + tag.length) + tag.length)
}

describe.each([ARQUIVO, 'schema.sql'])('%s: etiquetas da consulta', (file) => {
  const sql = read(file)

  it('tabela e coluna', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS appointment_tags')
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS tag_ids UUID[] NOT NULL DEFAULT '{}'")
    expect(sql).toContain('USING GIN (tag_ids)')
    expect(sql).toContain("CHECK (color IN ('vermelho','laranja','ouro','verde','azul','roxo','rosa','grafite'))")
  })

  it('funções idênticas no arquivo e no schema', () => {
    const outro = read(file === ARQUIVO ? 'schema.sql' : ARQUIVO)
    for (const nome of ['normalizar_tag_ids', 'excluir_etiqueta', 'contar_uso_etiqueta', 'seed_appointment_tags', 'criar_clinica_cadastro', 'converter_etiquetas_codental']) {
      expect(funcao(sql, nome), nome).toBe(funcao(outro, nome))
    }
  })

  it('excluir e contar rodam como definer', () => {
    for (const nome of ['excluir_etiqueta', 'contar_uso_etiqueta', 'seed_appointment_tags', 'converter_etiquetas_codental']) {
      expect(funcao(sql, nome), nome).toContain('SECURITY DEFINER SET search_path = public')
    }
  })

  it('sem DELETE direto', () => {
    expect(sql).not.toContain('ON appointment_tags FOR DELETE')
  })

  it('padrões', () => {
    const f = funcao(sql, 'seed_appointment_tags')
    const ordem = [
      "'Cirurgia', 'vermelho'", "'Urgência', 'rosa'", "'Encaixe', 'laranja'", "'Primeira consulta', 'azul'",
      "'Retorno', 'verde'", "'Ligar', 'roxo'", "'Prótese', 'ouro'",
    ].map((t) => f.indexOf(t))
    expect(ordem.every((i) => i > -1), JSON.stringify(ordem)).toBe(true)
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem)
    expect(f).toContain('ON CONFLICT DO NOTHING')
  })

  it('cadastro cria as padrões', () => {
    expect(funcao(sql, 'criar_clinica_cadastro')).toContain('PERFORM public.seed_appointment_tags(v_clinica)')
  })

  it('conversão do Codental: só service_role e não mexe em notes', () => {
    const f = funcao(sql, 'converter_etiquetas_codental')
    expect(f).toContain("p_sep TEXT DEFAULT ','")
    expect(f).toContain('RETURNS JSONB')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.converter_etiquetas_codental(UUID, DATE, TEXT) TO service_role;')
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.converter_etiquetas_codental(UUID, DATE, TEXT) FROM PUBLIC, anon, authenticated;')
    expect(sql).not.toMatch(/converter_etiquetas_codental\([^)]*\) TO authenticated/)
    expect(f).not.toMatch(/SET\s+notes/i)
    expect(f).not.toMatch(/notes\s*=/i)
  })
})
