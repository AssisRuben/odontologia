import { describe, expect, it } from 'vitest'
import {
  COMANDO_MS, CONFIRMACAO_MS, reduzir,
  type ContextoVoz, type DentistaVoz, type EstadoVoz, type Intencao, type OfertaVoz, type PacienteVoz,
} from '@/lib/voz/maquina'
import type { Comando } from '@/lib/ia/comando/esquema'

const ctx: ContextoVoz = {
  agora: 1_000, tela: null, pacienteNaTela: null, dentistaDoUsuario: null, dentistas: [], pendenciaRetorno: null,
}
const OCIOSO: EstadoVoz = { fase: 'ocioso' }
const maria: PacienteVoz = { id: 'p1', nome: 'Maria Silva', idade: 34 }
const joao: PacienteVoz = { id: 'p2', nome: 'João Souza', idade: 51 }
const ana: DentistaVoz = { id: 'd1', nome: 'Dra. Ana Lima' }
const paulo: DentistaVoz = { id: 'd2', nome: 'Dr. Paulo Mendes' }
const carla: DentistaVoz = { id: 'd3', nome: 'Dra. Cárla Rocha' }
const anamneseMaria = { tipo: 'anamnese' as const, pacienteId: 'p1', sujo: false, precisaOrganizar: false }
const evolucaoMaria = { tipo: 'evolucao' as const, pacienteId: 'p1', sujo: false, precisaOrganizar: false }
const retorno = (o: Partial<Extract<Intencao, { tipo: 'retorno' }>> = {}): Extract<Intencao, { tipo: 'retorno' }> =>
  ({ tipo: 'retorno', dataAlvo: '2027-06-03', periodo: null, dentista: null, motivo: null, ...o })
const oferta = (n: number): OfertaVoz =>
  ({ n, start: `2027-06-0${n}T12:00:00Z`, end: `2027-06-0${n}T12:30:00Z`, professional_id: 'd1', texto: `dia ${n}, 9h` })
const cmd = (acao: Comando['acao'], o: Partial<Comando> = {}): Comando =>
  ({ acao, paciente: null, modelo: null, dentista: null, dataAlvo: null, periodo: null, ...o })
const fala = (texto: string) => ({ tipo: 'fala' as const, texto })
const interpretado = (c: Comando) => ({ tipo: 'interpretado' as const, comando: c })

describe('fala em ocioso', () => {
  it('ditado sem ativação não age', () => {
    const r = reduzir(OCIOSO, fala('não, não salvei o remédio'), { ...ctx, tela: anamneseMaria })
    expect(r.estado).toEqual(OCIOSO)
    expect(r.efeitos).toEqual([{ tipo: 'ditar', texto: 'não, não salvei o remédio' }])
  })
  it('sem ativação e sem tela não faz nada', () => {
    expect(reduzir(OCIOSO, fala('salvar'), ctx)).toEqual({ estado: OCIOSO, efeitos: [] })
  })
  it('"Ok Dental" sozinho → ouvindoComando + bip', () => {
    const r = reduzir(OCIOSO, fala('Ok Dental'), ctx)
    expect(r.estado).toEqual({ fase: 'ouvindoComando', ate: 1_000 + COMANDO_MS })
    expect(r.efeitos).toEqual([{ tipo: 'bip' }])
  })
  it('texto antes da ativação vai para o ditado da tela', () => {
    const r = reduzir(OCIOSO, fala('toma losartana ok dental'), { ...ctx, tela: anamneseMaria })
    expect(r.efeitos).toEqual([{ tipo: 'ditar', texto: 'toma losartana' }, { tipo: 'bip' }])
  })
  it('texto antes da ativação sem tela é descartado', () => {
    const r = reduzir(OCIOSO, fala('bom dia ok dental'), ctx)
    expect(r.efeitos).toEqual([{ tipo: 'bip' }])
  })
  it('comando não local → interpretando + interpretar(depois)', () => {
    const r = reduzir(OCIOSO, fala('Ok Dental, abrir a ficha da Maria'), ctx)
    expect(r.estado).toEqual({ fase: 'interpretando' })
    expect(r.efeitos).toEqual([{ tipo: 'interpretar', texto: 'abrir a ficha da Maria' }])
  })
  it('confirma/número fora de painel vão para a IA', () => {
    expect(reduzir(OCIOSO, fala('ok dental cancela'), ctx).efeitos).toEqual([{ tipo: 'interpretar', texto: 'cancela' }])
    expect(reduzir(OCIOSO, fala('ok dental dois'), ctx).estado).toEqual({ fase: 'interpretando' })
  })
})

