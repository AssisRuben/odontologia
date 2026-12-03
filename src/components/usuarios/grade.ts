import type { Modulo } from '@/lib/acesso/modulos'

/** Módulo fora do plano da clínica (lista ausente = sem restrição). */
export function foraDoPlano(modulo: Modulo, modulosPlano: Modulo[] | undefined): boolean {
  return modulosPlano !== undefined && !modulosPlano.includes(modulo)
}
