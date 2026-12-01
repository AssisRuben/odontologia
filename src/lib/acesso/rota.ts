import { NextResponse } from 'next/server'
import { getAcesso, type Acesso } from '@/lib/auth/currentClinic'
import type { Modulo } from './modulos'
import { pode } from './permissoes'

export type Exigencia = { modulo: Modulo | Modulo[]; nivel: 'read' | 'write' } | { dono: true; nivel?: 'read' | 'write' }

export function permitido(a: Acesso, e: Exigencia): boolean {
  if (!a.active) return false
  if ('dono' in e) return a.isOwner && !(e.nivel === 'write' && a.somenteLeitura)
  return pode(a.permissoes, e.modulo, e.nivel)
}

/** Para rotas que não usam withClinic: 401 sem acesso, 403 sem permissão. */
export async function exigirAcesso(
  exige: Exigencia,
): Promise<{ ok: true; acesso: Acesso } | { ok: false; response: NextResponse }> {
  const acesso = await getAcesso()
  if (!acesso) return { ok: false, response: NextResponse.json({ error: 'Não autorizado.' }, { status: 401 }) }
  if (!permitido(acesso, exige)) {
    return { ok: false, response: NextResponse.json({ error: 'Sem permissão para este módulo.' }, { status: 403 }) }
  }
  return { ok: true, acesso }
}
