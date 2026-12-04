import { describe, expect, it } from 'vitest'
import { fakeAdmin } from '../fakeSupabase'
import { emitirDocumento, listarEmitidos, mensagemErroEmissao, type NovoDocumento } from '@/lib/documentos/repo'

describe('mensagemErroEmissao', () => {
  it('traduz as mensagens conhecidas', () => {
    expect(mensagemErroEmissao('new row violates row-level security policy for table "issued_documents"')).toBe(
      'Você não tem permissão para emitir este documento em nome deste dentista.',
    )
    const outra = 'Dados de outra clínica. Recarregue a página e tente de novo.'
    expect(mensagemErroEmissao('paciente_de_outra_clinica')).toBe(outra)
    expect(mensagemErroEmissao('profissional_de_outra_clinica')).toBe(outra)
    expect(mensagemErroEmissao('consulta_invalida')).toBe('A consulta escolhida não é deste paciente.')
  })
  it('usa mensagem genérica para o resto', () => {
    expect(mensagemErroEmissao('boom')).toBe('Não foi possível emitir o documento. Tente novamente.')
  })
})

const cabecalho = {} as NovoDocumento['header']
const novo: NovoDocumento = {
  clinicId: 'c1', patientId: 'p1', professionalId: 'pr1', appointmentId: null,
  kind: 'receituario', title: 'Receituário', body: 'texto', header: cabecalho, copies: 2,
}

describe('emitirDocumento', () => {
  it('envia as colunas certas, sem created_by', async () => {
    const doc = { id: 'd1' }
    const { admin, queries } = fakeAdmin(() => ({ data: doc, error: null }))
    const r = await emitirDocumento(admin, novo)
    expect(r).toEqual({ ok: true, doc })
    expect(queries[0].table).toBe('issued_documents')
    const insert = queries[0].calls.find((c) => c[0] === 'insert')![1] as Record<string, unknown>
    expect(insert).toEqual({
      clinic_id: 'c1', patient_id: 'p1', professional_id: 'pr1', appointment_id: null,
      kind: 'receituario', title: 'Receituário', body: 'texto', header: cabecalho, copies: 2,
    })
    expect('created_by' in insert).toBe(false)
  })
  it('devolve o erro traduzido', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { message: 'consulta_invalida' } }))
    expect(await emitirDocumento(admin, novo)).toEqual({ ok: false, erro: 'A consulta escolhida não é deste paciente.' })
  })
})

describe('listarEmitidos', () => {
  it('filtra pelo paciente, mais recentes primeiro', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [{ id: 'd1' }], error: null }))
    expect(await listarEmitidos(admin, 'p1')).toEqual([{ id: 'd1' }])
    expect(queries[0].calls).toContainEqual(['eq', 'patient_id', 'p1'])
    expect(queries[0].calls).toContainEqual(['order', 'created_at', { ascending: false }])
  })
  it('lança quando o banco falha', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { message: 'x' } }))
    await expect(listarEmitidos(admin, 'p1')).rejects.toThrow()
  })
})
