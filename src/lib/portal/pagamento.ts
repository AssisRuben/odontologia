import { abrirSessao } from './contexto'
import type { PortalDeps } from './repo'
import { hojeNoFuso, situacaoDe } from './visao'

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
  const situacao = parcela ? situacaoDe(parcela, hojeNoFuso(agora, sessao.clinica.timezone)) : null
  if (!parcela?.invoice_url || (situacao !== 'pendente' && situacao !== 'atrasada') || !parcela.invoice_url.startsWith('https://')) {
    return { status: 404 }
  }
  try {
    await deps.registrarEvento({
      clinic_id: sessao.clinicId, patient_id: sessao.patientId, link_id: sessao.linkId, kind: 'abriu_pagamento',
    })
  } catch (e) {
    // O registro é só estatística: se falhar, o paciente ainda consegue pagar.
    console.error('[portal/pagamento] evento não registrado:', (e as Error).message)
  }
  return { status: 302, url: parcela.invoice_url }
}
