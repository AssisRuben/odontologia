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
