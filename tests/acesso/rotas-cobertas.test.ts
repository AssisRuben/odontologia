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

describe('cobertura de acesso nas rotas da API', () => {
  it('toda rota autenticada declara módulo e nível (ou dono)', () => {
    const sem = arquivos(API)
      .filter((f) => f.endsWith(`${sep}route.ts`))
      .map((f) => ({ f, rel: relative(API, f).split(sep).join('/') }))
      .filter(({ rel }) => !ISENTAS.some((i) => rel.startsWith(i)))
      .filter(({ f }) => {
        const t = readFileSync(f, 'utf8')
        const comWithClinic = /withClinic\(\s*[^,]+,\s*\{\s*(modulo|dono):/.test(t)
        return !(comWithClinic || t.includes('exigirAcesso('))
      })
      .map(({ rel }) => rel)
    expect(sem).toEqual([])
  })

  it('nenhum arquivo de src importa getCurrentClinic', () => {
    const usam = arquivos(RAIZ)
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => readFileSync(f, 'utf8').includes('getCurrentClinic'))
      .map((f) => relative(RAIZ, f))
    expect(usam).toEqual([])
  })
})
