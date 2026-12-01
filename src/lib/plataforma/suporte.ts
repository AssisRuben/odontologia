import type { SupabaseClient } from '@supabase/supabase-js'
import { registrarAuditoria } from './admin'
import { registrarEvento } from './eventos'

const DUAS_HORAS_MS = 2 * 60 * 60 * 1000

export type SessaoNova = { adminId: string; clinicId: string; startedAt: string; expiresAt: string }
export type RegistroSuporte = { clinicId: string; acao: 'suporte.entrar' | 'suporte.sair'; detalhes: Record<string, unknown> }

export type SuporteDeps = {
  clinicaExiste(id: string): Promise<boolean>
  /** Marca ended_at nas sessões ainda abertas do admin e devolve as clínicas afetadas. */
  encerrarSessoesAtivas(adminId: string, quandoIso: string): Promise<{ clinicIds: string[] }>
  criarSessao(s: SessaoNova): Promise<string>
  /** Grava a auditoria (obrigatória) e o evento da clínica. */
  registrar(r: RegistroSuporte): Promise<void>
}

/** "Entrar como": encerra sessões anteriores, abre uma de 2 h e registra. */
export async function entrarComo(
  deps: SuporteDeps,
  adminId: string,
  clinicId: string,
  agora: Date,
): Promise<{ ok: true; sessionId: string } | { ok: false; status: 404 }> {
  if (!(await deps.clinicaExiste(clinicId))) return { ok: false, status: 404 }
  const inicio = agora.toISOString()
  const expira = new Date(agora.getTime() + DUAS_HORAS_MS).toISOString()
  const { clinicIds } = await deps.encerrarSessoesAtivas(adminId, inicio)
  for (const antiga of clinicIds) {
    await deps.registrar({ clinicId: antiga, acao: 'suporte.sair', detalhes: { motivo: 'troca de sessão' } })
  }
  const sessionId = await deps.criarSessao({ adminId, clinicId, startedAt: inicio, expiresAt: expira })
  await deps.registrar({ clinicId, acao: 'suporte.entrar', detalhes: { sessionId, expiresAt: expira } })
  return { ok: true, sessionId }
}

export async function sairDeSuporte(
  deps: Pick<SuporteDeps, 'encerrarSessoesAtivas' | 'registrar'>,
  adminId: string,
  agora: Date,
): Promise<void> {
  const { clinicIds } = await deps.encerrarSessoesAtivas(adminId, agora.toISOString())
  for (const clinicId of clinicIds) await deps.registrar({ clinicId, acao: 'suporte.sair', detalhes: {} })
}

/** Dependências reais (service role). `nome` é o do admin, usado na linha do tempo. */
export function criarDepsSuporte(admin: SupabaseClient, adminId: string, nome: string): SuporteDeps {
  return {
    async clinicaExiste(id) {
      const { data, error } = await admin.from('clinics').select('id').eq('id', id).maybeSingle()
      if (error) throw new Error(`clinicaExiste: ${error.message}`)
      return !!data
    },
    async encerrarSessoesAtivas(id, quandoIso) {
      const { data, error } = await admin
        .from('support_sessions')
        .update({ ended_at: quandoIso })
        .eq('admin_user_id', id)
        .is('ended_at', null)
        .select('clinic_id')
      if (error) throw new Error(`encerrarSessoesAtivas: ${error.message}`)
      return { clinicIds: ((data ?? []) as { clinic_id: string }[]).map((r) => r.clinic_id) }
    },
    async criarSessao(s) {
      const { data, error } = await admin
        .from('support_sessions')
        .insert({ admin_user_id: s.adminId, clinic_id: s.clinicId, started_at: s.startedAt, expires_at: s.expiresAt })
        .select('id')
        .single()
      if (error) throw new Error(`criarSessao: ${error.message}`)
      return (data as { id: string }).id
    },
    async registrar(r) {
      await registrarAuditoria(admin, { adminUserId: adminId, clinicId: r.clinicId, acao: r.acao, detalhes: r.detalhes })
      await registrarEvento(admin, {
        clinicId: r.clinicId,
        tipo: r.acao === 'suporte.entrar' ? 'suporte_entrada' : 'suporte_saida',
        quemUserId: adminId,
        quemNome: nome,
        detalhe: r.detalhes,
      })
    },
  }
}
