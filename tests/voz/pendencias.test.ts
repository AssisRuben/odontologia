import { describe, it, expect } from 'vitest'
import { comPendencias, pendenciaDeRetorno, semBaixa, semPaciente, semRetorno } from '@/lib/voz/pendencias'

const p = { pacienteId: 'p1', pacienteNome: 'Maria', baixas: ['t1', 't2'], retorno: { data: '2027-06-01', motivo: 'limpeza', professionalId: 'd1' } }
const q = { pacienteId: 'p2', pacienteNome: 'João', baixas: ['t3'], retorno: { data: '2027-07-01', motivo: 'canal', professionalId: 'd2' } }

describe('pendências da evolução (lista por paciente)', () => {
  it('comPendencias: outro paciente entra no fim; mesmo paciente substitui e vira o mais recente', () => {
    expect(comPendencias([], p)).toEqual([p])
    expect(comPendencias([p], q)).toEqual([p, q])
    const p2 = { ...p, baixas: ['t9'], retorno: null }
    expect(comPendencias([p, q], p2)).toEqual([q, p2])
  })
  it('comPendencias vazia só tira a do paciente', () => {
    expect(comPendencias([p, q], { ...p, baixas: [], retorno: null })).toEqual([q])
  })
  it('semPaciente dispensa só aquele paciente', () => {
    expect(semPaciente([p, q], 'p1')).toEqual([q])
  })
  it('semRetorno tira o retorno só do paciente indicado', () => {
    expect(semRetorno([p, q], 'p1')).toEqual([{ ...p, retorno: null }, q])
    expect(semRetorno([p], 'p3')).toEqual([p])
    expect(semRetorno([], 'p1')).toEqual([])
  })
  it('semRetorno sem baixas restantes tira a linha', () => {
    expect(semRetorno([{ ...p, baixas: [] }, q], 'p1')).toEqual([q])
  })
  it('semBaixa tira a baixa da linha que a tem; sem nada restante tira a linha', () => {
    expect(semBaixa([p, q], 't1')).toEqual([{ ...p, baixas: ['t2'] }, q])
    expect(semBaixa([p, { ...q, retorno: null }], 't3')).toEqual([p])
    expect(semBaixa([], 't1')).toEqual([])
  })
  it('pendenciaDeRetorno: a do paciente na tela, senão a mais recente com retorno', () => {
    expect(pendenciaDeRetorno([p, q], null)).toBe(q)
    expect(pendenciaDeRetorno([p, q], 'p1')).toBe(p)
    expect(pendenciaDeRetorno([p, { ...q, retorno: null }], 'p2')).toBe(p)
    expect(pendenciaDeRetorno([{ ...p, retorno: null }], null)).toBeNull()
  })
})
