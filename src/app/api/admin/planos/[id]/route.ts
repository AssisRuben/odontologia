import type { NextRequest } from 'next/server'
import { isUuid } from '@/lib/ia/uuid'
import { registrarAuditoria, withPlatformAdmin } from '@/lib/plataforma/admin'
import { createClinicasRepo } from '@/lib/plataforma/clinicasRepo'
import { validarPlano } from '@/lib/plataforma/planos'

export const dynamic = 'force-dynamic'

export async function PATCH(req: NextRequest, ctx: RouteContext<'/api/admin/planos/[id]'>) {
  const { id } = await ctx.params
  return withPlatformAdmin('planos PATCH', async ({ admin, userId }) => {
    if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
    const v = validarPlano(await req.json().catch(() => null), { parcial: true })
    if (!v.ok) return { status: 422, body: { error: v.error } }
    if (Object.keys(v.input).length === 0) return { status: 422, body: { error: 'Nada para alterar.' } }
    const r = await createClinicasRepo(admin).editarPlano(id, v.input)
    if (r === 'repetido') return { status: 409, body: { error: 'Já existe um plano com esse nome.' } }
    if (r === 'inexistente') return { status: 404, body: { error: 'Plano não encontrado.' } }
    await registrarAuditoria(admin, { adminUserId: userId, clinicId: null, acao: 'plano.editar', detalhes: { planoId: id, campos: Object.keys(v.input) } })
    return { status: 200, body: { ok: true } }
  })
}
