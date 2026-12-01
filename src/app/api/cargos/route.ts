import type { NextRequest } from 'next/server'
import { withClinic } from '@/lib/ia/rotas'
import { MODULOS, type Permissoes } from '@/lib/acesso/modulos'
import { PERMISSOES_DONO } from '@/lib/acesso/cargosProntos'
import { createUsuariosRepo, tratar } from '@/lib/usuarios/repo'
import { registrarEvento } from '@/lib/plataforma/eventos'
import { validarCargo } from '@/lib/usuarios/validar'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withClinic('cargos GET', { dono: true }, async ({ clinicId, admin }) => {
    const repo = createUsuariosRepo(admin)
    const [cargos, vinculos] = await Promise.all([repo.cargos(clinicId), repo.vinculos(clinicId)])
    const usuarios = new Map<string, number>()
    for (const v of vinculos) usuarios.set(v.role_id, (usuarios.get(v.role_id) ?? 0) + 1)
    return {
      status: 200,
      body: {
        cargos: cargos.map((c) => {
          const permissoes = {} as Permissoes
          for (const m of MODULOS) permissoes[m] = c.is_owner ? PERMISSOES_DONO[m] : (c.permissions?.[m] ?? 'none')
          return { id: c.id, nome: c.name, ehDono: c.is_owner, permissoes, usuarios: usuarios.get(c.id) ?? 0 }
        }),
      },
    }
  })
}

export async function POST(req: NextRequest) {
  return withClinic('cargos POST', { dono: true, nivel: 'write' }, async ({ clinicId, admin, acesso }) =>
    tratar(async () => {
      const v = validarCargo(await req.json().catch(() => null))
      if (!v.ok) return { status: 422, body: { error: v.error } }
      const id = await createUsuariosRepo(admin).criarCargo(clinicId, v.input.nome!, v.input.permissoes!)
      await registrarEvento(admin, {
        clinicId, tipo: 'cargo_criado', quemUserId: acesso.userId, quemNome: acesso.professionalName ?? acesso.roleName,
        detalhe: { cargoId: id, nome: v.input.nome },
      })
      return { status: 201, body: { id } }
    }),
  )
}