describe('comandos de controle', () => {
  it('salvar sem tela avisa', () => {
    const r = reduzir(OCIOSO, fala('ok dental salvar'), ctx)
    expect(r.estado).toEqual(OCIOSO)
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: 'Nada aberto para salvar' }])
  })
  it('salvar com tela já organizada → salvarTela e executando', () => {
    const r = reduzir(OCIOSO, fala('ok dental salvar'), { ...ctx, tela: anamneseMaria })
    expect(r.estado).toEqual({ fase: 'executando' })
    expect(r.efeitos).toEqual([{ tipo: 'salvarTela' }])
  })
  it('salvar com tela que precisa organizar → organizarTela, sem aviso ainda', () => {
    const r = reduzir(OCIOSO, fala('ok dental salvar'), { ...ctx, tela: { ...anamneseMaria, precisaOrganizar: true } })
    expect(r.estado).toEqual({ fase: 'executando', organizando: true })
    expect(r.efeitos).toEqual([{ tipo: 'organizarTela' }])
  })
  it('organizou com sucesso → só então pede para conferir', () => {
    const r = reduzir({ fase: 'executando', organizando: true }, { tipo: 'concluido', mensagem: 'qualquer' }, ctx)
    expect(r).toEqual({
      estado: OCIOSO,
      efeitos: [{ tipo: 'aviso', texto: "Confira o que a IA preencheu e diga 'Ok Dental, salvar'" }, { tipo: 'bip' }],
    })
  })
  it('organizar falhou → só o erro', () => {
    const r = reduzir({ fase: 'executando', organizando: true }, { tipo: 'falhou', mensagem: 'IA fora' }, ctx)
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'IA fora' }] })
  })
  it('salvar com ditado novo organiza antes', () => {
    const r = reduzir(OCIOSO, fala('pressão 12 por 8 ok dental salvar'), { ...ctx, tela: anamneseMaria })
    expect(r.estado).toEqual({ fase: 'executando', organizando: true })
    expect(r.efeitos.map((f) => f.tipo)).toEqual(['ditar', 'organizarTela'])
    expect(r.efeitos.some((f) => f.tipo === 'salvarTela')).toBe(false)
  })
  it('cancelar com tela → cancelarTela e ocioso', () => {
    const r = reduzir(OCIOSO, fala('ok dental cancelar'), { ...ctx, tela: evolucaoMaria })
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'cancelarTela' }] })
  })
  it('cancelar sem tela avisa', () => {
    const r = reduzir(OCIOSO, fala('ok dental cancelar'), ctx)
    expect(r.estado).toEqual(OCIOSO)
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: 'Nada aberto para cancelar' }])
  })
  it('parar → pausado + pararEscuta', () => {
    expect(reduzir(OCIOSO, fala('ok dental parar de ouvir'), ctx))
      .toEqual({ estado: { fase: 'pausado' }, efeitos: [{ tipo: 'pararEscuta' }] })
  })
  it('trocar modelo só com anamnese aberta', () => {
    const com = reduzir(OCIOSO, fala('ok dental usar modelo infantil'), { ...ctx, tela: anamneseMaria })
    expect(com).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'trocarModelo', nome: 'infantil' }] })
    const sem = reduzir(OCIOSO, fala('ok dental usar modelo infantil'), { ...ctx, tela: evolucaoMaria })
    expect(sem.efeitos).toEqual([{ tipo: 'aviso', texto: 'Abra uma anamnese para trocar o modelo' }])
  })
})

describe('interpretado', () => {
  const I: EstadoVoz = { fase: 'interpretando' }

  it('ação de paciente com nome → buscandoPaciente + buscarPacientes', () => {
    const r = reduzir(I, interpretado(cmd('preencher_anamnese', { paciente: 'Maria Silva', modelo: 'infantil' })), ctx)
    expect(r.estado).toEqual({ fase: 'buscandoPaciente', nome: 'Maria Silva', intencao: { tipo: 'anamnese', modelo: 'infantil' } })
    expect(r.efeitos).toEqual([{ tipo: 'buscarPacientes', nome: 'Maria Silva' }])
  })
  it('sem nome e sem paciente na tela pergunta qual paciente', () => {
    const r = reduzir(I, interpretado(cmd('registrar_evolucao')), ctx)
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: "Qual paciente? Diga 'Ok Dental' e o nome" }] })
  })
  it('retorno sem data e sem pendência pergunta para quando', () => {
    const r = reduzir(I, interpretado(cmd('agendar_retorno', { paciente: 'Maria' })), ctx)
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Para quando é o retorno?' }] })
  })
  it('desconhecido avisa', () => {
    expect(reduzir(I, interpretado(cmd('desconhecido')), ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Não entendi o comando' }] })
  })
  it('interpretado fora de interpretando é ignorado', () => {
    expect(reduzir(OCIOSO, interpretado(cmd('abrir_paciente', { paciente: 'Maria' })), ctx))
      .toEqual({ estado: OCIOSO, efeitos: [] })
  })
})

