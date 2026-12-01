import type { NextRequest } from 'next/server'
import { AsaasAssinaturaError } from '@/lib/assinatura/asaas'
import {
  ativarCobranca, atualizarDoAsaas, mudarVencimento, trocarValor, type Quem, type ResultadoCobranca,
} from '@/lib/assinatura/cobranca'
import { createCobrancaDeps } from '@/lib/assinatura/repo'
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

const falhaCobranca = (r: Exclude<ResultadoCobranca, { ok: true }>) => ({ status: r.status, body: { error: r.error } })

/** Situações que o plano gratuito libera (sem cobrança, nada a esperar); suspensão manual nunca. */
function liberaComPlanoGratuito(c: { status: Situacao; manual_suspension: boolean }): boolean {
  return c.status === 'em_teste' || c.status === 'atrasada' || (c.status === 'suspensa' && !c.manual_suspension)
}

/**
 * Uma ação por chamada. Nenhuma devolve a clínica a em_teste nem limpa plan_id/trial_ends_at.
 * Ordem: grava, audita (lança → 500, a escrita já foi feita) e registra o evento.
 * Com assinatura no Asaas, plano, teste e cancelamento falam com o Asaas ANTES de gravar: erro lá → nada muda aqui.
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
    const deps = createCobrancaDeps(admin)
    const quem: Quem = { adminUserId: userId, nome }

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
        const gratuito = plano.price_cents <= 0
        if (clinica.asaas_subscription_id) {
          // valor novo no Asaas antes do plano no banco; plano gratuito encerra a assinatura
          const r = await trocarValor(deps, id, plano.price_cents, quem)
          if (!r.ok) return falhaCobranca(r)
        }
        try {
          await gravar({ plan_id: plano.id }, 'clinica.plano', 'plano', { de: clinica.plans?.name ?? null, para: plano.name })
        } catch (e) {
          if (gratuito && clinica.asaas_subscription_id) {
            console.error(`[admin/clinicas] assinatura encerrada no Asaas, mas a troca para o plano gratuito falhou: a clínica ${id} está sem assinatura agora.`)
          }
          throw e
        }
        if (gratuito && liberaComPlanoGratuito(clinica)) return situacao('ativa', {})
        return { status: 200, body: { ok: true } }
      }
      case 'teste': {
        if (clinica.status !== 'em_teste') return { status: 409, body: { error: 'A clínica não está em teste.' } }
        const ate = corpo.ate
        if (!dataValida(ate)) return { status: 422, body: { error: 'Data inválida.' } }
        if (ate < hojeSaoPaulo(agora)) return { status: 422, body: { error: 'A data não pode ser anterior a hoje.' } }
        if (clinica.asaas_subscription_id) {
          // o primeiro vencimento acompanha o fim do teste
          const r = await mudarVencimento(deps, id, ate)
          if (!r.ok) return falhaCobranca(r)
        }
        return gravar({ trial_ends_at: ate }, 'clinica.teste', 'teste', { de: clinica.trial_ends_at, para: ate })
      }
      case 'suspender':
        if (clinica.status === 'cancelada') return { status: 409, body: { error: 'A clínica está cancelada.' } }
        return situacao('suspensa', { manual_suspension: true })
      case 'reativar':
        if (clinica.status === 'ativa') return { status: 409, body: { error: 'A clínica já está ativa.' } }
        // Teste vencido se resolve estendendo o teste; "reativar" passaria a clínica a ativa sem plano pago.
        if (clinica.status === 'em_teste') return { status: 409, body: { error: 'Clínica em teste: use Estender teste.' } }
        return situacao('ativa', {
          manual_suspension: false, cancelled_at: null, delete_after: null,
          // cancelamento pedido pela clínica não vale mais; sem isto "Gerar assinatura" seria recusado
          ...(clinica.status === 'cancelada' && { cancel_at: null }),
        })
      case 'cancelar': {
        if (clinica.status === 'cancelada') return { status: 409, body: { error: 'A clínica já está cancelada.' } }
        // cancelamento pelo Admin é sempre na hora; a assinatura sai do Asaas antes (já removida é aceito)
        const assinaturaId = clinica.asaas_subscription_id
        if (assinaturaId) {
          try {
            await deps.asaas().removerAssinatura(assinaturaId)
          } catch (e) {
            if (!(e instanceof AsaasAssinaturaError)) throw e
            if (e.kind !== 'not_found') {
              return { status: 502, body: { error: e.detail ? `Asaas: ${e.detail}` : 'Não foi possível falar com o Asaas. Tente de novo.' } }
            }
          }
        }
        const r = await situacao('cancelada', {
          cancelled_at: agora.toISOString(),
          delete_after: somaDias(hojeSaoPaulo(agora), DIAS_PARA_APAGAR),
          ...(assinaturaId && { asaas_subscription_id: null }),
        })
        // o Asaas apaga as em aberto junto com a assinatura; as pagas nunca são marcadas
        if (assinaturaId) await deps.marcarAusentesExcluidas(id, assinaturaId, [])
        return r
      }
      case 'assinatura': {
        const vencimento = corpo.vencimento
        if (!dataValida(vencimento)) return { status: 422, body: { error: 'Data inválida.' } }
        if (vencimento < hojeSaoPaulo(agora)) return { status: 422, body: { error: 'A data não pode ser anterior a hoje.' } }
        const r = await ativarCobranca(deps, id, { vencimento }, quem, agora)
        if (!r.ok) return falhaCobranca(r)
        await registrarAuditoria(admin, { adminUserId: userId, clinicId: id, acao: 'cobranca.assinatura', detalhes: { vencimento } })
        return { status: 200, body: { ok: true } }
      }
      case 'atualizar': {
        const r = await atualizarDoAsaas(deps, id, agora, quem)
        if (!r.ok) return falhaCobranca(r)
        await registrarAuditoria(admin, { adminUserId: userId, clinicId: id, acao: 'cobranca.atualizar' })
        return { status: 200, body: { ok: true } }
      }
      default:
        return { status: 422, body: { error: 'Ação inválida.' } }
    }
  })
}
