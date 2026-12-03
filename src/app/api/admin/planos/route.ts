import type { NextRequest } from 'next/server'
import { registrarAuditoria, withPlatformAdmin } from '@/lib/plataforma/admin'
import { createClinicasRepo } from '@/lib/plataforma/clinicasRepo'
import { validarPlano, type PlanoInput } from '@/lib/plataforma/planos'
import type { Modulo } from '@/lib/acesso/modulos'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withPlatformAdmin('planos GET', async ({ admin }) => {
    const planos = await createClinicasRepo(admin).planos()
    return {
      status: 200,
      body: {
        planos: planos.map((p) => ({
          id: p.id,
          nome: p.name,
          descricao: p.description ?? '',
          precoCentavos: p.price_cents,
          maxProfissionais: p.max_professionals,
          diasTeste: p.trial_days,
          modulos: p.modules as Modulo[],
          publico: p.public,
          ativo: p.active,
          ordem: p.sort_order,
          clinicas: p.clinicas,
        })),
      },
    }
  })
}

export async function POST(req: NextRequest) {
  return withPlatformAdmin('planos POST', async ({ admin, userId }) => {
    const v = validarPlano(await req.json().catch(() => null), {})
    if (!v.ok) return { status: 422, body: { error: v.error } }
    const r = await createClinicasRepo(admin).criarPlano(v.input as PlanoInput)
    if (r === 'repetido') return { status: 409, body: { error: 'Já existe um plano com esse nome.' } }
    await registrarAuditoria(admin, { adminUserId: userId, clinicId: null, acao: 'plano.criar', detalhes: { planoId: r.id, nome: v.input.nome } })
    return { status: 201, body: { id: r.id } }
  })
}