describe('pacientes', () => {
  const B: EstadoVoz = { fase: 'buscandoPaciente', nome: 'Maria Silva', intencao: { tipo: 'abrir' } }

  it('0 pacientes avisa e volta', () => {
    const r = reduzir(B, { tipo: 'pacientes', lista: [] }, ctx)
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Não encontrei "Maria Silva"' }] })
  })
  it('1 paciente pede confirma', () => {
    const r = reduzir(B, { tipo: 'pacientes', lista: [maria] }, ctx)
    expect(r.estado).toEqual({ fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 1_000 + CONFIRMACAO_MS })
    expect(r.efeitos.some((f) => f.tipo === 'abrir')).toBe(false)
  })
  it('vários → escolhendoPaciente com no máximo 5', () => {
    const lista = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, nome: `Maria ${i}`, idade: null }))
    const r = reduzir(B, { tipo: 'pacientes', lista }, ctx)
    expect(r.estado).toMatchObject({ fase: 'escolhendoPaciente', ate: 1_000 + CONFIRMACAO_MS })
    expect((r.estado as Extract<EstadoVoz, { fase: 'escolhendoPaciente' }>).lista).toHaveLength(5)
  })
})

describe('painéis', () => {
  const lista = [{ id: 'p1', nome: 'Maria Silva', idade: 34 }, { id: 'p2', nome: 'Maria Souza', idade: 51 }]
  const E: EstadoVoz = { fase: 'escolhendoPaciente', intencao: { tipo: 'abrir' }, lista, ate: 20_000 }
  const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 20_000 }

  it('número só seleciona', () => {
    const e0: EstadoVoz = { fase: 'escolhendoPaciente', intencao: { tipo: 'abrir' }, lista, ate: 20_000 }
    const r = reduzir(e0, { tipo: 'fala', texto: 'dois' }, { ...ctx, agora: 1_000 })
    expect(r.estado).toMatchObject({ fase: 'confirmandoPaciente', paciente: { id: 'p2' }, ate: 16_000 })
    expect(r.efeitos.some((f) => f.tipo === 'abrir')).toBe(false)
  })
  it('número com "Ok Dental" também seleciona', () => {
    expect(reduzir(E, fala('ok dental número um'), ctx).estado).toMatchObject({ fase: 'confirmandoPaciente', paciente: { id: 'p1' } })
  })
  it('número fora da lista avisa e mantém', () => {
    const r = reduzir(E, fala('cinco'), ctx)
    expect(r.estado).toBe(E)
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: 'Diga um número de 1 a 2' }])
  })
  it('negar ou cancelar na lista → ocioso', () => {
    expect(reduzir(E, fala('não'), ctx)).toEqual({ estado: OCIOSO, efeitos: [] })
    expect(reduzir(E, fala('ok dental cancelar'), ctx)).toEqual({ estado: OCIOSO, efeitos: [] })
  })
  it('confirmar abre o paciente', () => {
    const r = reduzir(C, fala('confirma'), ctx)
    expect(r).toEqual({
      estado: OCIOSO,
      efeitos: [{ tipo: 'abrir', paciente: maria, destino: 'ficha', modelo: null, dentistaId: null }],
    })
  })
  it('negar na confirmação → ocioso', () => {
    expect(reduzir(C, fala('não'), ctx)).toEqual({ estado: OCIOSO, efeitos: [] })
  })
  it('confirmação expira em 15 s', () => {
    const r0 = reduzir({ fase: 'buscandoPaciente', nome: 'Maria', intencao: { tipo: 'abrir' } }, { tipo: 'pacientes', lista: [maria] }, ctx)
    const antes = reduzir(r0.estado, { tipo: 'tique' }, { ...ctx, agora: 1_000 + CONFIRMACAO_MS })
    expect(antes.estado).toBe(r0.estado)
    const depois = reduzir(r0.estado, { tipo: 'tique' }, { ...ctx, agora: 1_001 + CONFIRMACAO_MS })
    expect(depois).toEqual({ estado: OCIOSO, efeitos: [] })
  })
  it('anamnese abre com o modelo pedido', () => {
    const c: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'anamnese', modelo: 'infantil' }, paciente: maria, ate: 20_000 }
    expect(reduzir(c, fala('confirma'), ctx).efeitos)
      .toEqual([{ tipo: 'abrir', paciente: maria, destino: 'anamnese', modelo: 'infantil', dentistaId: null }])
  })
})

