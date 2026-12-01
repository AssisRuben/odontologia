// Leitura e escrita de planos e clínicas pelo Admin da plataforma (service role).
// Nada de dado de paciente passa por aqui.

import type { SupabaseClient } from '@supabase/supabase-js'
import { clinicaBloqueada, hojeSaoPaulo, type Situacao } from './situacao'
import type { PlanoInput } from './planos'

function falha(contexto: string, error: { message: string } | null): void {
  if (error) throw new Error(`${contexto}: ${error.message}`)
}

export type PlanoLinha = {
  id: string
  name: string
  description: string | null
  price_cents: number
  max_professionals: number | null
  trial_days: number
  modules: string[]
  public: boolean
  active: boolean
  sort_order: number
}

type PlanoEmbutido = { id: string; name: string; max_professionals: number | null } | null

type ClinicaLinha = {
  id: string
  name: string
  created_at: string
  status: Situacao
  trial_ends_at: string | null
  delete_after: string | null
  plan_id: string | null
  plans: PlanoEmbutido
}

export type ClinicaLista = {
  id: string
  nome: string
  plano: { id: string; nome: string } | null
  situacao: Situacao
  bloqueada: boolean
  trialEndsAt: string | null
  profissionais: number
  maxProfissionais: number | null
  criadaEm: string
  deleteAfter: string | null
}

export type EstadoClinica = {
  id: string
  status: Situacao
  trial_ends_at: string | null
  plan_id: string | null
  plans: { name: string } | null
}

function colunasDoPlano(p: Partial<PlanoInput>): Record<string, unknown> {
  return {
    ...(p.nome !== undefined && { name: p.nome }),
    ...(p.descricao !== undefined && { description: p.descricao }),
    ...(p.precoCentavos !== undefined && { price_cents: p.precoCentavos }),
    ...(p.maxProfissionais !== undefined && { max_professionals: p.maxProfissionais }),
    ...(p.diasTeste !== undefined && { trial_days: p.diasTeste }),
    ...(p.modulos !== undefined && { modules: p.modulos }),
    ...(p.publico !== undefined && { public: p.publico }),
    ...(p.ativo !== undefined && { active: p.ativo }),
    ...(p.ordem !== undefined && { sort_order: p.ordem }),
  }
}

