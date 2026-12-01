import type { NextRequest } from 'next/server'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { createUsuariosRepo, MSG, tratar } from '@/lib/usuarios/repo'
import { registrarEvento } from '@/lib/plataforma/eventos'
import { validarCargo } from '@/lib/usuarios/validar'

export const dynamic = 'force-dynamic'

export async function PATCH(req: NextRequest, ctx: RouteContext<'/api/cargos/[id]'>) {
  const { id } = await ctx.params
  return withClinic('cargos PATCH', { dono: true, nivel: 'write' }, async ({ clinicId, admin, acesso }) =>
    tratar(async () => {
      if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
      const repo = createUsuariosRepo(admin)
      const cargo = await repo.cargo(clinicId, id)
      if (!cargo) return { status: 404, body: { error: 'Cargo não encontrado.' } }
      if (cargo.is_owner) return { status: 422, body: { error: MSG.CARGO_DONO } }
      const v = validarCargo(await req.json().catch(() => null), { parcial: true })
      if (!v.ok) return { status: 422, body: { error: v.error } }
      await repo.atualizarCargo(clinicId, id, {
        ...(v.input.nome !== undefined && { name: v.input.nome }),
        ...(v.input.permissoes !== undefined && { permissions: v.input.permissoes }),
      })
      await registrarEvento(admin, {
        clinicId, tipo: 'cargo_alterado', quemUserId: acesso.userId, quemNome: acesso.professionalName ?? acesso.roleName,
        detalhe: {
          cargoId: id, nome: v.input.nome ?? cargo.name,
          ...(v.input.permissoes !== undefined && { permissoesAlteradas: true }),
        },
      })
      return { status: 200, body: { ok: true } }
    }),
  )
}

export async function DELETE(_req: NextRequest, ctx: RouteContext<'/api/cargos/[id]'>) {
  const { id } = await ctx.params
  return withClinic('cargos DELETE', { dono: true, nivel: 'write' }, async ({ clinicId, admin, acesso }) =>
    tratar(async () => {
      if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
      const repo = createUsuariosRepo(admin)
      const cargo = await repo.cargo(clinicId, id)
      if (!cargo) return { status: 404, body: { error: 'Cargo não encontrado.' } }
      if (cargo.is_owner) return { status: 422, body: { error: MSG.CARGO_DONO } }
      if (await repo.cargoTemUsuarios(clinicId, id)) return { status: 409, body: { error: MSG.CARGO_EM_USO } }
      await repo.apagarCargo(clinicId, id)
      await registrarEvento(admin, {
        clinicId, tipo: 'cargo_apagado', quemUserId: acesso.userId, quemNome: acesso.professionalName ?? acesso.roleName,
        detalhe: { cargoId: id, nome: cargo.name },
      })
      return { status: 200, body: { ok: true } }
    }),
  )
}
