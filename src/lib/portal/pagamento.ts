import { abrirSessao } from './contexto'
import type { PortalDeps } from './repo'

export type ResultadoPagamento = { status: 302; url: string } | { status: 404 }

/** Confere que a parcela é do paciente da sessão, registra a abertura e devolve o endereço da fatura. */
export async function resolverPagamento(
  token: string,
  parcelaId: string,
  cookie: string | undefined,
  agora: Date,
  deps: PortalDeps,
  segredo: string | undefined,
): Promise<ResultadoPagamento> {
  const r = await abrirSessao(token, cookie, agora, deps, segredo)
  if (r.kind !== 'sessao') return { status: 404 }
  const { sessao } = r
  const parcelas = await deps.parcelas(sessao.clinicId, sessao.patientId)
  const parcela = parcelas.find((p) => p.id === parcelaId)
  if (!parcela?.invoice_url || parcela.status === 'paid' || !parcela.invoice_url.startsWith('https://')) return { status: 404 }
  await deps.registrarEvento({
    clinic_id: sessao.clinicId, patient_id: sessao.patientId, link_id: sessao.linkId, kind: 'abriu_pagamento',
  })
  return { status: 302, url: parcela.invoice_url }
}
