import { describe, it, expect } from 'vitest'
import { ligadoApos } from '@/lib/voz/disponibilidade'

describe('ligadoApos', () => {
  it('resposta da conexão decide: ligado só com IA conectada e voz ligada', () => {
    expect(ligadoApos(null, { conectado: true, vozComando: true })).toBe(true)
    expect(ligadoApos(true, { conectado: true, vozComando: false })).toBe(false)
    expect(ligadoApos(true, { conectado: false, vozComando: true })).toBe(false)
  })

  it('falha ao reconsultar mantém o que já se sabia', () => {
    expect(ligadoApos(true, 'falha')).toBe(true)
    expect(ligadoApos(false, 'falha')).toBe(false)
  })

  it('falha na primeira consulta deixa desligado', () => {
    expect(ligadoApos(null, 'falha')).toBe(false)
  })
})
