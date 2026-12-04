import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fakeAdmin } from '../fakeSupabase'
import {
  carregarEtiquetas,
  criarEtiqueta,
  atualizarEtiqueta,
  contarUsoEtiqueta,
  excluirEtiqueta,
  buscarConsultasComEtiqueta,
  textoConfirmacaoExcluir,
} from '@/lib/agenda/etiquetas-dados'
import type { Etiqueta } from '@/lib/agenda/etiquetas'

const et = (id: string, name: string): Etiqueta => ({ id, clinic_id: 'c1', name, color: 'azul' })

function fakeRpc(result: unknown) {
  const rpc = vi.fn(async () => result)
  return { sb: { rpc } as unknown as SupabaseClient, rpc }
}

describe('carregarEtiquetas', () => {
  it('filtra pela clínica e ordena por nome', async () => {
    const { admin, queries } = fakeAdmin(() => ({
      data: [et('1', 'Retorno'), et('2', 'Cirurgia'), et('3', 'Urgência')],
      error: null,
    }))
    const r = await carregarEtiquetas(admin, 'c1')
    expect(r.map((e) => e.name)).toEqual(['Cirurgia', 'Retorno', 'Urgência'])
    expect(queries[0].table).toBe('appointment_tags')
    expect(queries[0].calls).toContainEqual(['eq', 'clinic_id', 'c1'])
  })
  it('lança em caso de erro', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { message: 'x' } }))
    await expect(carregarEtiquetas(admin, 'c1')).rejects.toBeTruthy()
  })
})

describe('criarEtiqueta', () => {
  it('valida antes de gravar', async () => {
    const { admin, queries } = fakeAdmin()
    const r = await criarEtiqueta(admin, 'c1', '  ', 'azul', [])
    expect(r).toEqual({ ok: false, erro: 'Informe o nome da etiqueta.' })
    expect(queries).toHaveLength(0)
  })
  it('insere e devolve a etiqueta', async () => {
    const nova = et('9', 'Ligar')
    const { admin, queries } = fakeAdmin(() => ({ data: nova, error: null }))
    const r = await criarEtiqueta(admin, 'c1', ' Ligar ', 'azul', [])
    expect(r).toEqual({ ok: true, etiqueta: nova })
    expect(queries[0].calls[0]).toEqual(['insert', { clinic_id: 'c1', name: 'Ligar', color: 'azul' }])
  })
  it('23505 devolve a existente por nome normalizado', async () => {
    const existente = et('1', 'Cirurgia')
    const { admin } = fakeAdmin(() => ({ data: null, error: { code: '23505', message: 'dup' } }))
    // a validação local não vê a existente (lista desatualizada); o banco recusa
    const r = await criarEtiqueta(admin, 'c1', ' cirurgia ', 'azul', [])
    expect(r).toEqual({ ok: false, erro: 'Já existe uma etiqueta com esse nome.', existente: undefined })
    // com a lista contendo-a (ex.: aba recarregada), a validação local já acusa; simula lista via segunda busca
    const { admin: a2 } = fakeAdmin((q) =>
      q.calls[0]?.[0] === 'insert'
        ? { data: null, error: { code: '23505', message: 'dup' } }
        : { data: [existente], error: null },
    )
    const r2 = await criarEtiqueta(a2, 'c1', ' cirurgia ', 'azul', [])
    expect(r2).toEqual({ ok: false, erro: 'Já existe uma etiqueta com esse nome.', existente })
  })
  it('validação local com duplicado também devolve a existente', async () => {
    const existente = et('1', 'Cirurgia')
    const { admin, queries } = fakeAdmin()
    const r = await criarEtiqueta(admin, 'c1', ' CIRURGIA ', 'azul', [existente])
    expect(r).toEqual({ ok: false, erro: 'Já existe uma etiqueta com esse nome.', existente })
    expect(queries).toHaveLength(0)
  })
  it('outro erro vira mensagem genérica', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { admin } = fakeAdmin(() => ({ data: null, error: { code: '500', message: 'boom' } }))
    const r = await criarEtiqueta(admin, 'c1', 'Nova', 'azul', [])
    expect(r).toEqual({ ok: false, erro: 'Não foi possível salvar a etiqueta. Tente de novo.' })
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('atualizarEtiqueta', () => {
  it('atualiza nome (aparado) e cor pelo id', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: null, error: null }))
    const r = await atualizarEtiqueta(admin, '1', { name: ' Novo ', color: 'roxo' }, [et('1', 'Velho')])
    expect(r).toEqual({ ok: true })
    expect(queries[0].calls).toContainEqual(['update', { name: 'Novo', color: 'roxo' }])
    expect(queries[0].calls).toContainEqual(['eq', 'id', '1'])
  })
  it('recusa nome duplicado de outra etiqueta, mas aceita o próprio', async () => {
    const lista = [et('1', 'A'), et('2', 'B')]
    const { admin } = fakeAdmin(() => ({ data: null, error: null }))
    expect(await atualizarEtiqueta(admin, '1', { name: 'b' }, lista)).toEqual({
      ok: false,
      erro: 'Já existe uma etiqueta com esse nome.',
    })
    expect(await atualizarEtiqueta(admin, '1', { name: 'a' }, lista)).toEqual({ ok: true })
  })
  it('23505 do banco vira erro de duplicado', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { code: '23505', message: 'dup' } }))
    expect(await atualizarEtiqueta(admin, '1', { name: 'X' }, [])).toEqual({
      ok: false,
      erro: 'Já existe uma etiqueta com esse nome.',
    })
  })
  it('só cor não valida nome', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: null, error: null }))
    expect(await atualizarEtiqueta(admin, '1', { color: 'verde' }, [])).toEqual({ ok: true })
    expect(queries[0].calls).toContainEqual(['update', { color: 'verde' }])
  })
})

