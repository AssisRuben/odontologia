import { describe, expect, it } from 'vitest'
import {
  finalidadeTexto, montarTexto, pendenciaFinalidade, rotuloCiente, textoIncompleto, validarDados, type DadosDocumento,
} from '@/lib/documentos/textos'

const paciente = { nome: 'Maria da Silva', cpf: '12345678900' }
const data = '2026-12-04'

const afast = (o: Partial<Extract<DadosDocumento, { tipo: 'atestado_afastamento' }>> = {}): DadosDocumento => ({
  tipo: 'atestado_afastamento', paciente, data, dias: 2, inicio: '2026-12-05', cid: null, cidAutorizado: false, finalidade: 'fins escolares', ...o,
})
const periodo = (o = {}): DadosDocumento => ({
  tipo: 'atestado_periodo', paciente, data, horaInicio: '09:00', horaFim: '10:30', repouso: 'turno', finalidade: 'fins escolares', ...o,
} as DadosDocumento)
const comp = (o = {}): DadosDocumento => ({
  tipo: 'declaracao_comparecimento', paciente, data, horaInicio: '09:00', horaFim: '10:30', finalidade: 'fins escolares', ...o,
} as DadosDocumento)
const acomp = (o = {}): DadosDocumento => ({
  tipo: 'declaracao_acompanhante', paciente, data, horaInicio: '09:00', horaFim: '10:30',
  acompanhante: { nome: 'João Souza', cpf: '98765432100' }, finalidade: 'fins escolares', ...o,
} as DadosDocumento)
const receita = (o = {}): DadosDocumento => ({
  tipo: 'receituario', paciente, data,
  itens: [{ uso: 'interno', medicamento: 'Dipirona 500 mg', quantidade: '12 comprimidos', posologia: '1 a cada 6 horas' }], ...o,
} as DadosDocumento)

describe('montarTexto', () => {
  it('afastamento', () => {
    expect(montarTexto(afast())).toBe(
      'Atesto, para fins escolares, que Maria da Silva, CPF 123.456.789-00, esteve sob meus cuidados profissionais em 04/12/2026 e necessita de 2 (dois) dias de afastamento de suas atividades, a partir de 05/12/2026.',
    )
  })
  it('singular com 1 dia', () => {
    expect(montarTexto(afast({ dias: 1 }))).toContain('necessita de 1 (um) dia de afastamento')
  })
  it('CID só com autorização', () => {
    expect(montarTexto(afast({ cid: 'K02', cidAutorizado: false }))).not.toContain('CID')
    expect(montarTexto(afast({ cid: 'K02', cidAutorizado: true }))).toMatch(/\.\n\nCID: K02$/)
  })
  it('sem CPF não deixa vírgula sobrando', () => {
    const t = montarTexto(afast({ paciente: { nome: 'Maria da Silva', cpf: null } } as never))
    expect(t).toContain('que Maria da Silva, esteve')
    expect(t).not.toContain('CPF')
    expect(montarTexto(afast({ paciente: { nome: 'Maria da Silva', cpf: '' } } as never))).toContain('que Maria da Silva, esteve')
  })
  it('período', () => {
    expect(montarTexto(periodo())).toBe(
      'Atesto, para fins escolares, que Maria da Silva, CPF 123.456.789-00, esteve sob meus cuidados profissionais no dia 04/12/2026, das 09:00 às 10:30, necessitando de repouso no restante do turno.',
    )
    expect(montarTexto(periodo({ repouso: 'dia' }))).toContain('restante do dia.')
  })
  it('comparecimento', () => {
    expect(montarTexto(comp())).toBe(
      'Declaro, para fins escolares, que Maria da Silva, CPF 123.456.789-00, compareceu a esta clínica no dia 04/12/2026, das 09:00 às 10:30, para atendimento odontológico.',
    )
  })
  it('acompanhante', () => {
    expect(montarTexto(acomp())).toBe(
      'Declaro, para fins escolares, que João Souza, CPF 987.654.321-00, esteve nesta clínica no dia 04/12/2026, das 09:00 às 10:30, acompanhando Maria da Silva em atendimento odontológico.',
    )
    expect(montarTexto(acomp({ acompanhante: { nome: 'João Souza', cpf: null } }))).toContain('que João Souza, esteve')
  })
  it('receituário', () => {
    expect(montarTexto(receita())).toBe(
      'Paciente: Maria da Silva\n\nUso interno\n\n1. Dipirona 500 mg — 12 comprimidos\n   1 a cada 6 horas',
    )
  })
})

