import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Sem testes de componente no projeto: garante ao menos que as telas de Configurações que o
// índice abre para outros módulos escondem as gravações de quem só lê aquele módulo.
const ler = (rel: string) => readFileSync(join(process.cwd(), 'src', rel), 'utf8')

describe('telas de Configurações abertas por outros módulos', () => {
  it.each([
    ['app/(dashboard)/configuracoes/convenios/page.tsx', 'convenios'],
    ['components/convenios/PainelOperadora.tsx', 'convenios'],
    ['components/convenios/TabelaOperadora.tsx', 'convenios'],
    ['app/(dashboard)/configuracoes/laboratorios/page.tsx', 'protese'],
    ['app/(dashboard)/configuracoes/mensagens/page.tsx', 'mensagens'],
    ['app/(dashboard)/configuracoes/agente/page.tsx', 'agente_ia'],
  ])('%s exige %s write para gravar', (arquivo, modulo) => {
    expect(ler(arquivo)).toContain(`usePode('${modulo}', 'write')`)
  })
})

describe('telas de Configurações em modo somente leitura', () => {
  it.each([
    'app/(dashboard)/configuracoes/clinica/page.tsx',
    'app/(dashboard)/configuracoes/taxas/page.tsx',
    'app/(dashboard)/configuracoes/anamnese/page.tsx',
  ])('%s exige configuracoes write para gravar', (arquivo) => {
    expect(ler(arquivo)).toContain("usePode('configuracoes', 'write')")
  })

  it.each([
    'app/(dashboard)/configuracoes/clinica/page.tsx',
    'app/(dashboard)/configuracoes/taxas/page.tsx',
  ])('%s confere as linhas gravadas (RLS recusa sem erro)', (arquivo) => {
    expect(ler(arquivo)).toMatch(/\.update\([\s\S]*?\.select\('id'\)/)
    expect(ler(arquivo)).toContain('nenhuma alteração foi aplicada')
  })

  it.each([
    'app/(dashboard)/configuracoes/usuarios/page.tsx',
    'app/(dashboard)/configuracoes/cargos/page.tsx',
  ])('%s esconde as gravações do Dono com a clínica bloqueada', (arquivo) => {
    expect(ler(arquivo)).toContain('useSomenteLeitura()')
  })
})
