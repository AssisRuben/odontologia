import type { NextRequest } from 'next/server'
import { isUuid, withClinic } from '@/lib/ia/rotas'
import { createUsuariosRepo, destinoDefinirSenha, tratar } from '@/lib/usuarios/repo'

export const dynamic = 'force-dynamic'

export async function POST(_req: NextRequest, ctx: RouteContext<'/api/usuarios/[id]/reenviar'>) {
  const { id } = await ctx.params
  return withClinic('usuarios reenviar POST', { dono: true }, async ({ clinicId, admin }) =>
    tratar(async () => {
      if (!isUuid(id)) return { status: 422, body: { error: 'Identificador inválido.' } }
      const repo = createUsuariosRepo(admin)
      const v = await repo.vinculo(clinicId, id)
      if (!v) return { status: 404, body: { error: 'Usuário não encontrado.' } }
      const login = await repo.login(v.user_id)
      if (!login.convitePendente) return { status: 409, body: { error: 'Este usuário já entrou no sistema.' } }
      const redirectTo = destinoDefinirSenha()
      // Login já confirmado (ex.: conta existente ligada à clínica): o Supabase recusa o convite; vai o link de senha.
      if ((await repo.convidar(login.email, v.name ?? '', redirectTo)) === 'existe') {
        await repo.redefinirSenha(login.email, redirectTo)
      }
      return { status: 200, body: { ok: true } }
    }),
  )
}
