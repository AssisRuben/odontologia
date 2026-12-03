import { withPlatformAdmin } from '@/lib/plataforma/admin'
import { criarDepsSuporte, sairDeSuporte } from '@/lib/plataforma/suporte'

export const dynamic = 'force-dynamic'

export async function POST() {
  return withPlatformAdmin('suporte/sair POST', async ({ admin, userId, nome }) => {
    await sairDeSuporte(criarDepsSuporte(admin, userId, nome), userId, new Date())
    return { status: 200, body: { redirect: '/admin' } }
  })
}
