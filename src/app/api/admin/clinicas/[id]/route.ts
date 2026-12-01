import type { NextRequest } from 'next/server'
import { isUuid } from '@/lib/ia/uuid'
import { registrarAuditoria, withPlatformAdmin } from '@/lib/plataforma/admin'
import { createClinicasRepo } from '@/lib/plataforma/clinicasRepo'
import { registrarEvento } from '@/lib/plataforma/eventos'
import { hojeSaoPaulo, type Situacao } from '@/lib/plataforma/situacao'

export const dynamic = 'force-dynamic'

const NAO_ENCONTRADA = { status: 404, body: { error: 'Clínica não encontrada.' } }
const DIAS_PARA_APAGAR = 90

export async function GET(_req: NextRequest, ctx: RouteContext<'/api/admin/clinicas/[id]'>) {
  const { id } = await ctx.params
  return withPlatformAdmin('clinicas/[id] GET', async ({ admin }) => {
    if (!isUuid(id)) return NAO_ENCONTRADA
    const ficha = await createClinicasRepo(admin).ficha(id, new Date())
    return ficha ? { status: 200, body: ficha } : NAO_ENCONTRADA
  })
}

/** 'YYYY-MM-DD' somada de n dias (calendário, sem fuso). */
function somaDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function dataValida(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/**
 * Uma ação por chamada. Nenhuma devolve a clínica a em_teste nem limpa plan_id/trial_ends_at.
 * Ordem: grava, audita (lança → 500, a escrita já foi feita) e registra o evento.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<'/api/admin/clinicas/[id]'>) {
  const { id } = await ctx.params
  return withPlatformAdmin('clinicas/[id] PATCH', async ({ admin, userId, nome }) => {
    if (!isUuid(id)) return NAO_ENCONTRADA
    const repo = createClinicasRepo(admin)
    const clinica = await repo.estado(id)
    if (!clinica) return NAO_ENCONTRADA
    const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null
    const agora = new Date()

    async function gravar(colunas: Record<string, unknown>, auditoria: string, tipo: 'plano' | 'situacao' | 'teste', detalhe: Record<string, unknown>) {
      await repo.atualizar(id, colunas)
      await registrarAuditoria(admin, { adminUserId: userId, clinicId: id, acao: auditoria, detalhes: detalhe })
      await registrarEvento(admin, { clinicId: id, tipo, quemUserId: userId, quemNome: nome, detalhe })
      return { status: 200, body: { ok: true } }
    }
    const situacao = (para: Situacao, colunas: Record<string, unknown>) =>
      gravar({ status: para, ...colunas }, 'clinica.situacao', 'situacao', { de: clinica.status, para })

    switch (corpo?.acao) {
      case 'plano': {
        if (!isUuid(corpo.planoId)) return { status: 422, body: { error: 'Plano inválido.' } }
        const plano = await repo.plano(corpo.planoId)
        if (!plano) return { status: 422, body: { error: 'Plano não encontrado.' } }
        if (!plano.active) return { status: 422, body: { error: 'Plano desativado.' } }
        return gravar({ plan_id: plano.id }, 'clinica.plano', 'plano', { de: clinica.plans?.name ?? null, para: plano.name })
      }
      case 'teste': {
        if (clinica.status !== 'em_teste') return { status: 409, body: { error: 'A clínica não está em teste.' } }
        const ate = corpo.ate
        if (!dataValida(ate)) return { status: 422, body: { error: 'Data inválida.' } }
        if (ate < hojeSaoPaulo(agora)) return { status: 422, body: { error: 'A data não pode ser anterior a hoje.' } }
        return gravar({ trial_ends_at: ate }, 'clinica.teste', 'teste', { de: clinica.trial_ends_at, para: ate })
      }
      case 'suspender':
        if (clinica.status === 'cancelada') return { status: 409, body: { error: 'A clínica está cancelada.' } }
        return situacao('suspensa', { manual_suspension: true })
      case 'reativar':
        if (clinica.status === 'ativa') return { status: 409, body: { error: 'A clínica já está ativa.' } }
        // Teste vencido se resolve estendendo o teste; "reativar" passaria a clínica a ativa sem plano pago.
        if (clinica.status === 'em_teste') return { status: 409, body: { error: 'Clínica em teste: use Estender teste.' } }
        return situacao('ativa', { manual_suspension: false, cancelled_at: null, delete_after: null })
      case 'cancelar':
        if (clinica.status === 'cancelada') return { status: 409, body: { error: 'A clínica já está cancelada.' } }
        return situacao('cancelada', {
          cancelled_at: agora.toISOString(),
          delete_after: somaDias(hojeSaoPaulo(agora), DIAS_PARA_APAGAR),
        })
      default:
        return { status: 422, body: { error: 'Ação inválida.' } }
    }
  })
}
