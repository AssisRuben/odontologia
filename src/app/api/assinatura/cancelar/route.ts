import { withClinic } from '@/lib/ia/rotas'
import { createCobrancaDeps } from '@/lib/assinatura/repo'
import { cancelarAssinatura } from '@/lib/assinatura/cobranca'
import { quemDaSessao } from '@/lib/assinatura/quem'

/** O Dono cancela a assinatura; sem `nivel: 'write'` para a clínica suspensa também poder cancelar. */
export async function POST() {
  return withClinic('assinatura.cancelar', { dono: true }, async ({ clinicId, admin, acesso }) => {
    // em sessão de suporte quem cancela é o Admin: fica no evento e na auditoria
    const r = await cancelarAssinatura(createCobrancaDeps(admin), clinicId, await quemDaSessao(admin, acesso), new Date())
    return r.ok ? { status: 200, body: { ok: true, cancelaEm: r.cancelaEm ?? null } } : { status: r.status, body: { error: r.error } }
  })
}
