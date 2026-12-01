import { withClinic } from '@/lib/ia/rotas'
import { createCobrancaDeps } from '@/lib/assinatura/repo'
import { cancelarAssinatura, type Quem } from '@/lib/assinatura/cobranca'

const CLINICA: Quem = { adminUserId: null, nome: null }

/** O Dono cancela a assinatura; sem `nivel: 'write'` para a clínica suspensa também poder cancelar. */
export async function POST() {
  return withClinic('assinatura.cancelar', { dono: true }, async ({ clinicId, admin }) => {
    const r = await cancelarAssinatura(createCobrancaDeps(admin), clinicId, CLINICA, new Date())
    return r.ok ? { status: 200, body: { ok: true, cancelaEm: r.cancelaEm ?? null } } : { status: r.status, body: { error: r.error } }
  })
}
