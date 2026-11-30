// Validação dos corpos das rotas de usuários e cargos da clínica.

import { isUuid } from '@/lib/ia/uuid'
import { validarPermissoes } from '@/lib/acesso/permissoes'
import type { Permissoes } from '@/lib/acesso/modulos'

type Falha = { ok: false; error: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function objeto(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

/** undefined = não enviado; null = desligar; senão o uuid. */
function profissional(v: unknown): { ok: true; valor: string | null | undefined } | Falha {
  if (v === undefined) return { ok: true, valor: undefined }
  if (v === null || v === '') return { ok: true, valor: null }
  if (!isUuid(v)) return { ok: false, error: 'Profissional inválido.' }
  return { ok: true, valor: v }
}

export type Convite = { email: string; nome: string; cargoId: string; profissionalId: string | null }

export function validarConvite(raw: unknown): { ok: true; input: Convite } | Falha {
  const o = objeto(raw) ?? {}
  const email = typeof o.email === 'string' ? o.email.trim().toLowerCase() : ''
  if (email.length > 254 || !EMAIL.test(email)) return { ok: false, error: 'E-mail inválido.' }
  const nome = typeof o.nome === 'string' ? o.nome.trim() : ''
  if (nome === '') return { ok: false, error: 'Informe o nome.' }
  if (nome.length > 120) return { ok: false, error: 'Nome muito longo.' }
  if (!isUuid(o.cargoId)) return { ok: false, error: 'Cargo inválido.' }
  const p = profissional(o.profissionalId)
  if (!p.ok) return p
  return { ok: true, input: { email, nome, cargoId: o.cargoId, profissionalId: p.valor ?? null } }
}

export type EdicaoUsuario = { cargoId?: string; ativo?: boolean; profissionalId?: string | null }

export function validarEdicaoUsuario(raw: unknown): { ok: true; input: EdicaoUsuario } | Falha {
  const o = objeto(raw)
  if (!o) return { ok: false, error: 'Dados inválidos.' }
  const input: EdicaoUsuario = {}
  if (o.cargoId !== undefined) {
    if (!isUuid(o.cargoId)) return { ok: false, error: 'Cargo inválido.' }
    input.cargoId = o.cargoId
  }
  if (o.ativo !== undefined) {
    if (typeof o.ativo !== 'boolean') return { ok: false, error: 'Dados inválidos.' }
    input.ativo = o.ativo
  }
  const p = profissional(o.profissionalId)
  if (!p.ok) return p
  if (p.valor !== undefined) input.profissionalId = p.valor
  if (Object.keys(input).length === 0) return { ok: false, error: 'Nada para alterar.' }
  return { ok: true, input }
}

export type Cargo = { nome?: string; permissoes?: Permissoes }

/** Criar exige nome e permissões; `parcial` (editar) aceita qualquer um dos dois. */
export function validarCargo(
  raw: unknown,
  { parcial = false }: { parcial?: boolean } = {},
): { ok: true; input: Cargo } | Falha {
  const o = objeto(raw) ?? {}
  const input: Cargo = {}
  if (!parcial || o.nome !== undefined) {
    const nome = typeof o.nome === 'string' ? o.nome.trim() : ''
    if (nome === '') return { ok: false, error: 'Informe o nome do cargo.' }
    if (nome.length > 60) return { ok: false, error: 'Nome do cargo muito longo.' }
    input.nome = nome
  }
  if (!parcial || o.permissoes !== undefined) {
    const p = validarPermissoes(o.permissoes)
    if (!p.ok) return p
    input.permissoes = p.permissoes
  }
  if (Object.keys(input).length === 0) return { ok: false, error: 'Nada para alterar.' }
  return { ok: true, input }
}
