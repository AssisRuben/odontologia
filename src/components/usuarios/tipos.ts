import type { Permissoes } from '@/lib/acesso/modulos'

export interface UsuarioLinha {
  id: string
  userId: string
  nome: string
  email: string
  cargoId: string
  cargoNome: string
  ehDono: boolean
  ativo: boolean
  profissionalId: string | null
  profissionalNome: string | null
  convitePendente: boolean
}

export interface CargoLinha {
  id: string
  nome: string
  ehDono: boolean
  permissoes: Permissoes
  usuarios: number
}

export interface ProfissionalOpcao {
  id: string
  name: string
}

export const selectCls =
  'h-9 px-2 rounded-lg border border-linha bg-white text-sm text-tinta focus:outline-none focus:ring-2 focus:ring-petroleo disabled:opacity-50'
export const inputCls =
  'w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo'

/** Chama a API e devolve o corpo; erro vira a mensagem `{ error }` do servidor. */
export async function chamar<T = unknown>(
  url: string,
  init?: { method: string; body?: unknown },
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method: init?.method ?? 'GET',
      headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
    const data = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok) return { ok: false, error: data.error || 'Não foi possível concluir. Tente novamente.' }
    return { ok: true, data }
  } catch {
    return { ok: false, error: 'Não foi possível conectar ao servidor. Verifique sua internet.' }
  }
}
