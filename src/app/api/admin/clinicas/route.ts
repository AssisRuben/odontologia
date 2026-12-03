import type { NextRequest } from 'next/server'
import { isUuid } from '@/lib/ia/uuid'
import { withPlatformAdmin } from '@/lib/plataforma/admin'
import { createClinicasRepo } from '@/lib/plataforma/clinicasRepo'
import { SITUACOES, type Situacao } from '@/lib/plataforma/situacao'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  return withPlatformAdmin('clinicas GET', async ({ admin }) => {
    const p = new URL(req.url).searchParams
    const situacao = p.get('situacao') || undefined
    const plano = p.get('plano') || undefined
    if (situacao && !SITUACOES.includes(situacao as Situacao)) return { status: 422, body: { error: 'Situação inválida.' } }
    if (plano && !isUuid(plano)) return { status: 422, body: { error: 'Plano inválido.' } }
    const clinicas = await createClinicasRepo(admin).listarClinicas(
      { busca: p.get('busca')?.trim() || undefined, situacao: situacao as Situacao | undefined, planoId: plano },
      new Date(),
    )
    return { status: 200, body: { clinicas } }
  })
}
