import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { consultaDeHoje } from '@/lib/voz/consultaDeHoje'

// Horários locais → ISO (como vem do banco), para o teste valer em qualquer fuso.
const em = (h: number, dia = 4) => new Date(2026, 11, dia, h, 0).toISOString()
const c = (id: string, start_time: string, status = 'scheduled', patient_id = 'p1') => ({ id, patient_id, start_time, status })

describe('consultaDeHoje', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 4, 14, 0)) })
  afterEach(() => { vi.useRealTimers() })

  it('escolhe a consulta de hoje do paciente', () => {
    const lista = [c('a', em(9, 3)), c('b', em(10)), c('x', em(11), 'scheduled', 'p2')]
    expect(consultaDeHoje(lista, 'p1', '2026-12-04')?.id).toBe('b')
  })

  it('ignora cancelada, falta e de outro dia', () => {
    const lista = [c('a', em(10), 'cancelled'), c('b', em(11), 'no_show'), c('c', em(10, 5)), c('d', em(10, 3), 'completed')]
    expect(consultaDeHoje(lista, 'p1', '2026-12-04')).toBeNull()
  })

  it('várias hoje: a mais próxima de agora', () => {
    const lista = [c('a', em(8)), c('b', em(15)), c('c', em(12)), c('d', em(14), 'cancelled')]
    expect(consultaDeHoje(lista, 'p1', '2026-12-04')?.id).toBe('b')
  })

  it('nenhuma → null', () => {
    expect(consultaDeHoje([], 'p1', '2026-12-04')).toBeNull()
  })
})
