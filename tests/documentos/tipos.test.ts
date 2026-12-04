import { describe, it, expect } from 'vitest'
import { MODULOS, type Permissoes } from '@/lib/acesso/modulos'
import { TIPOS_DOCUMENTO, tiposPermitidos, dentistaTravado } from '@/lib/documentos/tipos'

function perm(base: 'none' | 'read' | 'write', extra: Partial<Permissoes> = {}): Permissoes {
  return { ...(Object.fromEntries(MODULOS.map((m) => [m, base])) as Permissoes), ...extra }
}

describe('tiposPermitidos', () => {
  it('recepção emite só declarações', () => {
    expect(tiposPermitidos(perm('none', { pacientes: 'write' }), 'write')).toEqual([
      'declaracao_comparecimento',
      'declaracao_acompanhante',
    ])
  })
  it('dentista emite todos na ordem', () => {
    expect(tiposPermitidos(perm('write'), 'write')).toEqual([...TIPOS_DOCUMENTO])
  })
  it('somente leitura não emite nada', () => {
    expect(tiposPermitidos(perm('read'), 'write')).toEqual([])
  })
  it('somente leitura pode ver', () => {
    expect(tiposPermitidos(perm('read'), 'read')).toHaveLength(5)
  })
})

describe('dentistaTravado', () => {
  it('trava no profissional ligado', () => {
    expect(dentistaTravado({ isOwner: false, professionalId: 'p1', suporte: false })).toBe('p1')
  })
  it('dono, suporte ou sem profissional não trava', () => {
    expect(dentistaTravado({ isOwner: true, professionalId: 'p1', suporte: false })).toBeNull()
    expect(dentistaTravado({ isOwner: false, professionalId: 'p1', suporte: true })).toBeNull()
    expect(dentistaTravado({ isOwner: false, professionalId: null, suporte: false })).toBeNull()
  })
})