describe('contarUsoEtiqueta', () => {
  it('chama a rpc e devolve o número', async () => {
    const { sb, rpc } = fakeRpc({ data: 4, error: null })
    expect(await contarUsoEtiqueta(sb, 'x')).toBe(4)
    expect(rpc).toHaveBeenCalledWith('contar_uso_etiqueta', { p_id: 'x' })
  })
  it('devolve null em erro ou null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await contarUsoEtiqueta(fakeRpc({ data: null, error: null }).sb, 'x')).toBeNull()
    expect(await contarUsoEtiqueta(fakeRpc({ data: null, error: { message: 'e' } }).sb, 'x')).toBeNull()
    vi.restoreAllMocks()
  })
})

describe('excluirEtiqueta', () => {
  it('ok devolve consultas', async () => {
    const { sb, rpc } = fakeRpc({ data: { ok: true, consultas: 2 }, error: null })
    expect(await excluirEtiqueta(sb, 'x')).toEqual({ ok: true, consultas: 2 })
    expect(rpc).toHaveBeenCalledWith('excluir_etiqueta', { p_id: 'x' })
  })
  it('mensagens por motivo', async () => {
    expect(await excluirEtiqueta(fakeRpc({ data: { ok: false, motivo: 'sem_permissao' }, error: null }).sb, 'x')).toEqual({
      ok: false,
      erro: 'Você não tem permissão para excluir etiquetas.',
    })
    expect(await excluirEtiqueta(fakeRpc({ data: { ok: false, motivo: 'nao_encontrado' }, error: null }).sb, 'x')).toEqual({
      ok: false,
      erro: 'Etiqueta não encontrada.',
    })
  })
  it('erro do banco vira genérico', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await excluirEtiqueta(fakeRpc({ data: null, error: { message: 'e' } }).sb, 'x')
    expect(r).toEqual({ ok: false, erro: 'Não foi possível excluir a etiqueta. Tente de novo.' })
    vi.restoreAllMocks()
  })
})

describe('buscarConsultasComEtiqueta', () => {
  const linhas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `a${i}` }))
  it('aplica filtros, ordem e range da página 1', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: linhas(3), error: null }))
    const r = await buscarConsultasComEtiqueta(admin, {
      clinicId: 'c1', tagId: 't1', desdeIso: '2026-12-04T00:00:00Z', professionalId: 'p1', pagina: 1,
    })
    const calls = queries[0].calls
    expect(queries[0].table).toBe('appointments')
    expect(calls).toContainEqual(['eq', 'clinic_id', 'c1'])
    expect(calls).toContainEqual(['contains', 'tag_ids', ['t1']])
    expect(calls).toContainEqual(['gte', 'start_time', '2026-12-04T00:00:00Z'])
    expect(calls).toContainEqual(['neq', 'status', 'cancelled'])
    expect(calls).toContainEqual(['eq', 'professional_id', 'p1'])
    expect(calls).toContainEqual(['order', 'start_time'])
    expect(calls).toContainEqual(['range', 50, 100])
    expect(r.itens).toHaveLength(3)
    expect(r.temMais).toBe(false)
  })
  it('sem profissional não filtra por profissional', async () => {
    const { admin, queries } = fakeAdmin(() => ({ data: [], error: null }))
    await buscarConsultasComEtiqueta(admin, { clinicId: 'c1', tagId: 't1', desdeIso: 'x', professionalId: null, pagina: 0 })
    expect(queries[0].calls.some((c) => c[0] === 'eq' && c[1] === 'professional_id')).toBe(false)
    expect(queries[0].calls).toContainEqual(['range', 0, 50])
  })
  it('51 linhas: temMais e devolve só 50', async () => {
    const { admin } = fakeAdmin(() => ({ data: linhas(51), error: null }))
    const r = await buscarConsultasComEtiqueta(admin, { clinicId: 'c1', tagId: 't1', desdeIso: 'x', pagina: 0 })
    expect(r.temMais).toBe(true)
    expect(r.itens).toHaveLength(50)
  })
  it('lança em erro', async () => {
    const { admin } = fakeAdmin(() => ({ data: null, error: { message: 'x' } }))
    await expect(
      buscarConsultasComEtiqueta(admin, { clinicId: 'c1', tagId: 't1', desdeIso: 'x', pagina: 0 }),
    ).rejects.toBeTruthy()
  })
})

describe('textoConfirmacaoExcluir', () => {
  it('com consultas', () => {
    expect(textoConfirmacaoExcluir('Ligar', 3)).toBe('Excluir Ligar? Ela sai de 3 consultas.')
  })
  it('uma consulta no singular', () => {
    expect(textoConfirmacaoExcluir('Ligar', 1)).toBe('Excluir Ligar? Ela sai de 1 consulta.')
  })
  it('sem consultas', () => {
    expect(textoConfirmacaoExcluir('Ligar', 0)).toBe('Excluir Ligar? Nenhuma consulta usa esta etiqueta.')
  })
})
