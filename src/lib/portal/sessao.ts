import { createHmac, timingSafeEqual } from 'node:crypto'

export type SessaoCookie = { l: string; v: number; e: number }

export const SESSAO_DIAS = 30

export function nomeCookie(): 'portal_sessao' {
  return 'portal_sessao'
}

function hmac(payload: string, segredo: string): Buffer {
  return createHmac('sha256', segredo).update(payload).digest()
}

export function assinarSessao(s: SessaoCookie, segredo: string): string {
  const payload = Buffer.from(JSON.stringify(s)).toString('base64url')
  return `${payload}.${hmac(payload, segredo).toString('base64url')}`
}

export function lerSessao(valor: string | undefined, segredo: string, agora: Date): SessaoCookie | null {
  if (!valor) return null
  const partes = valor.split('.')
  if (partes.length !== 2) return null
  const [payload, assinatura] = partes
  const esperado = hmac(payload, segredo)
  const recebido = Buffer.from(assinatura, 'base64url')
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return null
  try {
    const o = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!o || typeof o.l !== 'string' || typeof o.v !== 'number' || typeof o.e !== 'number') return null
    if (o.e <= agora.getTime()) return null
    return { l: o.l, v: o.v, e: o.e }
  } catch {
    return null
  }
}
