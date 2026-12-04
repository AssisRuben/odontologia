import { describe, it, expect } from 'vitest'
import { semBaixa, semRetorno } from '@/lib/voz/pendencias'

const p = { pacienteId: 'p1', pacienteNome: 'Maria', baixas: ['t1', 't2'], retorno: { data: '2027-06-01', motivo: 'limpeza', professionalId: 'd1' } }

describe('pendências da evolução', () => {
  it('semRetorno tira o retorno só do paciente da pendência', () => {
    expect(semRetorno(p, 'p1')).toEqual({ ...p, retorno: null })
    expect(semRetorno(p, 'p2')).toBe(p)
    expect(semRetorno(null, 'p1')).toBeNull()
  })
  it('semRetorno sem baixas restantes → null', () => {
    expect(semRetorno({ ...p, baixas: [] }, 'p1')).toBeNull()
  })
  it('semBaixa tira a baixa; sem nada restante → null', () => {
    expect(semBaixa(p, 't1')).toEqual({ ...p, baixas: ['t2'] })
    expect(semBaixa({ ...p, baixas: ['t1'], retorno: null }, 't1')).toBeNull()
    expect(semBaixa(null, 't1')).toBeNull()
  })
})
