import { describe, expect, it } from 'vitest'
import { filtroBuscaPaciente } from '@/lib/busca/pacientes'
import { padraoSemAcento } from '@/lib/busca/texto'

describe('filtroBuscaPaciente', () => {
  it('busca pelo nome sem diferenciar acento, e por telefone e CPF', () => {
    expect(filtroBuscaPaciente('Ana')).toBe(`name.imatch.${padraoSemAcento('Ana')},phone.ilike.%Ana%,whatsapp.ilike.%Ana%,cpf.ilike.%Ana%`)
  })

  it('"Andre" acha "André"', () => {
    const nome = filtroBuscaPaciente('Andre')!.split(',')[0].replace('name.imatch.', '')
    expect(new RegExp(nome, 'i').test('André Dias Nascimento')).toBe(true)
  })

  it('tira caracteres que quebram o filtro', () => {
    expect(filtroBuscaPaciente('  a,(b)%*  ')).toBe(`name.imatch.${padraoSemAcento('ab')},phone.ilike.%ab%,whatsapp.ilike.%ab%,cpf.ilike.%ab%`)
  })

  it('com só dígitos, também procura sem a máscara do telefone/CPF', () => {
    expect(filtroBuscaPaciente('11 9999')).toContain('phone.ilike.%119999%')
  })

  it('devolve null para termo curto demais', () => {
    expect(filtroBuscaPaciente(' a ')).toBeNull()
    expect(filtroBuscaPaciente('(,)')).toBeNull()
  })
})