export function createClinicasRepo(admin: SupabaseClient) {
  return {
    // ── Planos ─────────────────────────────────────────────
    async planos(): Promise<(PlanoLinha & { clinicas: number })[]> {
      const { data, error } = await admin
        .from('plans')
        .select('id, name, description, price_cents, max_professionals, trial_days, modules, public, active, sort_order')
        .order('sort_order')
        .order('name')
      falha('planos', error)
      const { data: cl, error: e2 } = await admin.from('clinics').select('plan_id')
      falha('planos/clinicas', e2)
      const conta = new Map<string, number>()
      for (const c of (cl ?? []) as { plan_id: string | null }[]) {
        if (c.plan_id) conta.set(c.plan_id, (conta.get(c.plan_id) ?? 0) + 1)
      }
      return ((data ?? []) as PlanoLinha[]).map((p) => ({ ...p, clinicas: conta.get(p.id) ?? 0 }))
    },
    /** Cria o plano; devolve 'repetido' se o nome já existe. */
    async criarPlano(p: PlanoInput): Promise<{ id: string } | 'repetido'> {
      const { data, error } = await admin.from('plans').insert(colunasDoPlano(p)).select('id').single()
      if (error?.code === '23505') return 'repetido'
      falha('criarPlano', error)
      return { id: (data as { id: string }).id }
    },
    /** Edita; devolve 'inexistente' ou 'repetido' quando for o caso. */
    async editarPlano(id: string, p: Partial<PlanoInput>): Promise<'ok' | 'inexistente' | 'repetido'> {
      const { data, error } = await admin.from('plans').update(colunasDoPlano(p)).eq('id', id).select('id')
      if (error?.code === '23505') return 'repetido'
      falha('editarPlano', error)
      return ((data ?? []) as unknown[]).length ? 'ok' : 'inexistente'
    },
    async plano(id: string): Promise<{ id: string; name: string; active: boolean } | null> {
      const { data, error } = await admin.from('plans').select('id, name, active').eq('id', id).maybeSingle()
      falha('plano', error)
      return data as { id: string; name: string; active: boolean } | null
    },

    // ── Clínicas ───────────────────────────────────────────
    async listarClinicas(f: { busca?: string; situacao?: Situacao; planoId?: string }, agora: Date): Promise<ClinicaLista[]> {
      let q = admin
        .from('clinics')
        .select('id, name, created_at, status, trial_ends_at, delete_after, plan_id, plans(id, name, max_professionals)')
      if (f.situacao) q = q.eq('status', f.situacao)
      if (f.planoId) q = q.eq('plan_id', f.planoId)
      if (f.busca) q = q.ilike('name', `%${f.busca.replace(/[%_\\,()]/g, ' ').trim()}%`)
      const { data, error } = await q.order('created_at', { ascending: false })
      falha('listarClinicas', error)
      const { data: pr, error: e2 } = await admin.from('professionals').select('clinic_id')
      falha('listarClinicas/profissionais', e2)
      const conta = new Map<string, number>()
      for (const p of (pr ?? []) as { clinic_id: string }[]) conta.set(p.clinic_id, (conta.get(p.clinic_id) ?? 0) + 1)
      return ((data ?? []) as unknown as ClinicaLinha[]).map((c) => ({
        id: c.id,
        nome: c.name,
        plano: c.plans ? { id: c.plans.id, nome: c.plans.name } : null,
        situacao: c.status,
        bloqueada: clinicaBloqueada({ status: c.status, trialEndsAt: c.trial_ends_at }, agora),
        trialEndsAt: c.trial_ends_at,
        profissionais: conta.get(c.id) ?? 0,
        maxProfissionais: c.plans?.max_professionals ?? null,
        criadaEm: c.created_at,
        deleteAfter: c.delete_after,
      }))
    },
    async ficha(id: string, agora: Date) {
      const { data, error } = await admin
        .from('clinics')
        .select('id, name, cnpj, phone, address, status, trial_ends_at, manual_suspension, cancelled_at, delete_after, created_at, plans(id, name)')
        .eq('id', id)
        .maybeSingle()
      falha('ficha', error)
      if (!data) return null
      const c = data as unknown as {
        id: string; name: string; cnpj: string | null; phone: string | null; address: string | null
        status: Situacao; trial_ends_at: string | null; manual_suspension: boolean
        cancelled_at: string | null; delete_after: string | null; created_at: string
        plans: { id: string; name: string } | null
      }
      const { data: us, error: e2 } = await admin
        .from('clinic_users')
        // Duas FKs ligam clinic_users a clinic_roles (role_id e a do cargo da mesma clínica): nomear a de role_id.
        .select('user_id, name, active, clinic_roles!clinic_users_role_id_fkey(name)')
        .eq('clinic_id', id)
        .order('created_at')
      falha('ficha/usuarios', e2)
      const { data: ev, error: e3 } = await admin
        .from('clinic_events')
        .select('created_at, tipo, quem_nome, detalhe')
        .eq('clinic_id', id)
        .order('created_at', { ascending: false })
        .limit(50)
      falha('ficha/eventos', e3)
      const usuarios = await Promise.all(
        ((us ?? []) as unknown as { user_id: string; name: string | null; active: boolean; clinic_roles: { name: string } | null }[]).map(
          async (u) => {
            const r = await admin.auth.admin.getUserById(u.user_id)
            return { nome: u.name ?? '', email: r.data?.user?.email ?? '', cargo: u.clinic_roles?.name ?? '', ativo: u.active }
          },
        ),
      )
      return {
        clinica: {
          id: c.id,
          nome: c.name,
          cnpj: c.cnpj,
          telefone: c.phone,
          endereco: c.address,
          plano: c.plans ? { id: c.plans.id, nome: c.plans.name } : null,
          situacao: c.status,
          bloqueada: clinicaBloqueada({ status: c.status, trialEndsAt: c.trial_ends_at }, agora),
          trialEndsAt: c.trial_ends_at,
          manualSuspension: c.manual_suspension,
          cancelledAt: c.cancelled_at,
          deleteAfter: c.delete_after,
          criadaEm: c.created_at,
        },
        usuarios,
        eventos: ((ev ?? []) as { created_at: string; tipo: string; quem_nome: string | null; detalhe: unknown }[]).map((e) => ({
          quando: e.created_at,
          tipo: e.tipo,
          quemNome: e.quem_nome,
          detalhe: e.detalhe,
        })),
        aApagar: !!c.delete_after && c.delete_after <= hojeSaoPaulo(agora),
      }
    },
    async estado(id: string): Promise<EstadoClinica | null> {
      const { data, error } = await admin
        .from('clinics')
        .select('id, status, trial_ends_at, plan_id, plans(name)')
        .eq('id', id)
        .maybeSingle()
      falha('estado', error)
      return data as unknown as EstadoClinica | null
    },
    async atualizar(id: string, colunas: Record<string, unknown>): Promise<void> {
      const { error } = await admin.from('clinics').update(colunas).eq('id', id)
      falha('atualizar', error)
    },
  }
}
