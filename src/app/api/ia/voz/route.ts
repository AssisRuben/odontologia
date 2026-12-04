import type { NextRequest } from 'next/server'
import { setVozComando } from '@/lib/ia/conexao'
import { createAiDeps } from '@/lib/ia/repo'
import { withClinic } from '@/lib/ia/rotas'

export const dynamic = 'force-dynamic'

export async function PUT(req: NextRequest) {
  let ativo: unknown
  try {
    ativo = ((await req.json()) as { ativo?: unknown } | null)?.ativo
  } catch {
    ativo = undefined
  }
  return withClinic('voz PUT', { modulo: 'configuracoes', nivel: 'write' }, async ({ clinicId, admin }) => {
    const r = await setVozComando(clinicId, ativo, createAiDeps(admin))
    if (!r.ok) return { status: r.status, body: { error: r.error } }
    return { status: 200, body: { ok: true } }
  })
}
