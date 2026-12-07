import { describe, it, expect, vi } from 'vitest'
import { acaoPortalPaciente } from '@/lib/portal/pacienteAcao'

const ctx = {
  clinicId: 'c1', patientId: 'p1', portalLigado: true, birthdate: '1990-03-05',
  pacienteNome: 'Maria Souza', clinicaNome: 'Clínica Sorriso',
}

function deps(over: Record<string, unknown> = {}) {
  return {
    garantir: vi.fn(async () => ({ token: 't', url: 'https://x.test/p/t' })),
    revogarECriar: vi.fn(async () => ({ url: 'https://x.test/p/novo' })),
    destravar: vi.fn(async () => {}),
    enviar: vi.fn<(b: string) => Promise<{ status: number; body: unknown }>>(async () => ({ status: 200, body: { id: 'm1' } })),
    ...over,
  }
}

describe('acaoPortalPaciente', () => {
  it('enviar sem data de nascimento devolve 422', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('enviar', { ...ctx, birthdate: null }, d)
    expect(r.status).toBe(422)
    expect(r.body.error).toBe('Cadastre a data de nascimento do paciente para enviar o link.')
    expect(d.enviar).not.toHaveBeenCalled()
  })

  it('enviar com portal desligado devolve 422', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('enviar', { ...ctx, portalLigado: false }, d)
    expect(r.status).toBe(422)
    expect(r.body.error).toBe('Ligue o portal em Configurações → Portal do paciente.')
    expect(d.garantir).not.toHaveBeenCalled()
  })

  it('enviar ok manda o texto com a url do portal', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('enviar', ctx, d)
    expect(r.status).toBe(200)
    const corpo = d.enviar.mock.calls[0][0]
    expect(corpo).toBe(
      'Olá, Maria! Este é o seu acesso ao portal da Clínica Sorriso, para ver e remarcar consultas, tratamento e pagamentos: https://x.test/p/t',
    )
  })

  it('repassa o erro do envio com o mesmo status', async () => {
    const d = deps({ enviar: vi.fn(async () => ({ status: 422, body: { error: 'Paciente sem WhatsApp válido' } })) })
    const r = await acaoPortalPaciente('enviar', ctx, d)
    expect(r.status).toBe(422)
    expect(r.body).toEqual({ error: 'Paciente sem WhatsApp válido' })
  })

  it('copiar devolve a url e não envia', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('copiar', ctx, d)
    expect(r).toEqual({ status: 200, body: { url: 'https://x.test/p/t' } })
    expect(d.enviar).not.toHaveBeenCalled()
  })

  it('novo revoga e cria outro link', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('novo', ctx, d)
    expect(r).toEqual({ status: 200, body: { url: 'https://x.test/p/novo' } })
    expect(d.revogarECriar).toHaveBeenCalledTimes(1)
  })

  it('destravar chama deps.destravar', async () => {
    const d = deps()
    const r = await acaoPortalPaciente('destravar', ctx, d)
    expect(r.status).toBe(200)
    expect(d.destravar).toHaveBeenCalledTimes(1)
  })
})
