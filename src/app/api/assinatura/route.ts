import { withClinic } from '@/lib/ia/rotas'
import { createCobrancaDeps } from '@/lib/assinatura/repo'
import { FORMAS, cobrancaEmAberto, linkSeguro, type FormaPagamento } from '@/lib/assinatura/regras'
import { trocarForma } from '@/lib/assinatura/cobranca'
import { quemDaSessao } from '@/lib/assinatura/quem'

export const dynamic = 'force-dynamic'

// `{ dono: true }` sem `nivel: 'write'` de propósito: o Dono de uma clínica suspensa precisa ver a fatura, pagar e trocar a forma.

/** Situação da assinatura para o Dono: plano, forma, fatura em aberto e as 12 cobranças mais recentes. */
export async function GET() {
  return withClinic('assinatura.ver', { dono: true }, async ({ clinicId, admin }) => {
    const deps = createCobrancaDeps(admin)
    const c = await deps.carregar(clinicId)
    if (!c) return { status: 404, body: { error: 'Clínica não encontrada.' } }
    const vivas = (await deps.cobrancas(clinicId, c.assinaturaId)).filter((x) => !x.excluida)
    const aberta = cobrancaEmAberto(vivas)
    const recentes = [...vivas].sort((a, b) => (a.vencimento < b.vencimento ? 1 : a.vencimento > b.vencimento ? -1 : 0)).slice(0, 12)
    return {
      status: 200,
      body: {
        plano: c.plano ? { nome: c.plano.nome, precoCentavos: c.plano.precoCentavos } : null,
        situacao: c.status,
        manualSuspension: c.manualSuspension,
        trialEndsAt: c.trialEndsAt,
        forma: c.forma,
        cancelaEm: c.cancelAt,
        emAberto: aberta
          ? { vencimento: aberta.vencimento, valorCentavos: aberta.valorCentavos, link: linkSeguro(aberta.link) }
          : null,
        cobrancas: recentes.map((x) => ({
          vencimento: x.vencimento, valorCentavos: x.valorCentavos, status: x.status, link: linkSeguro(x.link),
        })),
      },
    }
  })
}

/** Troca a forma de pagamento (cartão ou Pix/boleto). */
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => null)) as { forma?: unknown } | null
  return withClinic('assinatura.forma', { dono: true }, async ({ clinicId, admin, acesso }) => {
    const forma = body?.forma
    if (typeof forma !== 'string' || !FORMAS.includes(forma as FormaPagamento)) {
      return { status: 422, body: { error: 'Forma de pagamento inválida.' } }
    }
    // em sessão de suporte quem troca é o Admin: fica no evento e na auditoria
    const quem = await quemDaSessao(admin, acesso)
    const r = await trocarForma(createCobrancaDeps(admin), clinicId, forma as FormaPagamento, quem, new Date())
    return r.ok ? { status: 200, body: { ok: true } } : { status: r.status, body: { error: r.error } }
  })
}