describe('descarte', () => {
  const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: joao, ate: 20_000 }
  const suja = { ...anamneseMaria, sujo: true }

  it('paciente novo com tela suja pede descarte', () => {
    const r = reduzir(C, fala('confirma'), { ...ctx, tela: suja })
    expect(r.estado).toEqual({ fase: 'confirmandoDescarte', seguir: { intencao: { tipo: 'abrir' }, paciente: joao }, ate: 1_000 + CONFIRMACAO_MS })
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: "Há anamnese não salva. Diga 'confirma' para descartar" }])
  })
  it('evolução suja usa a palavra evolução', () => {
    const r = reduzir(C, fala('confirma'), { ...ctx, tela: { ...evolucaoMaria, sujo: true } })
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: "Há evolução não salva. Diga 'confirma' para descartar" }])
  })
  it('mesmo paciente com tela suja não pede descarte', () => {
    const c: EstadoVoz = { ...C, paciente: maria }
    expect(reduzir(c, fala('confirma'), { ...ctx, tela: suja }).efeitos[0]).toMatchObject({ tipo: 'abrir' })
  })
  it('confirmar o descarte cancela a tela e segue', () => {
    const d: EstadoVoz = { fase: 'confirmandoDescarte', seguir: { intencao: { tipo: 'abrir' }, paciente: joao }, ate: 20_000 }
    const r = reduzir(d, fala('confirma'), { ...ctx, tela: suja })
    expect(r).toEqual({
      estado: OCIOSO,
      efeitos: [{ tipo: 'cancelarTela' }, { tipo: 'abrir', paciente: joao, destino: 'ficha', modelo: null, dentistaId: null }],
    })
  })
  it('negar o descarte não muda nada', () => {
    const d: EstadoVoz = { fase: 'confirmandoDescarte', seguir: { intencao: { tipo: 'abrir' }, paciente: joao }, ate: 20_000 }
    expect(reduzir(d, fala('não'), { ...ctx, tela: suja })).toEqual({ estado: OCIOSO, efeitos: [] })
  })
})

describe('evolução', () => {
  const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'evolucao' }, paciente: maria, ate: 20_000 }

  it('com dentista do usuário abre direto', () => {
    expect(reduzir(C, fala('confirma'), { ...ctx, dentistaDoUsuario: ana }).efeitos)
      .toEqual([{ tipo: 'abrir', paciente: maria, destino: 'evolucao', modelo: null, dentistaId: 'd1' }])
  })
  it('evolução sem dentista do usuário pergunta', () => {
    const r = reduzir(C, fala('confirma'), { ...ctx, dentistas: [ana, paulo] })
    expect(r.estado).toEqual({
      fase: 'escolhendoDentista', intencao: { tipo: 'evolucao' }, paciente: maria, lista: [ana, paulo], ate: 1_000 + CONFIRMACAO_MS,
    })
    expect(r.efeitos.some((f) => f.tipo === 'abrir')).toBe(false)
  })
  it('sem nenhum dentista cadastrado avisa', () => {
    expect(reduzir(C, fala('confirma'), ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Nenhum dentista cadastrado' }] })
  })
})

