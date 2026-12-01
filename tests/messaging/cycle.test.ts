import { describe, it, expect, vi } from 'vitest'
import { runClinicsFairly, runCycle } from '@/lib/messaging/cycle'
import { fakeAdmin } from '../fakeSupabase'

type C = { clinic_id: string }
const conns: C[] = [{ clinic_id: 'a' }, { clinic_id: 'b' }, { clinic_id: 'c' }]
const DEADLINE = new Date(50_000)

describe('runClinicsFairly', () => {
  it('prepara todas as clínicas antes de começar qualquer envio, e os envios rodam em paralelo', async () => {
    const log: string[] = []
    let releaseA!: () => void
    const aBlocked = new Promise<void>((r) => (releaseA = r))
    const res = runClinicsFairly(
      conns,
      {
        prepare: async (c) => {
          log.push(`prepare:${c.clinic_id}`)
          return { planned: 1, cancelled: 0 }
        },
        send: async (c) => {
          log.push(`send:${c.clinic_id}`)
          // a clínica "a" (fila grande) só termina depois que as outras já começaram
          if (c.clinic_id === 'a') await aBlocked
          log.push(`done:${c.clinic_id}`)
          return { sent: 1, failed: 0 }
        },
      },
      DEADLINE,
      () => 0,
    )
    await vi.waitFor(() => expect(log).toContain('done:c'))
    releaseA()
    const out = await res
    expect(log.slice(0, 3)).toEqual(['prepare:a', 'prepare:b', 'prepare:c'])
    expect(log.indexOf('send:b')).toBeLessThan(log.indexOf('done:a'))
    expect(log.indexOf('send:c')).toBeLessThan(log.indexOf('done:a'))
    expect(out).toEqual({
      a: { planned: 1, cancelled: 0, sent: 1, failed: 0 },
      b: { planned: 1, cancelled: 0, sent: 1, failed: 0 },
      c: { planned: 1, cancelled: 0, sent: 1, failed: 0 },
    })
  })

  it('erro ao preparar ou enviar uma clínica não afeta as outras', async () => {
    const send = vi.fn(async (c: C) => {
      if (c.clinic_id === 'c') throw new Error('provedor caiu')
      return { sent: 2, failed: 1, skippedReason: 'daily_limit' as const }
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const out = await runClinicsFairly(
      conns,
      {
        prepare: async (c) => {
          if (c.clinic_id === 'a') throw new Error('db fora')
          return { planned: 3, cancelled: 1 }
        },
        send,
      },
      DEADLINE,
      () => 0,
    )
    errSpy.mockRestore()
    expect(send).toHaveBeenCalledTimes(2) // "a" falhou ao preparar: não envia
    expect(out).toEqual({
      a: { planned: 0, cancelled: 0, sent: 0, failed: 0, error: 'db fora' },
      b: { planned: 3, cancelled: 1, sent: 2, failed: 1, skippedReason: 'daily_limit' },
      c: { planned: 3, cancelled: 1, sent: 0, failed: 0, error: 'provedor caiu' },
    })
  })

  it('prazo esgotado durante a preparação: não prepara as restantes e não envia', async () => {
    let t = 0
    const send = vi.fn(async () => ({ sent: 1, failed: 0 }))
    const out = await runClinicsFairly(
      conns,
      {
        prepare: async () => {
          t += 30_000
          return { planned: 1, cancelled: 0 }
        },
        send,
      },
      DEADLINE,
      () => t,
    )
    expect(send).not.toHaveBeenCalled()
    expect(out).toEqual({
      a: { planned: 1, cancelled: 0, sent: 0, failed: 0, skippedReason: 'deadline' },
      b: { planned: 1, cancelled: 0, sent: 0, failed: 0, skippedReason: 'deadline' },
    })
  })
})

describe('runCycle e a situação da clínica', () => {
  it('clínica suspensa não é planejada nem enviada; a ativa segue normalmente', async () => {
    const eq = (q: { calls: unknown[][] }, col: string) => q.calls.find((c) => c[0] === 'eq' && c[1] === col)?.[2]
    const { admin, queries } = fakeAdmin((q) => {
      if (q.table === 'whatsapp_connections') {
        return { data: [
          { clinic_id: 'ativa', instance: 'i1', token: 't1' },
          { clinic_id: 'susp', instance: 'i2', token: 't2' },
        ], error: null }
      }
      if (q.table === 'clinics') {
        const id = eq(q, 'id')
        return { data: { name: 'Clínica', messaging_config: null, status: id === 'susp' ? 'suspensa' : 'ativa', trial_ends_at: null }, error: null }
      }
      return { data: [], error: null, count: 0 }
    })
    const sendText = vi.fn()
    const provider = { sendText } as never
    const out = await runCycle(admin, provider, new Date('2026-12-01T15:00:00Z'), new Date(Date.now() + 50_000))
    expect(out.susp).toMatchObject({ planned: 0, sent: 0, skippedReason: 'blocked' })
    expect(out.ativa.skippedReason).not.toBe('blocked')
    const daSuspensa = queries.filter((q) => !['clinics', 'whatsapp_connections', 'message_settings'].includes(q.table) && eq(q, 'clinic_id') === 'susp')
    expect(daSuspensa).toEqual([])
    expect(sendText).not.toHaveBeenCalled()
  })
})

describe('runCycle e o plano da clínica', () => {
  it('clínica sem mensagens no plano não é planejada nem enviada', async () => {
    const eq = (q: { calls: unknown[][] }, col: string) => q.calls.find((c) => c[0] === 'eq' && c[1] === col)?.[2]
    const { admin, queries } = fakeAdmin((q) => {
      if (q.table === 'whatsapp_connections') {
        return { data: [
          { clinic_id: 'com', instance: 'i1', token: 't1' },
          { clinic_id: 'sem', instance: 'i2', token: 't2' },
        ], error: null }
      }
      if (q.table === 'clinics') {
        const id = eq(q, 'id')
        return { data: {
          name: 'Clínica', messaging_config: null, status: 'ativa', trial_ends_at: null,
          plans: id === 'sem' ? { modules: ['estoque'] } : { modules: ['mensagens'] },
        }, error: null }
      }
      return { data: [], error: null, count: 0 }
    })
    const sendText = vi.fn()
    const out = await runCycle(admin, { sendText } as never, new Date('2026-12-01T15:00:00Z'), new Date(Date.now() + 50_000))
    expect(out.sem).toMatchObject({ planned: 0, sent: 0, skippedReason: 'fora_do_plano' })
    expect(out.com.skippedReason).not.toBe('fora_do_plano')
    const select = queries.find((q) => q.table === 'clinics')?.calls.find((c) => c[0] === 'select')?.[1]
    expect(select).toContain('plans(modules)')
    const daSem = queries.filter((q) => !['clinics', 'whatsapp_connections', 'message_settings'].includes(q.table) && eq(q, 'clinic_id') === 'sem')
    expect(daSem).toEqual([])
    expect(sendText).not.toHaveBeenCalled()
  })
})
