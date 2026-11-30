import { useClinicStore } from '@/store/clinicStore'
import { MODULOS, type Modulo, type Nivel, type Permissoes } from './modulos'
import { ABAS_PACIENTE, acessoDaRota, pode } from './permissoes'

export type EstadoDoAcesso = 'ok' | 'sem-clinica' | 'desativado' | 'sem-modulos'

/** Converte o jsonb de meu_acesso em permissões completas (módulo ausente = 'none'). */
export function permissoesDoPayload(raw: unknown): Permissoes {
  const entrada = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<Modulo, Nivel>>
  const p = {} as Permissoes
  for (const m of MODULOS) {
    const v = entrada[m]
    p[m] = v === 'read' || v === 'write' ? v : 'none'
  }
  return p
}

/** Diz se o login pode entrar no sistema, a partir do retorno de meu_acesso. */
export function estadoDoAcesso(dados: unknown): EstadoDoAcesso {
  if (typeof dados !== 'object' || dados === null) return 'sem-clinica'
  const d = dados as { active?: unknown; is_owner?: unknown; permissoes?: unknown }
  if (d.active === false) return 'desativado'
  if (d.is_owner === true) return 'ok'
  const p = permissoesDoPayload(d.permissoes)
  return MODULOS.some((m) => p[m] !== 'none') ? 'ok' : 'sem-modulos'
}

/** A tela pode abrir esta rota? Mesma regra do servidor (acessoDaRota), só com leitura. */
export function rotaPermitida(pathname: string, p: Permissoes, isOwner: boolean): boolean {
  if (isOwner) return true
  const acesso = acessoDaRota(pathname)
  if ('livre' in acesso) return true
  if ('dono' in acesso) return false
  return pode(p, acesso.modulos, 'read')
}

/** A aba da ficha do paciente aparece? Aba desconhecida nunca aparece. */
export function abaPermitida(aba: string, p: Permissoes, isOwner: boolean): boolean {
  if (!Object.hasOwn(ABAS_PACIENTE, aba)) return false
  return isOwner || pode(p, ABAS_PACIENTE[aba], 'read')
}

const ORDEM_ROTAS = [
  '/agenda', '/pacientes', '/orcamentos', '/financeiro', '/mensagens',
  '/convenios', '/protese', '/estoque', '/relatorios', '/configuracoes',
]

/** Primeira página do menu que o cargo abre (para onde mandar quem cai numa rota sem acesso). */
export function primeiraRotaPermitida(p: Permissoes, isOwner: boolean): string {
  return ORDEM_ROTAS.find((r) => rotaPermitida(r, p, isOwner)) ?? '/ajuda'
}

/** O usuário logado tem este nível em algum dos módulos? O Dono sempre tem. */
export function usePode(modulo: Modulo | Modulo[], nivel: 'read' | 'write'): boolean {
  return useClinicStore((s) => s.isOwner || (s.permissoes !== null && pode(s.permissoes, modulo, nivel)))
}

export function useEhDono(): boolean {
  return useClinicStore((s) => s.isOwner)
}
