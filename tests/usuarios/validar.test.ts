import { describe, it, expect } from 'vitest'
import { validarCargo, validarConvite, validarEdicaoUsuario } from '@/lib/usuarios/validar'
import { MODULOS } from '@/lib/acesso/modulos'

const CARGO = '44444444-4444-4444-8444-444444444444'
const PROF = '11111111-1111-4111-8111-111111111111'

describe('validarConvite', () => {
  it('normaliza e-mail e nome; profissional opcional', () => {
    expect(validarConvite({ email: '  Bia@Exemplo.TEST ', nome: ' Bia ', cargoId: CARGO })).toEqual({
      ok: true,
      input: { email: 'bia@exemplo.test', nome: 'Bia', cargoId: CARGO, profissionalId: null },
    })
    const r = validarConvite({ email: 'b@x.test', nome: 'B', cargoId: CARGO, profissionalId: PROF })
    expect(r.ok && r.input.profissionalId).toBe(PROF)
  })
  it.each([['bia'], ['bia@'], ['bia @x.test'], [''], [42]])('e-mail inválido %s → erro', (email) => {
    expect(validarConvite({ email, nome: 'Bia', cargoId: CARGO })).toEqual({ ok: false, error: 'E-mail inválido.' })
  })
  it('nome vazio → erro', () => {
    expect(validarConvite({ email: 'b@x.test', nome: '   ', cargoId: CARGO })).toEqual({ ok: false, error: 'Informe o nome.' })
  })
  it('cargoId não-uuid → erro', () => {
    expect(validarConvite({ email: 'b@x.test', nome: 'Bia', cargoId: 'dono' })).toEqual({ ok: false, error: 'Cargo inválido.' })
  })
  it('profissionalId não-uuid → erro', () => {
    expect(validarConvite({ email: 'b@x.test', nome: 'Bia', cargoId: CARGO, profissionalId: 'x' })).toEqual({
      ok: false,
      error: 'Profissional inválido.',
    })
  })
  it('corpo ausente → erro', () => {
    expect(validarConvite(null).ok).toBe(false)
  })
})

describe('validarEdicaoUsuario', () => {
  it('aceita só os campos enviados; profissionalId null desliga', () => {
    expect(validarEdicaoUsuario({ ativo: false })).toEqual({ ok: true, input: { ativo: false } })
    expect(validarEdicaoUsuario({ cargoId: CARGO, profissionalId: null })).toEqual({
      ok: true,
      input: { cargoId: CARGO, profissionalId: null },
    })
  })
  it('valores inválidos → erro', () => {
    expect(validarEdicaoUsuario({ cargoId: 'x' })).toEqual({ ok: false, error: 'Cargo inválido.' })
    expect(validarEdicaoUsuario({ ativo: 'sim' })).toEqual({ ok: false, error: 'Dados inválidos.' })
    expect(validarEdicaoUsuario({ profissionalId: 'x' })).toEqual({ ok: false, error: 'Profissional inválido.' })
  })
  it('nada para alterar → erro', () => {
    expect(validarEdicaoUsuario({})).toEqual({ ok: false, error: 'Nada para alterar.' })
  })
})

describe('validarCargo', () => {
  it('Auxiliar com estoque write: demais módulos none', () => {
    const r = validarCargo({ nome: 'Auxiliar', permissoes: { estoque: 'write' } })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.input.nome).toBe('Auxiliar')
    expect(r.input.permissoes!.estoque).toBe('write')
    for (const m of MODULOS.filter((m) => m !== 'estoque')) expect(r.input.permissoes![m]).toBe('none')
  })
  it('módulo desconhecido → erro', () => {
    expect(validarCargo({ nome: 'Auxiliar', permissoes: { financas: 'write' } })).toEqual({
      ok: false,
      error: 'Módulo desconhecido: financas.',
    })
  })
  it('nome vazio ou longo demais → erro', () => {
    expect(validarCargo({ nome: ' ', permissoes: {} })).toEqual({ ok: false, error: 'Informe o nome do cargo.' })
    expect(validarCargo({ nome: 'x'.repeat(61), permissoes: {} })).toEqual({ ok: false, error: 'Nome do cargo muito longo.' })
  })
  it('criar exige permissões; editar aceita só o nome', () => {
    expect(validarCargo({ nome: 'Auxiliar' })).toEqual({ ok: false, error: 'Permissões inválidas.' })
    expect(validarCargo({ nome: ' Aux ' }, { parcial: true })).toEqual({ ok: true, input: { nome: 'Aux' } })
    expect(validarCargo({}, { parcial: true })).toEqual({ ok: false, error: 'Nada para alterar.' })
  })
})