describe('validarDados', () => {
  it('dias inválidos', () => {
    expect(validarDados(afast({ dias: 0 }))).toBe('Informe quantos dias de afastamento.')
    expect(validarDados(afast({ dias: NaN }))).toBe('Informe quantos dias de afastamento.')
    expect(validarDados(afast({ dias: -1 }))).toBe('Informe quantos dias de afastamento.')
  })
  it('dias acima de 365', () => {
    expect(validarDados(afast({ dias: 366 }))).toBe('Informe até 365 dias de afastamento.')
    expect(validarDados(afast({ dias: 365 }))).toBeNull()
  })
  it('horários', () => {
    expect(validarDados(periodo({ horaFim: '09:00' }))).toBe('O horário de saída precisa ser depois do de chegada.')
    expect(validarDados(comp({ horaFim: '08:00' }))).toBe('O horário de saída precisa ser depois do de chegada.')
    expect(validarDados(periodo({ horaInicio: '' }))).toBe('Informe os horários.')
    expect(validarDados(comp({ horaFim: '' }))).toBe('Informe os horários.')
  })
  it('acompanhante sem nome', () => {
    expect(validarDados(acomp({ acompanhante: { nome: '  ', cpf: null } }))).toBe('Informe o nome do acompanhante.')
  })
  it('receituário com idade e sexo', () => {
    const pac = (o: object) => ({ paciente: { ...paciente, ...o } })
    const corpo = '\n\nUso interno\n\n1. Dipirona 500 mg — 12 comprimidos\n   1 a cada 6 horas'
    expect(montarTexto(receita(pac({ nascimento: '1990-12-05', sexo: 'Feminino' })))).toBe(
      'Paciente: Maria da Silva\nIdade: 35 anos · Sexo: Feminino' + corpo,
    )
    expect(montarTexto(receita(pac({ nascimento: '1990-12-04', sexo: null })))).toBe(
      'Paciente: Maria da Silva\nIdade: 36 anos' + corpo,
    )
    expect(montarTexto(receita(pac({ nascimento: '2025-06-01', sexo: null })))).toContain('\nIdade: 1 ano\n')
    expect(montarTexto(receita(pac({ nascimento: null, sexo: 'Masculino' })))).toBe(
      'Paciente: Maria da Silva\nSexo: Masculino' + corpo,
    )
    expect(montarTexto(receita(pac({ nascimento: null, sexo: null })))).toBe('Paciente: Maria da Silva' + corpo)
  })
  it('outros tipos não trazem idade nem sexo', () => {
    expect(montarTexto(comp({ paciente: { ...paciente, nascimento: '1990-01-01', sexo: 'Feminino' } }))).not.toMatch(/Idade|Sexo/)
  })
  it('receituário sem medicamento', () => {
    expect(validarDados(receita({ itens: [] }))).toBe('Inclua pelo menos um medicamento.')
    expect(validarDados(receita({ itens: [{ uso: 'interno', medicamento: ' ', quantidade: '', posologia: '' }] }))).toBe('Inclua pelo menos um medicamento.')
  })
  it('completos', () => {
    for (const d of [afast(), periodo(), comp(), acomp(), receita()]) expect(validarDados(d)).toBeNull()
  })
})

describe('finalidade', () => {
  it('finalidadeTexto monta o complemento de cada opção', () => {
    expect(finalidadeTexto('trabalhistas', '')).toBe('fins trabalhistas')
    expect(finalidadeTexto('escolares', 'x')).toBe('fins escolares')
    expect(finalidadeTexto('outra', '  fins de concurso público ')).toBe('fins de concurso público')
    expect(finalidadeTexto(null, 'x')).toBe('')
    expect(finalidadeTexto('outra', '   ')).toBe('')
  })
  it('sem finalidade o texto leva o marcador e fica incompleto', () => {
    const t = montarTexto(comp({ finalidade: '' }))
    expect(t.startsWith('Declaro, para [escolha a finalidade], que')).toBe(true)
    expect(textoIncompleto(t)).toBe(true)
    expect(textoIncompleto(montarTexto(comp()))).toBe(false)
  })
  it('validarDados exige a finalidade nos 4 tipos', () => {
    for (const d of [afast({ finalidade: '' }), periodo({ finalidade: '' }), comp({ finalidade: '  ' }), acomp({ finalidade: '' })]) {
      expect(validarDados(d)).toBe('Escolha a finalidade.')
    }
    expect(validarDados(receita())).toBeNull()
  })
})

describe('rotuloCiente', () => {
  it('acompanhante assina na declaração de acompanhante; paciente ou responsável nos demais; receituário sem linha', () => {
    expect(rotuloCiente('declaracao_acompanhante')).toBe('Acompanhante')
    expect(rotuloCiente('atestado_afastamento')).toBe('Paciente ou responsável')
    expect(rotuloCiente('atestado_periodo')).toBe('Paciente ou responsável')
    expect(rotuloCiente('declaracao_comparecimento')).toBe('Paciente ou responsável')
    expect(rotuloCiente('receituario')).toBeNull()
  })
})

describe('pendenciaFinalidade', () => {
  const comMarcador = 'Atesto, para [escolha a finalidade], que …'
  it('sem opção e com o marcador pede para escolher', () => {
    expect(pendenciaFinalidade(null, '', comMarcador)).toBe('Escolha a finalidade.')
  })
  it('Outra vazia pede para descrever', () => {
    expect(pendenciaFinalidade('outra', '  ', comMarcador)).toBe('Descreva a finalidade.')
  })
  it('opção escolhida mas texto editado ainda com o marcador aponta o texto', () => {
    expect(pendenciaFinalidade('trabalhistas', '', comMarcador)).toBe(
      'Troque "[escolha a finalidade]" no texto ou clique em Refazer a partir do modelo.',
    )
  })
  it('texto completo não tem pendência', () => {
    expect(pendenciaFinalidade('escolares', '', 'Atesto, para fins escolares, que …')).toBeNull()
  })
})

describe('finalidadeTexto sem "para" repetido', () => {
  it('tira um "para" digitado no começo de Outra', () => {
    expect(finalidadeTexto('outra', 'para fins de concurso')).toBe('fins de concurso')
    expect(finalidadeTexto('outra', '  Para  fins de concurso')).toBe('fins de concurso')
    expect(finalidadeTexto('outra', 'paraná')).toBe('paraná')
  })
})
