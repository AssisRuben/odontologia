import { clinicaBloqueada } from '@/lib/plataforma/situacao'
import { TOKEN_RE } from '@/lib/orcamentos/links'
import {
  TEXTO_BLOQUEADO, TEXTO_DATA_ERRADA, TEXTO_DATA_FORMATO, TEXTO_ESPERA, TEXTO_INDISPONIVEL,
  parseDataNascimento, situacaoDoLink,
} from './acesso'
import { SESSAO_DIAS, assinarSessao, lerSessao } from './sessao'
import type { LinkPortal, PortalDeps } from './repo'

export type SessaoPortal = {
  linkId: string
  clinicId: string
  patientId: string
  primeiroNome: string
  clinica: LinkPortal['clinic']
  somenteLeitura: boolean
}

export type AberturaPortal =
  | { kind: 'sessao'; sessao: SessaoPortal }
  | { kind: 'acesso'; primeiroNome: string; clinica: string; aviso: string | null }
  | { kind: 'indisponivel'; texto: string }

const INDISPONIVEL: AberturaPortal = { kind: 'indisponivel', texto: TEXTO_INDISPONIVEL }

/** Segredo ausente ou com menos de 32 caracteres conta como não configurado. */
export function segredoValido(s: string | undefined): s is string {
  return typeof s === 'string' && s.length >= 32
}

export function linkUsavel(l: LinkPortal | null, agora: Date): l is LinkPortal {
  return !!l && situacaoDoLink(l, agora) !== 'revogado' && l.clinic.portal_config.enabled && l.clinic.modulo_liberado
}

export async function abrirSessao(
  token: string,
  cookie: string | undefined,
  agora: Date,
  deps: PortalDeps,
  segredo: string | undefined,
): Promise<AberturaPortal> {
  if (!segredoValido(segredo) || !TOKEN_RE.test(token)) return INDISPONIVEL
  const link = await deps.buscarLink(token)
  if (!linkUsavel(link, agora)) return INDISPONIVEL

  const sit = situacaoDoLink(link, agora)
  // Link travado (blocked_at) não abre sessão nem com cookie válido; a espera de 15 min não derruba o paciente.
  const s = sit === 'bloqueado' ? null : lerSessao(cookie, segredo, agora)
  if (s && s.l === link.id && s.v === link.session_version) {
    return {
      kind: 'sessao',
      sessao: {
        linkId: link.id,
        clinicId: link.clinic_id,
        patientId: link.patient_id,
        primeiroNome: link.patient_first_name,
        clinica: link.clinic,
        somenteLeitura: clinicaBloqueada({ status: link.clinic.status, trialEndsAt: link.clinic.trial_ends_at }, agora),
      },
    }
  }

  return {
    kind: 'acesso',
    primeiroNome: link.patient_first_name,
    clinica: link.clinic.name,
    aviso: sit === 'espera' ? TEXTO_ESPERA : sit === 'bloqueado' ? TEXTO_BLOQUEADO : null,
  }
}

export type ResultadoEntrar =
  | { status: 200; cookie: string }
  | { status: 401 | 403 | 422 | 404; error: string }

export async function entrar(
  token: string,
  dataDigitada: string,
  agora: Date,
  deps: PortalDeps,
  segredo: string,
): Promise<ResultadoEntrar> {
  const indisponivel = { status: 404 as const, error: TEXTO_INDISPONIVEL }
  if (!segredoValido(segredo) || !TOKEN_RE.test(token)) return indisponivel
  const link = await deps.buscarLink(token)
  if (!linkUsavel(link, agora)) return indisponivel

  // Trava antes de qualquer comparação: espera/bloqueio não aceitam nem acerto nem erro.
  const sit = situacaoDoLink(link, agora)
  if (sit === 'espera') return { status: 403, error: TEXTO_ESPERA }
  if (sit === 'bloqueado') return { status: 403, error: TEXTO_BLOQUEADO }

  const data = parseDataNascimento(dataDigitada, agora)
  if (!data) return { status: 422, error: TEXTO_DATA_FORMATO }
  if (!link.birthdate) return { status: 403, error: TEXTO_INDISPONIVEL }

  const base = { clinic_id: link.clinic_id, patient_id: link.patient_id, link_id: link.id }
  if (data !== link.birthdate) {
    const r = await deps.registrarErro(link.id, agora)
    await deps.registrarEvento({ ...base, kind: 'acesso_erro' })
    if (r === 'ok') return { status: 401, error: TEXTO_DATA_ERRADA }
    await deps.registrarEvento({ ...base, kind: 'travado' })
    return { status: 403, error: r === 'bloqueado' ? TEXTO_BLOQUEADO : TEXTO_ESPERA }
  }

  // O banco decide de forma atômica: se o link travou no meio do caminho, não há sessão.
  const a = await deps.registrarAcerto(link.id, agora)
  if (a !== 'ok') return { status: 403, error: a === 'bloqueado' ? TEXTO_BLOQUEADO : TEXTO_ESPERA }
  await deps.registrarEvento({ ...base, kind: 'acesso_ok' })
  const e = agora.getTime() + SESSAO_DIAS * 86_400_000
  return { status: 200, cookie: assinarSessao({ l: link.id, v: link.session_version, e }, segredo) }
}