describe('retorno', () => {
  const I: EstadoVoz = { fase: 'interpretando' }
  const pend = { paciente: maria, dataAlvo: '2027-06-03', dentistaId: 'd2', motivo: 'limpeza' }

  it('retorno sem nome usa pendência', () => {
    const r = reduzir(I, interpretado(cmd('agendar_retorno')), { ...ctx, dentistas: [ana, paulo], dentistaDoUsuario: ana, pendenciaRetorno: pend })
    expect(r.estado).toEqual({
      fase: 'buscandoHorarios', paciente: maria, dentista: paulo,
      intencao: retorno({ dataAlvo: '2027-06-03', motivo: 'limpeza' }),
    })
    expect(r.efeitos).toEqual([{ tipo: 'buscarHorarios', dentistaId: 'd2', dataAlvo: '2027-06-03', periodo: null }])
  })
  it('número de horário só seleciona; confirma marca', () => {
    const e: EstadoVoz = { fase: 'escolhendoHorario', paciente: maria, dentista: ana, intencao: retorno(), ofertas: [oferta(1), oferta(2)], ate: 20_000 }
    const r = reduzir(e, fala('dois'), ctx)
    expect(r.estado).toEqual({ fase: 'confirmandoHorario', paciente: maria, dentista: ana, intencao: retorno(), oferta: oferta(2), ate: 1_000 + CONFIRMACAO_MS })
    expect(r.efeitos).toEqual([{ tipo: 'aviso', texto: "Marcar dia 2, 9h? Diga 'confirma'" }])
    const m = reduzir(r.estado, fala('confirma'), ctx)
    expect(m.estado).toMatchObject({ fase: 'executando' })
    expect(m.efeitos).toEqual([{ tipo: 'marcarRetorno', pacienteId: 'p1', oferta: oferta(2), motivo: null }])
  })
  it('horários vazios avisam', () => {
    const b: EstadoVoz = { fase: 'buscandoHorarios', paciente: maria, dentista: ana, intencao: retorno() }
    expect(reduzir(b, { tipo: 'horarios', ofertas: [] }, ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Não há horários livres perto dessa data' }] })
    expect(reduzir(b, { tipo: 'horarios', ofertas: [oferta(1)] }, ctx).estado)
      .toEqual({ fase: 'escolhendoHorario', paciente: maria, dentista: ana, intencao: retorno(), ofertas: [oferta(1)], ate: 1_000 + CONFIRMACAO_MS })
  })
  it('marcar falhou por ocupado reoferece', () => {
    const c: EstadoVoz = { fase: 'confirmandoHorario', paciente: maria, dentista: ana, intencao: retorno({ periodo: 'tarde' }), oferta: oferta(1), ate: 20_000 }
    const ex = reduzir(c, fala('confirma'), ctx).estado
    const r = reduzir(ex, { tipo: 'falhou', mensagem: 'Esse horário acabou de ser ocupado', reofertar: true }, ctx)
    expect(r.estado).toEqual({ fase: 'buscandoHorarios', paciente: maria, dentista: ana, intencao: retorno({ periodo: 'tarde' }) })
    expect(r.efeitos).toEqual([
      { tipo: 'aviso', texto: 'Esse horário acabou de ser ocupado' },
      { tipo: 'buscarHorarios', dentistaId: 'd1', dataAlvo: '2027-06-03', periodo: 'tarde' },
    ])
  })
  it('falhou sem reofertar avisa e volta', () => {
    expect(reduzir({ fase: 'executando' }, { tipo: 'falhou', mensagem: 'Erro', reofertar: true }, ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Erro' }] })
  })
  it('falhou fecha as buscas pendentes (paciente e horários) com aviso', () => {
    const bp: EstadoVoz = { fase: 'buscandoPaciente', intencao: { tipo: 'abrir' }, nome: 'Maria' }
    const bh: EstadoVoz = { fase: 'buscandoHorarios', paciente: maria, dentista: ana, intencao: retorno() }
    for (const e of [bp, bh]) {
      expect(reduzir(e, { tipo: 'falhou', mensagem: 'Erro', reofertar: true }, ctx))
        .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Erro' }] })
    }
  })
  it('dentista falado casa sem acento e por "contém"', () => {
    const r = reduzir(I, interpretado(cmd('agendar_retorno', { paciente: null, dentista: 'doutora carla', dataAlvo: '2027-07-01' })),
      { ...ctx, pacienteNaTela: joao, dentistas: [ana, carla], dentistaDoUsuario: ana })
    expect(r.estado).toMatchObject({ fase: 'buscandoHorarios', paciente: joao, dentista: carla })
  })
  it('dentista falado que não casa pergunta (não cai no padrão)', () => {
    const r = reduzir(I, interpretado(cmd('agendar_retorno', { dentista: 'Roberto', dataAlvo: '2027-07-01' })),
      { ...ctx, pacienteNaTela: joao, dentistas: [ana, carla], dentistaDoUsuario: ana })
    expect(r.estado).toMatchObject({ fase: 'escolhendoDentista', lista: [ana, carla] })
  })
  it('sem nome nem pendência usa o dentista do usuário', () => {
    const r = reduzir(I, interpretado(cmd('agendar_retorno', { dataAlvo: '2027-07-01', periodo: 'manha' })),
      { ...ctx, pacienteNaTela: joao, dentistas: [ana, paulo], dentistaDoUsuario: ana })
    expect(r.efeitos).toEqual([{ tipo: 'buscarHorarios', dentistaId: 'd1', dataAlvo: '2027-07-01', periodo: 'manha' }])
  })
})

describe('concluído, falha de IA e pausa', () => {
  it('concluido → aviso + bip e ocioso', () => {
    expect(reduzir({ fase: 'executando' }, { tipo: 'concluido', mensagem: 'Salvo' }, ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'Salvo' }, { tipo: 'bip' }] })
  })
  it('pausado ignora fala e só sai com retomar', () => {
    const P: EstadoVoz = { fase: 'pausado' }
    expect(reduzir(P, fala('ok dental salvar'), { ...ctx, tela: anamneseMaria })).toEqual({ estado: P, efeitos: [] })
    expect(reduzir(P, { tipo: 'tique' }, { ...ctx, agora: 1e12 })).toEqual({ estado: P, efeitos: [] })
    expect(reduzir(P, { tipo: 'retomar' }, ctx)).toEqual({ estado: OCIOSO, efeitos: [] })
  })
  it('pausar de qualquer estado → pausado + pararEscuta', () => {
    expect(reduzir({ fase: 'interpretando' }, { tipo: 'pausar' }, ctx))
      .toEqual({ estado: { fase: 'pausado' }, efeitos: [{ tipo: 'pararEscuta' }] })
  })
})

describe('decisões do controlador', () => {
  const I: EstadoVoz = { fase: 'interpretando' }

  it('1: interpretado salvar/cancelar/parar/trocar_modelo age como o comando local', () => {
    const tela = { ...anamneseMaria, precisaOrganizar: true }
    expect(reduzir(I, interpretado(cmd('salvar')), { ...ctx, tela })).toEqual(reduzir(OCIOSO, fala('ok dental salvar'), { ...ctx, tela }))
    expect(reduzir(I, interpretado(cmd('salvar')), ctx)).toEqual(reduzir(OCIOSO, fala('ok dental salvar'), ctx))
    expect(reduzir(I, interpretado(cmd('cancelar')), { ...ctx, tela })).toEqual(reduzir(OCIOSO, fala('ok dental cancelar'), { ...ctx, tela }))
    expect(reduzir(I, interpretado(cmd('parar')), ctx)).toEqual(reduzir(OCIOSO, fala('ok dental parar'), ctx))
    expect(reduzir(I, interpretado(cmd('trocar_modelo', { modelo: 'infantil' })), { ...ctx, tela }))
      .toEqual(reduzir(OCIOSO, fala('ok dental usar modelo infantil'), { ...ctx, tela }))
    expect(reduzir(I, interpretado(cmd('trocar_modelo')), { ...ctx, tela }).efeitos)
      .toEqual([{ tipo: 'aviso', texto: "Qual modelo? Diga 'Ok Dental, usar modelo' e o nome" }])
  })

  it('2: em ouvindoComando a fala é o comando; tique depois de ate → ocioso', () => {
    const O: EstadoVoz = { fase: 'ouvindoComando', ate: 9_000 }
    expect(reduzir(O, fala('salvar'), { ...ctx, tela: anamneseMaria }))
      .toEqual({ estado: { fase: 'executando' }, efeitos: [{ tipo: 'salvarTela' }] })
    expect(reduzir(O, fala('abrir a Maria'), ctx))
      .toEqual({ estado: { fase: 'interpretando' }, efeitos: [{ tipo: 'interpretar', texto: 'abrir a Maria' }] })
    expect(reduzir(O, { tipo: 'tique' }, { ...ctx, agora: 9_000 }).estado).toBe(O)
    expect(reduzir(O, { tipo: 'tique' }, { ...ctx, agora: 9_001 })).toEqual({ estado: OCIOSO, efeitos: [] })
    // todos os painéis têm ate = agora + CONFIRMACAO_MS na entrada
    const d = reduzir({ fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: joao, ate: 5_000 }, fala('confirma'),
      { ...ctx, agora: 3_000, tela: { ...anamneseMaria, sujo: true } })
    expect(d.estado).toMatchObject({ fase: 'confirmandoDescarte', ate: 3_000 + CONFIRMACAO_MS })
  })

  it('3: executando/interpretando/buscando* ignoram fala; ditar/cancelar/trocar ficam em ocioso', () => {
    const ignorados: EstadoVoz[] = [
      { fase: 'executando' }, { fase: 'interpretando' },
      { fase: 'buscandoPaciente', nome: 'Maria', intencao: { tipo: 'abrir' } },
      { fase: 'buscandoHorarios', paciente: maria, dentista: ana, intencao: retorno() },
    ]
    for (const e of ignorados) {
      expect(reduzir(e, fala('ok dental salvar'), { ...ctx, tela: anamneseMaria })).toEqual({ estado: e, efeitos: [] })
    }
    expect(reduzir(OCIOSO, fala('texto'), { ...ctx, tela: anamneseMaria }).estado).toEqual(OCIOSO)
    expect(reduzir(OCIOSO, fala('ok dental cancelar'), { ...ctx, tela: anamneseMaria }).estado).toEqual(OCIOSO)
    expect(reduzir(OCIOSO, fala('ok dental usar modelo x'), { ...ctx, tela: anamneseMaria }).estado).toEqual(OCIOSO)
    expect(reduzir(OCIOSO, fala('ok dental salvar'), { ...ctx, tela: anamneseMaria }).estado).toEqual({ fase: 'executando' })
  })

  it('4: no painel, "Ok Dental" + outro comando abandona o painel e vira comando novo', () => {
    const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 20_000 }
    expect(reduzir(C, fala('ok dental confirma'), ctx).efeitos[0]).toMatchObject({ tipo: 'abrir' })
    expect(reduzir(C, fala('ok dental cancelar'), { ...ctx, tela: anamneseMaria })).toEqual({ estado: OCIOSO, efeitos: [] })
    expect(reduzir(C, fala('ok dental abrir o João'), ctx))
      .toEqual({ estado: { fase: 'interpretando' }, efeitos: [{ tipo: 'interpretar', texto: 'abrir o João' }] })
    expect(reduzir(C, fala('ok dental salvar'), { ...ctx, tela: anamneseMaria }))
      .toEqual({ estado: { fase: 'executando' }, efeitos: [{ tipo: 'salvarTela' }] })
  })

  it('5: no painel, fala sem ativação que não é resposta é ignorada (não dita)', () => {
    const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 20_000 }
    expect(reduzir(C, fala('ela tem alergia a dipirona'), { ...ctx, tela: anamneseMaria })).toEqual({ estado: C, efeitos: [] })
    expect(reduzir(C, fala('salvar'), { ...ctx, tela: anamneseMaria })).toEqual({ estado: C, efeitos: [] })
  })

  it('6: paciente da tela ou da pendência não pede confirmação', () => {
    const naTela = reduzir(I, interpretado(cmd('preencher_anamnese')), { ...ctx, pacienteNaTela: maria })
    expect(naTela).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'abrir', paciente: maria, destino: 'anamnese', modelo: null, dentistaId: null }] })
    const pend = { paciente: joao, dataAlvo: '2027-06-03', dentistaId: 'd1', motivo: null }
    const viaPend = reduzir(I, interpretado(cmd('agendar_retorno')), { ...ctx, dentistas: [ana], pendenciaRetorno: pend })
    expect(viaPend.estado).toMatchObject({ fase: 'buscandoHorarios', paciente: joao, dentista: ana })
  })

  it('7: pendência só sem nome e com tela vazia ou do mesmo paciente; data falada vence', () => {
    const pend = { paciente: maria, dataAlvo: '2027-06-03', dentistaId: 'd2', motivo: 'limpeza' }
    const c2 = { ...ctx, dentistas: [ana, paulo], dentistaDoUsuario: ana, pendenciaRetorno: pend }
    // mesmo paciente na tela + data falada: usa pendência, mas a data falada
    const mesmo = reduzir(I, interpretado(cmd('agendar_retorno', { dataAlvo: '2027-09-01' })), { ...c2, pacienteNaTela: maria })
    expect(mesmo.estado).toEqual({ fase: 'buscandoHorarios', paciente: maria, dentista: paulo, intencao: retorno({ dataAlvo: '2027-09-01', motivo: 'limpeza' }) })
    // outro paciente na tela: ignora a pendência
    const outro = reduzir(I, interpretado(cmd('agendar_retorno', { dataAlvo: '2027-09-01' })), { ...c2, pacienteNaTela: joao })
    expect(outro.estado).toEqual({ fase: 'buscandoHorarios', paciente: joao, dentista: ana, intencao: retorno({ dataAlvo: '2027-09-01', motivo: null }) })
    // outro paciente na tela sem data falada: pergunta a data
    expect(reduzir(I, interpretado(cmd('agendar_retorno')), { ...c2, pacienteNaTela: joao }).efeitos)
      .toEqual([{ tipo: 'aviso', texto: 'Para quando é o retorno?' }])
    // nome falado: busca o paciente, motivo null
    const nome = reduzir(I, interpretado(cmd('agendar_retorno', { paciente: 'Maria', dataAlvo: '2027-09-01' })), c2)
    expect(nome.estado).toEqual({ fase: 'buscandoPaciente', nome: 'Maria', intencao: retorno({ dataAlvo: '2027-09-01', motivo: null }) })
  })

  it('8: escolher dentista → evolução abre; retorno busca horários', () => {
    const ev: EstadoVoz = { fase: 'escolhendoDentista', intencao: { tipo: 'evolucao' }, paciente: maria, lista: [ana, paulo], ate: 20_000 }
    expect(reduzir(ev, fala('dois'), ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'abrir', paciente: maria, destino: 'evolucao', modelo: null, dentistaId: 'd2' }] })
    const rt: EstadoVoz = { fase: 'escolhendoDentista', intencao: retorno(), paciente: maria, lista: [ana, paulo], ate: 20_000 }
    expect(reduzir(rt, fala('um'), ctx)).toEqual({
      estado: { fase: 'buscandoHorarios', paciente: maria, dentista: ana, intencao: retorno() },
      efeitos: [{ tipo: 'buscarHorarios', dentistaId: 'd1', dataAlvo: '2027-06-03', periodo: null }],
    })
  })

  it('9: falhaIa → aviso e ocioso', () => {
    expect(reduzir(I, { tipo: 'falhaIa', mensagem: 'IA indisponível' }, ctx))
      .toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'aviso', texto: 'IA indisponível' }] })
  })
})

