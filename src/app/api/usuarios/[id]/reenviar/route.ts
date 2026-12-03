import type { NextRequest } from 'next/server'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { createUsuariosRepo, destinoDefinirSenha, MSG, tratar } from '@/lib/usuarios/repo'

export const dynamic = 'force-dynamic'

/**
 * Manda o link para definir a senha a qualquer usuário da clínica, menos o próprio Dono logado.
 * Convite pendente: reenvia o convite. Já entrou (ou abriu o link sem definir senha): link de senha.
 */
export async function POST(_req: NextRequest, ctx: RouteContext<'/api/usuarios/[id]/reenviar'>) {
  const { id } = await ctx.params
  return withClinic('usuarios reenviar POST', { dono: true, nivel: 'write' }, async ({ clinicId, userId, admin }) =>
    tratar(async () => {
      if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
      const repo = createUsuariosRepo(admin)
      const v = await repo.vinculo(clinicId, id)
      if (!v) return { status: 404, body: { error: 'Usuário não encontrado.' } }
      if (v.user_id === userId) return { status: 422, body: { error: MSG.PROPRIO } }
      const login = await repo.login(v.user_id)
      const redirectTo = destinoDefinirSenha()
      // Login já confirmado: o Supabase recusa o convite (ou nem tentamos); vai o link de senha.
      if (!login.convitePendente || (await repo.convidar(login.email, v.name ?? '', redirectTo)) === 'existe') {
        await repo.redefinirSenha(login.email, redirectTo)
      }
      return { status: 200, body: { ok: true, email: login.email } }
    }),
  )
}
