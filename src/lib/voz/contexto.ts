// Contexto que a máquina do Ok Dental recebe a cada evento, e as rotas que os efeitos `abrir` navegam. Puro.

import { isUuid } from '@/lib/ia/uuid'
import type { AlvoVoz, PendenciasVoz } from '@/store/vozStore'
import type { ContextoVoz, DentistaVoz, EfeitoVoz, PacienteVoz } from './maquina'
import { pendenciaDeRetorno } from './pendencias'

/** Idade em anos completos na data local de `hoje`; null sem data válida (ou data futura). */
export function idadeDe(birthdate: string | null | undefined, hoje: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthdate ?? '')
  if (!m) return null
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(y, mes - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mes - 1 || dt.getDate() !== d) return null
  let idade = hoje.getFullYear() - y
  if (hoje.getMonth() + 1 < mes || (hoje.getMonth() + 1 === mes && hoje.getDate() < d)) idade--
  return idade < 0 ? null : idade
}

/** Id do paciente quando a rota é a ficha `/pacientes/<id>`; senão null. */
export function pacienteDaRota(pathname: string | null): string | null {
  const m = /^\/pacientes\/([^/]+)\/?$/.exec(pathname ?? '')
  return m && isUuid(m[1]) ? m[1] : null
}

export type EntradaContexto = {
  agora: number
  alvo: AlvoVoz | null
  pacienteNaTela: PacienteVoz | null
  professionalId: string | null
  professionalName: string | null
  dentistas: DentistaVoz[]
  pendencias: PendenciasVoz[]
}

export function montarContexto(e: EntradaContexto): ContextoVoz {
  const a = e.alvo
  const doUsuario = e.professionalId
    ? e.professionalName
      ? { id: e.professionalId, nome: e.professionalName }
      : (e.dentistas.find((d) => d.id === e.professionalId) ?? null)
    : null
  const pend = pendenciaDeRetorno(e.pendencias, e.pacienteNaTela?.id ?? null)
  const r = pend?.retorno
  return {
    agora: e.agora,
    tela: a ? { tipo: a.tipo, pacienteId: a.pacienteId, sujo: a.sujo(), precisaOrganizar: a.precisaOrganizar() } : null,
    pacienteNaTela: e.pacienteNaTela,
    dentistaDoUsuario: doUsuario,
    dentistas: e.dentistas,
    pendenciaRetorno: r && pend
      ? { paciente: { id: pend.pacienteId, nome: pend.pacienteNome, idade: null }, dataAlvo: r.data, dentistaId: r.professionalId, motivo: r.motivo }
      : null,
  }
}

/** Rota que o efeito `abrir` navega (parâmetros `voz`, `modelo`, `prof` são lidos pela ficha do paciente). */
export function urlDoAbrir(e: Extract<EfeitoVoz, { tipo: 'abrir' }>): string {
  const base = `/pacientes/${e.paciente.id}`
  const q = new URLSearchParams()
  if (e.destino === 'anamnese') {
    q.set('aba', 'anamneses')
    q.set('voz', 'anamnese')
    if (e.modelo) q.set('modelo', e.modelo)
  } else if (e.destino === 'evolucao') {
    q.set('aba', 'evolucoes')
    q.set('voz', 'evolucao')
    if (e.dentistaId) q.set('prof', e.dentistaId)
  }
  const s = q.toString()
  return s ? `${base}?${s}` : base
}
