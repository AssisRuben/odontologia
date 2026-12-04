import { describe, it, expect } from 'vitest'
import { aplicarCarga, ESTADO_AGENDA_INICIAL } from '@/lib/agenda/estado-agenda'
import type { Appointment } from '@/types'

const lista = [{ id: 'a' }] as Appointment[]
const outra = [{ id: 'b' }] as Appointment[]

describe('aplicarCarga', () => {
  it('primeira carga cria a agenda (versão nova)', () => {
    const r = aplicarCarga(ESTADO_AGENDA_INICIAL, lista, 'c|s1')
    expect(r.appointments).toBe(lista)
    expect(r.version).toBe(ESTADO_AGENDA_INICIAL.version + 1)
  })

  it('recarregar o mesmo período (mudar situação, Chegou, Iniciar) mantém a versão: a agenda não é recriada e a rolagem fica', () => {
    const antes = aplicarCarga(ESTADO_AGENDA_INICIAL, lista, 'c|s1')
    const depois = aplicarCarga(antes, outra, 'c|s1')
    expect(depois.appointments).toBe(outra)
    expect(depois.version).toBe(antes.version)
  })

  it('outro período ou outra clínica recria a agenda', () => {
    const antes = aplicarCarga(ESTADO_AGENDA_INICIAL, lista, 'c|s1')
    expect(aplicarCarga(antes, outra, 'c|s2').version).toBe(antes.version + 1)
    expect(aplicarCarga(antes, outra, 'd|s1').version).toBe(antes.version + 1)
  })
})
