import { describe, it, expect } from 'vitest'
import { resolverComando, parseComandoBody } from '@/lib/ia/comando/esquema'

const base = { acao: 'agendar_retorno', paciente: ' Ana Clara ', modelo: null, dentista: null, data: null, periodo: 'manha' } as const

describe('resolverComando', () => {
  it('prazo em meses e aparagem do nome', () => {
    expect(resolverComando({ ...base, prazo: { quantidade: 6, unidade: 'meses' } }, '2026-12-03'))
      .toEqual({ acao: 'agendar_retorno', paciente: 'Ana Clara', modelo: null, dentista: null, dataAlvo: '2027-06-03', periodo: 'manha' })
  })
  it('prazo em dias atravessa o ano', () => {
    expect(resolverComando({ ...base, prazo: { quantidade: 15, unidade: 'dias' } }, '2026-12-20').dataAlvo).toBe('2027-01-04')
  })
  it('data futura válida vence o prazo', () => {
    expect(resolverComando({ ...base, prazo: null, data: '2027-06-01' }, '2026-12-03').dataAlvo).toBe('2027-06-01')
    expect(resolverComando({ ...base, prazo: { quantidade: 1, unidade: 'dias' }, data: '2027-06-01' }, '2026-12-03').dataAlvo).toBe('2027-06-01')
  })
  it('data passada ou inexistente cai para o prazo ou null', () => {
    expect(resolverComando({ ...base, prazo: null, data: '2020-01-01' }, '2026-12-03').dataAlvo).toBeNull()
    expect(resolverComando({ ...base, prazo: null, data: '2027-02-30' }, '2026-12-03').dataAlvo).toBeNull()
    expect(resolverComando({ ...base, prazo: { quantidade: 2, unidade: 'semanas' }, data: '2020-01-01' }, '2026-12-03').dataAlvo).toBe('2026-12-17')
  })
  it('data de hoje é aceita; nome vazio vira null e é limitado a 120', () => {
    expect(resolverComando({ ...base, paciente: '   ', prazo: null, data: '2026-12-03' }, '2026-12-03'))
      .toMatchObject({ paciente: null, dataAlvo: '2026-12-03' })
    expect(resolverComando({ ...base, paciente: 'a'.repeat(200), prazo: null }, '2026-12-03').paciente).toHaveLength(120)
  })
})

describe('parseComandoBody', () => {
  it('valida o texto', () => {
    expect(parseComandoBody({ texto: '  ' }).ok).toBe(false)
    expect(parseComandoBody(null).ok).toBe(false)
    expect(parseComandoBody({ texto: 5 }).ok).toBe(false)
    expect(parseComandoBody({ texto: 'a'.repeat(501) }).ok).toBe(false)
    expect(parseComandoBody({ texto: ' abrir Ana ' })).toEqual({ ok: true, texto: 'abrir Ana' })
  })
})
