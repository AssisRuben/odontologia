import type { NextRequest } from 'next/server'
import { withClinic } from '@/lib/ia/rotas'
import { createUsuariosRepo, destinoDefinirSenha, MSG, tratar, FalhaUsuarios } from '@/lib/usuarios/repo'
import { registrarEvento } from '@/lib/plataforma/eventos'
import { validarConvite } from '@/lib/usuarios/validar'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withClinic('usuarios GET', { dono: true }, async ({ clinicId, admin }) => {
    const repo = createUsuariosRepo(admin)
    const [vinculos, cargos, profissionais] = await Promise.all([
      repo.vinculos(clinicId),
      repo.cargos(clinicId),
      repo.profissionais(clinicId),
    ])
    const cargo = new Map(cargos.map((c) => [c.id, c]))
    const prof = new Map(profissionais.map((p) => [p.id, p.name]))
    const usuarios = await Promise.all(
      vinculos.map(async (v) => {
        const login = await repo.login(v.user_id)
        return {
          id: v.id,
          userId: v.user_id,
          nome: v.name ?? '',
          email: login.email,
          cargoId: v.role_id,
          cargoNome: cargo.get(v.role_id)?.name ?? '',
          ehDono: cargo.get(v.role_id)?.is_owner ?? false,
          ativo: v.active,
          profissionalId: v.professional_id,
          profissionalNome: v.professional_id ? (prof.get(v.professional_id) ?? null) : null,
          convitePendente: login.convitePendente,
        }
      }),
    )
    return { status: 200, body: { usuarios } }
  })
}

export async function POST(req: NextRequest) {
  return withClinic('usuarios POST', { dono: true, nivel: 'write' }, async ({ clinicId, userId, admin, acesso }) =>
    tratar(async () => {
      const v = validarConvite(await req.json().catch(() => null))
      if (!v.ok) return { status: 422, body: { error: v.error } }
      const { email, nome, cargoId, profissionalId } = v.input
      const repo = createUsuariosRepo(admin)

      const cargo = await repo.cargo(clinicId, cargoId)
      if (!cargo) return { status: 404, body: { error: 'Cargo não encontrado.' } }
      if (profissionalId) {
        if (!(await repo.profissional(clinicId, profissionalId))) {
          return { status: 404, body: { error: 'Profissional não encontrado.' } }
        }
        if (await repo.vinculoDoProfissional(clinicId, profissionalId)) {
          return { status: 409, body: { error: MSG.PROF_LIGADO } }
        }
      }

      let criado = false
      const vincular = async (userId: string, convidado: boolean) => {
        const id = await repo.criarVinculo({
          clinic_id: clinicId,
          user_id: userId,
          name: nome,
          role_id: cargoId,
          professional_id: profissionalId,
          invited_at: convidado ? new Date().toISOString() : null,
        })
        criado = true
        if (profissionalId) await repo.ligarProfissional(clinicId, profissionalId, userId)
        await registrarEvento(admin, {
          clinicId, tipo: 'usuario_convidado', quemUserId: acesso.userId, quemNome: acesso.professionalName ?? acesso.roleName,
          detalhe: { vinculoId: id, nome, email, cargoId, cargoNome: cargo.name, convidado },
        })
        return { status: 201, body: { id, convidado } }
      }

      // Login já existente com o e-mail (confirmado ou não).
      const existente = await repo.loginPorEmail(email)
      if (existente) {
        // Numa sessão de suporte o Admin é tratado como Dono: nunca ligar o login dele (nem de outro Admin) à clínica.
        const { data: ehAdmin, error: erroAdmin } = await admin.from('platform_admins').select('user_id').eq('user_id', existente.id).maybeSingle()
        if (erroAdmin) throw new FalhaUsuarios(500, erroAdmin.message)
        if (existente.id === userId || ehAdmin) return { status: 422, body: { error: 'Este e-mail não pode ser convidado.' } }
        const outro = await repo.vinculoDoLogin(existente.id)
        if (outro) return { status: 409, body: { error: outro.clinic_id === clinicId ? MSG.JA_DESTA : MSG.JA_OUTRA } }
        if (existente.confirmed) return vincular(existente.id, false)
      }

      const redirectTo = destinoDefinirSenha()
      // Pré-cadastro não confirmado e sem clínica: pode ser de outra pessoa; some e o convite vai do zero.
      if (existente) await repo.apagarLogin(existente.id)
      const convite = await repo.convidar(email, nome, redirectTo)
      if (convite === 'existe') throw new FalhaUsuarios(409, MSG.JA_OUTRA)
      try {
        return await vincular(convite.userId, true)
      } catch (e) {
        // Desfaz o convite: apaga o login (e, em cascata, o vínculo recém-criado). Se o vínculo nem foi
        // criado, só apaga quando o login não tem vínculo nenhum (num convite simultâneo, o Supabase
        // devolve o mesmo login, que pode já estar ligado pela outra requisição).
        const apagar = criado || (await repo.vinculoDoLogin(convite.userId).then((v) => !v, () => false))
        if (apagar) {
          await repo.apagarLogin(convite.userId).catch((x: { message?: string }) =>
            console.error('[usuarios] falha ao apagar login convidado sem vínculo:', x?.message),
          )
        }
        throw e
      }
    }),
  )
}
