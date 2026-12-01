import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const RAIZ = join(process.cwd(), 'src')
const API = join(RAIZ, 'app', 'api')
const ISENTAS = ['public/', 'cron/', 'webhooks/']

function arquivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    return e.isDirectory() ? arquivos(p) : [p]
  })
}

/** Problema de guarda de uma rota (caminho relativo a api/, conteúdo) ou null. */
function problemaDeGuarda(rel: string, t: string): string | null {
  if (rel.startsWith('admin/')) return t.includes('withPlatformAdmin(') ? null : 'rota de admin sem withPlatformAdmin'
  if (t.includes('withPlatformAdmin(')) return 'withPlatformAdmin fora de api/admin'
  if (ISENTAS.some((i) => rel.startsWith(i))) return null
  const comWithClinic = /withClinic\(\s*[^,]+,\s*\{\s*(modulo|dono):/.test(t)
  return comWithClinic || t.includes('exigirAcesso(') ? null : 'rota sem módulo e nível'
}

describe('cobertura de acesso nas rotas da API', () => {
  it('toda rota autenticada declara módulo e nível (ou dono)', () => {
    const sem = arquivos(API)
      .filter((f) => f.endsWith(`${sep}route.ts`))
      .map((f) => ({ f, rel: relative(API, f).split(sep).join('/') }))
      .filter(({ f, rel }) => problemaDeGuarda(rel, readFileSync(f, 'utf8')) !== null)
      .map(({ rel }) => rel)
    expect(sem).toEqual([])
  })

  it('a regra de guarda do admin vale (verificação sintética)', () => {
    const ok = "export const GET = () => withPlatformAdmin('x', async () => ({ status: 200, body: {} }))"
    expect(problemaDeGuarda('admin/planos/route.ts', 'export const GET = () => 1')).not.toBeNull()
    expect(problemaDeGuarda('admin/planos/route.ts', "withClinic('x', { modulo: 'agenda', nivel: 'read' }, f)")).not.toBeNull()
    expect(problemaDeGuarda('admin/planos/route.ts', ok)).toBeNull()
    expect(problemaDeGuarda('pacientes/route.ts', ok)).not.toBeNull()
    expect(problemaDeGuarda('cron/x/route.ts', ok)).not.toBeNull()
  })

  it('nenhum arquivo de src importa getCurrentClinic', () => {
    const usam = arquivos(RAIZ)
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => readFileSync(f, 'utf8').includes('getCurrentClinic'))
      .map((f) => relative(RAIZ, f))
    expect(usam).toEqual([])
  })
})
