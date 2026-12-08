import { describe, expect, it } from 'vitest'
import { mensagemExclusao } from '@/lib/pacientes/exclusao'

describe('mensagemExclusao', () => {
  it('excluído: sem mensagem', () => {
    expect(mensagemExclusao({ ok: true })).toBeNull()
  })

  it('com histórico: diz o que impede e sugere o outro cadastro', () => {
    const m = mensagemExclusao({ ok: false, motivo: 'tem_historico', tabelas: ['appointments', 'payments'] })!
    expect(m).toContain('consultas')
    expect(m).toContain('pagamentos')
    expect(m).toContain('Use o cadastro')
  })

  it('tabela sem rótulo vira "outros registros", sem repetir', () => {
    const m = mensagemExclusao({ ok: false, motivo: 'tem_historico', tabelas: ['tabela_nova', 'outra_nova'] })!
    expect(m).toContain('outros registros')
    expect(m.match(/outros registros/g)).toHaveLength(1)
  })

  it('documentos emitidos têm rótulo próprio', () => {
    const m = mensagemExclusao({ ok: false, motivo: 'tem_historico', tabelas: ['issued_documents'] })!
    expect(m).toContain('documentos emitidos')
  })

  it('sem permissão e não encontrado', () => {
    expect(mensagemExclusao({ ok: false, motivo: 'sem_permissao' })).toContain('permissão')
    expect(mensagemExclusao({ ok: false, motivo: 'nao_encontrado' })).toContain('não foi encontrado')
  })
})
