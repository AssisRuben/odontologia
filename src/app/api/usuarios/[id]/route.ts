import type { NextRequest } from 'next/server'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { createUsuariosRepo, MSG, tratar } from '@/lib/usuarios/repo'
import { registrarEvento } from '@/lib/plataforma/eventos'
import { validarEdicaoUsuario } from '@/lib/usuarios/validar'

export const dynamic = 'force-dynamic'

export async function PATCH(req: NextRequest, ctx: RouteContext<'/api/usuarios/[id]'>) {
  const { id } = await ctx.params
  return withClinic('usuarios PATCH', { dono: true, nivel: 'write' }, async ({ clinicId, userId, admin, acesso }) =>
    tratar(async () => {
      if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
      const v = validarEdicaoUsuario(await req.json().catch(() => null))
      if (!v.ok) return { status: 422, body: { error: v.error } }
      const { cargoId, ativo, profissionalId } = v.input
      const repo = createUsuariosRepo(admin)

      const atual = await repo.vinculo(clinicId, id)
      if (!atual) return { status: 404, body: { error: 'Usuário não encontrado.' } }
      if (atual.user_id === userId && ((cargoId !== undefined && cargoId !== atual.role_id) || ativo === false)) {
        return { status: 422, body: { error: MSG.PROPRIO } }
      }
      if (cargoId !== undefined && !(await repo.cargo(clinicId, cargoId))) {
        return { status: 404, body: { error: 'Cargo não encontrado.' } }
      }
      const trocaProfissional = profissionalId !== undefined && profissionalId !== atual.professional_id
      if (trocaProfissional && profissionalId) {
        if (!(await repo.profissional(clinicId, profissionalId))) {
          return { status: 404, body: { error: 'Profissional não encontrado.' } }
        }
        const ligado = await repo.vinculoDoProfissional(clinicId, profissionalId)
        if (ligado && ligado.id !== atual.id) return { status: 409, body: { error: MSG.PROF_LIGADO } }
      }

      const patch = {
        ...(cargoId !== undefined && { role_id: cargoId }),
        ...(ativo !== undefined && { active: ativo }),
        ...(trocaProfissional && { professional_id: profissionalId }),
      }
      if (Object.keys(patch).length > 0) await repo.atualizarVinculo(clinicId, id, patch)
      if (trocaProfissional) {
        if (atual.professional_id) await repo.soltarProfissional(clinicId, atual.professional_id, atual.user_id)
        if (profissionalId) await repo.ligarProfissional(clinicId, profissionalId, atual.user_id)
      }
      await registrarEvento(admin, {
        clinicId, tipo: 'usuario_alterado', quemUserId: acesso.userId, quemNome: acesso.professionalName ?? acesso.roleName,
        detalhe: {
          vinculoId: id, nome: atual.name,
          ...(cargoId !== undefined && { cargoId }),
          ...(ativo !== undefined && { ativo }),
          ...(trocaProfissional && { profissionalId }),
        },
      })
      return { status: 200, body: { ok: true } }
    }),
  )
}
