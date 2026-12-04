// Escolha do modelo de anamnese (padrão da clínica ou citado por voz).
import { semAcento } from '@/lib/busca/texto'

const porNome = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'pt-BR')

/** O modelo padrão da clínica; sem marcação, o primeiro por nome; sem modelos, null. */
export function modeloPadrao<T extends { id: string; name: string; is_default?: boolean }>(templates: T[]): T | null {
  const ordenados = [...templates].sort(porNome)
  return ordenados.find((t) => t.is_default) ?? ordenados[0] ?? null
}

const limpar = (s: string) => semAcento(s).replace(/\bmodelo\b/g, ' ').replace(/\s+/g, ' ').trim()

/** Acha o modelo pelo nome falado (sem acento/maiúsculas, ignorando "modelo"); vários casamentos → nome mais curto. */
export function acharModelo<T extends { name: string }>(templates: T[], falado: string): T | null {
  const f = limpar(falado)
  if (!f) return null
  const achados = templates.filter((t) => {
    const n = limpar(t.name)
    return n !== '' && (n.includes(f) || f.includes(n))
  })
  return achados.sort((a, b) => a.name.length - b.name.length)[0] ?? null
}

/** Precisa (re)organizar: há ditado e ele nunca foi organizado, ou ditado/modelo mudou desde a última organização. */
export function estadoOrganizacao(
  ditado: string,
  ditadoOrganizado: string | null,
  templateId: string,
  templateOrganizado: string | null,
): { precisaOrganizar: boolean } {
  if (!ditado.trim()) return { precisaOrganizar: false }
  if (ditadoOrganizado === null) return { precisaOrganizar: true }
  return { precisaOrganizar: ditado !== ditadoOrganizado || templateId !== templateOrganizado }
}