describe('correções da revisão (rodada 1)', () => {
  it('fala depois da janela vale como ocioso: "confirma" atrasado não abre', () => {
    const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 20_000 }
    const r = reduzir(C, fala('confirma'), { ...ctx, agora: 20_001 })
    expect(r).toEqual({ estado: OCIOSO, efeitos: [] })
    const H: EstadoVoz = { fase: 'confirmandoHorario', paciente: maria, dentista: ana, intencao: retorno(), oferta: oferta(1), ate: 20_000 }
    expect(reduzir(H, fala('ok dental confirma'), { ...ctx, agora: 20_001 }).efeitos.some((f) => f.tipo === 'marcarRetorno')).toBe(false)
  })
  it('ditado em ouvindoComando depois de ate vai para a tela, não para a IA', () => {
    const O: EstadoVoz = { fase: 'ouvindoComando', ate: 9_000 }
    const r = reduzir(O, fala('paciente relata dor'), { ...ctx, agora: 9_001, tela: anamneseMaria })
    expect(r).toEqual({ estado: OCIOSO, efeitos: [{ tipo: 'ditar', texto: 'paciente relata dor' }] })
  })
  it('"Ok Dental" sozinho no painel mantém o painel, bipa e renova a janela', () => {
    const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 5_000 }
    const r = reduzir(C, fala('Ok Dental'), { ...ctx, agora: 3_000 })
    expect(r).toEqual({ estado: { ...C, ate: 3_000 + CONFIRMACAO_MS }, efeitos: [{ tipo: 'bip' }] })
  })
  it('retorno de outro paciente com tela suja não pede descarte', () => {
    const C: EstadoVoz = { fase: 'confirmandoPaciente', intencao: retorno(), paciente: joao, ate: 20_000 }
    const r = reduzir(C, fala('confirma'), { ...ctx, tela: { ...anamneseMaria, sujo: true }, dentistaDoUsuario: ana, dentistas: [ana] })
    expect(r.estado).toEqual({ fase: 'buscandoHorarios', paciente: joao, dentista: ana, intencao: retorno() })
    expect(r.efeitos.some((f) => f.tipo === 'cancelarTela' || f.tipo === 'aviso')).toBe(false)
  })
  it('dentista casa por início de palavra: "ana" acha Ana Paula, não Luciana', () => {
    const anaPaula = { id: 'd4', nome: 'Dra. Ana Paula' }
    const luciana = { id: 'd5', nome: 'Dra. Luciana Prado' }
    const c2 = { ...ctx, pacienteNaTela: joao, dentistas: [luciana, anaPaula], dentistaDoUsuario: luciana }
    const I: EstadoVoz = { fase: 'interpretando' }
    expect(reduzir(I, interpretado(cmd('agendar_retorno', { dentista: 'Doutora Ana', dataAlvo: '2027-07-01' })), c2).estado)
      .toMatchObject({ fase: 'buscandoHorarios', dentista: anaPaula })
    expect(reduzir(I, interpretado(cmd('agendar_retorno', { dentista: 'dr ana pau', dataAlvo: '2027-07-01' })), c2).estado)
      .toMatchObject({ fase: 'buscandoHorarios', dentista: anaPaula })
    expect(reduzir(I, interpretado(cmd('agendar_retorno', { dentista: 'ciana', dataAlvo: '2027-07-01' })), c2).estado)
      .toMatchObject({ fase: 'escolhendoDentista', lista: [luciana, anaPaula] })
  })
  it('dentista com vários inícios de palavra iguais pergunta entre eles', () => {
    const p1 = { id: 'd6', nome: 'Dr. Paulo Mendes' }
    const p2 = { id: 'd7', nome: 'Dr. Paulo Rocha' }
    const r = reduzir({ fase: 'interpretando' }, interpretado(cmd('agendar_retorno', { dentista: 'Dr. Paulo', dataAlvo: '2027-07-01' })),
      { ...ctx, pacienteNaTela: joao, dentistas: [ana, p1, p2], dentistaDoUsuario: ana })
    expect(r.estado).toMatchObject({ fase: 'escolhendoDentista', lista: [p1, p2] })
  })
})

describe('"sim"/"pode" só confirmam depois de "Ok Dental"', () => {
  const P: EstadoVoz = { fase: 'confirmandoPaciente', intencao: { tipo: 'abrir' }, paciente: maria, ate: 20_000 }
  const D: EstadoVoz = { fase: 'confirmandoDescarte', seguir: { intencao: { tipo: 'abrir' }, paciente: joao }, ate: 20_000 }
  const H: EstadoVoz = { fase: 'confirmandoHorario', paciente: maria, dentista: ana, intencao: retorno(), oferta: oferta(1), ate: 20_000 }

  for (const [nome, estado] of [['confirmandoPaciente', P], ['confirmandoDescarte', D], ['confirmandoHorario', H]] as const) {
    it(`${nome}: "Sim." / "pode" sozinhos não têm efeito`, () => {
      expect(reduzir(estado, fala('Sim.'), ctx)).toEqual({ estado, efeitos: [] })
      expect(reduzir(estado, fala('pode'), ctx)).toEqual({ estado, efeitos: [] })
    })
    it(`${nome}: "ok dental sim" confirma`, () => {
      const r = reduzir(estado, fala('ok dental sim'), ctx)
      expect(r.efeitos.length).toBeGreaterThan(0)
      expect(r.estado).not.toEqual(estado)
    })
  }
  it('"ok dental, pode" marca o retorno; "confirma" sem ativação também', () => {
    expect(reduzir(H, fala('ok dental, pode'), ctx).efeitos[0]).toMatchObject({ tipo: 'marcarRetorno' })
    expect(reduzir(H, fala('confirma'), ctx).efeitos[0]).toMatchObject({ tipo: 'marcarRetorno' })
  })
  it('"ok dental sim" no descarte cancela a tela e segue', () => {
    expect(reduzir(D, fala('ok dental sim'), ctx).efeitos[0]).toEqual({ tipo: 'cancelarTela' })
  })
  it('negar e número continuam valendo sem ativação', () => {
    expect(reduzir(P, fala('não'), ctx).estado).toEqual(OCIOSO)
    const E: EstadoVoz = { fase: 'escolhendoPaciente', intencao: { tipo: 'abrir' }, lista: [maria, joao], ate: 20_000 }
    expect(reduzir(E, fala('dois'), ctx).estado).toMatchObject({ fase: 'confirmandoPaciente', paciente: joao })
  })
})
