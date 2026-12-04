// Máquina de estados do "Ok Dental": decide o que cada fala/evento faz. Pura (o relógio vem em ctx.agora).

import type { Comando } from '@/lib/ia/comando/esquema'
import { comandoLocal, normalizarFala, separarAtivacao, type ComandoLocal } from './texto'

export type PacienteVoz = { id: string; nome: string; idade: number | null }
export type DentistaVoz = { id: string; nome: string }
export type OfertaVoz = { n: number; start: string; end: string; professional_id: string; texto: string }
export type Intencao =
  | { tipo: 'abrir' } | { tipo: 'anamnese'; modelo: string | null } | { tipo: 'evolucao' }
  | { tipo: 'retorno'; dataAlvo: string | null; periodo: 'manha' | 'tarde' | null; dentista: string | null; motivo: string | null }
export type Tela = { tipo: 'anamnese' | 'evolucao'; pacienteId: string; sujo: boolean; precisaOrganizar: boolean } | null

type Retorno = Extract<Intencao, { tipo: 'retorno' }>
type FluxoRetorno = { paciente: PacienteVoz; dentista: DentistaVoz; intencao: Retorno }

export type EstadoVoz =
  | { fase: 'ocioso' }
  | { fase: 'pausado' }
  | { fase: 'ouvindoComando'; ate: number }
  | { fase: 'interpretando' }
  | { fase: 'buscandoPaciente'; intencao: Intencao; nome: string }
  | { fase: 'escolhendoPaciente'; intencao: Intencao; lista: PacienteVoz[]; ate: number }
  | { fase: 'confirmandoPaciente'; intencao: Intencao; paciente: PacienteVoz; ate: number }
  | { fase: 'confirmandoDescarte'; seguir: { intencao: Intencao; paciente: PacienteVoz }; ate: number }
  | { fase: 'escolhendoDentista'; intencao: Intencao; paciente: PacienteVoz; lista: DentistaVoz[]; ate: number }
  | { fase: 'buscandoHorarios'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Retorno }
  | { fase: 'escolhendoHorario'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Retorno; ofertas: OfertaVoz[]; ate: number }
  | { fase: 'confirmandoHorario'; paciente: PacienteVoz; dentista: DentistaVoz; intencao: Retorno; oferta: OfertaVoz; ate: number }
  | { fase: 'executando'; retorno?: FluxoRetorno; organizando?: true } // aguardando salvar/organizar/marcar terminar

export type ContextoVoz = {
  agora: number
  tela: Tela                       // alvo registrado pela tela aberta
  pacienteNaTela: PacienteVoz | null
  dentistaDoUsuario: DentistaVoz | null
  dentistas: DentistaVoz[]
  pendenciaRetorno: { paciente: PacienteVoz; dataAlvo: string; dentistaId: string; motivo: string | null } | null
}

export type EventoVoz =
  | { tipo: 'fala'; texto: string }               // resultado final do reconhecedor
  | { tipo: 'tique' }                              // relógio (expirar janelas)
  | { tipo: 'pausar' } | { tipo: 'retomar' }
  | { tipo: 'interpretado'; comando: Comando } | { tipo: 'falhaIa'; mensagem: string }
  | { tipo: 'pacientes'; lista: PacienteVoz[] }
  | { tipo: 'horarios'; ofertas: OfertaVoz[] } | { tipo: 'concluido'; mensagem: string } | { tipo: 'falhou'; mensagem: string; reofertar?: boolean }

export type EfeitoVoz =
  | { tipo: 'bip' } | { tipo: 'aviso'; texto: string }
  | { tipo: 'interpretar'; texto: string }
  | { tipo: 'buscarPacientes'; nome: string }
  | { tipo: 'ditar'; texto: string }
  | { tipo: 'abrir'; paciente: PacienteVoz; destino: 'ficha' | 'anamnese' | 'evolucao'; modelo: string | null; dentistaId: string | null }
  | { tipo: 'organizarTela' } | { tipo: 'salvarTela' } | { tipo: 'cancelarTela' } | { tipo: 'trocarModelo'; nome: string }
  | { tipo: 'buscarHorarios'; dentistaId: string; dataAlvo: string; periodo: 'manha' | 'tarde' | null }
  | { tipo: 'marcarRetorno'; pacienteId: string; oferta: OfertaVoz; motivo: string | null }
  | { tipo: 'pararEscuta' }

export const CONFIRMACAO_MS = 15_000
export const COMANDO_MS = 8_000

const MAX_PACIENTES = 5

const TXT = {
  organizar: "Confira o que a IA preencheu e diga 'Ok Dental, salvar'",
  nadaSalvar: 'Nada aberto para salvar',
  nadaCancelar: 'Nada aberto para cancelar',
  semAnamnese: 'Abra uma anamnese para trocar o modelo',
  qualModelo: "Qual modelo? Diga 'Ok Dental, usar modelo' e o nome",
  qualPaciente: "Qual paciente? Diga 'Ok Dental' e o nome",
  paraQuando: 'Para quando é o retorno?',
  naoEntendi: 'Não entendi o comando',
  semHorarios: 'Não há horários livres perto dessa data',
  semDentistas: 'Nenhum dentista cadastrado',
}

type Resultado = { estado: EstadoVoz; efeitos: EfeitoVoz[] }
type Painel = Extract<EstadoVoz, { fase:
  'escolhendoPaciente' | 'confirmandoPaciente' | 'confirmandoDescarte' | 'escolhendoDentista' | 'escolhendoHorario' | 'confirmandoHorario' }>
type Controle = Extract<ComandoLocal, { tipo: 'salvar' | 'cancelar' | 'parar' | 'trocarModelo' }>
type Resposta = Extract<ComandoLocal, { tipo: 'confirmar' | 'negar' | 'numero' | 'cancelar' }>

const OCIOSO: EstadoVoz = { fase: 'ocioso' }
const ir = (estado: EstadoVoz, efeitos: EfeitoVoz[] = []): Resultado => ({ estado, efeitos })
const aviso = (texto: string): EfeitoVoz => ({ tipo: 'aviso', texto })

export function reduzir(estado: EstadoVoz, evento: EventoVoz, ctx: ContextoVoz): { estado: EstadoVoz; efeitos: EfeitoVoz[] } {
  const fica = ir(estado)
  if (estado.fase === 'pausado') return evento.tipo === 'retomar' ? ir(OCIOSO) : fica

  switch (evento.tipo) {
    case 'pausar':
      return ir({ fase: 'pausado' }, [{ tipo: 'pararEscuta' }])
    case 'retomar':
      return fica
    case 'tique':
      return 'ate' in estado && ctx.agora > estado.ate ? ir(OCIOSO) : fica
    case 'fala':
      // Janela vencida conta como ociosa mesmo antes do próximo tique: "confirma" atrasado não confirma.
      return fala('ate' in estado && ctx.agora > estado.ate ? OCIOSO : estado, evento.texto, ctx)
    case 'interpretado':
      return estado.fase === 'interpretando' ? interpretado(evento.comando, ctx) : fica
    case 'falhaIa':
      return estado.fase === 'interpretando' ? ir(OCIOSO, [aviso(evento.mensagem)]) : fica
    case 'pacientes':
      return estado.fase === 'buscandoPaciente' ? pacientes(estado, evento.lista, ctx) : fica
    case 'horarios':
      if (estado.fase !== 'buscandoHorarios') return fica
      if (evento.ofertas.length === 0) return ir(OCIOSO, [aviso(TXT.semHorarios)])
      return ir({
        fase: 'escolhendoHorario', paciente: estado.paciente, dentista: estado.dentista, intencao: estado.intencao,
        ofertas: evento.ofertas, ate: ctx.agora + CONFIRMACAO_MS,
      })
    case 'concluido':
      if (estado.fase !== 'executando') return fica
      // Organizou para salvar: só agora pede para conferir (se falhar, só o erro aparece).
      return ir(OCIOSO, [aviso(estado.organizando ? TXT.organizar : evento.mensagem), { tipo: 'bip' }])
    case 'falhou':
      // Busca que falhou (rede, prazo) também fecha: nenhuma fase de espera fica presa.
      if (estado.fase === 'buscandoPaciente' || estado.fase === 'buscandoHorarios') return ir(OCIOSO, [aviso(evento.mensagem)])
      if (estado.fase !== 'executando') return fica
      if (evento.reofertar && estado.retorno) {
        const { paciente, dentista, intencao } = estado.retorno
        return buscarHorarios(paciente, dentista, intencao, [aviso(evento.mensagem)])
      }
      return ir(OCIOSO, [aviso(evento.mensagem)])
  }
}

// ── fala ──────────────────────────────────────────────────────────────────────

function fala(estado: EstadoVoz, texto: string, ctx: ContextoVoz): Resultado {
  switch (estado.fase) {
    case 'ocioso': {
      const s = separarAtivacao(texto)
      if (!s.ativou) {
        const t = texto.trim()
        return ir(OCIOSO, ctx.tela && t ? [{ tipo: 'ditar', texto: t }] : [])
      }
      const ditou = Boolean(s.antes && ctx.tela)
      return comando(s.depois, ctx, ditou ? [{ tipo: 'ditar', texto: s.antes }] : [], ditou)
    }
    case 'ouvindoComando': {
      const s = separarAtivacao(texto)
      if (!s.ativou && !s.antes) return ir(estado)
      return comando(s.ativou ? s.depois : s.antes, ctx, [], false)
    }
    case 'escolhendoPaciente': case 'confirmandoPaciente': case 'confirmandoDescarte':
    case 'escolhendoDentista': case 'escolhendoHorario': case 'confirmandoHorario':
      return falaNoPainel(estado, texto, ctx)
    default:
      return ir(estado) // interpretando, buscando*, executando
  }
}

/** Texto depois do "Ok Dental": comando local de controle direto; o resto vai para a IA. */
function comando(texto: string, ctx: ContextoVoz, efeitos: EfeitoVoz[], ditouAgora: boolean): Resultado {
  if (!texto) return ir({ fase: 'ouvindoComando', ate: ctx.agora + COMANDO_MS }, [...efeitos, { tipo: 'bip' }])
  const local = comandoLocal(texto)
  if (local && (local.tipo === 'salvar' || local.tipo === 'cancelar' || local.tipo === 'parar' || local.tipo === 'trocarModelo')) {
    return controle(local, ctx, efeitos, ditouAgora)
  }
  return ir({ fase: 'interpretando' }, [...efeitos, { tipo: 'interpretar', texto }])
}

function controle(c: Controle, ctx: ContextoVoz, efeitos: EfeitoVoz[], ditouAgora: boolean): Resultado {
  const tela = ctx.tela
  switch (c.tipo) {
    case 'salvar':
      if (!tela) return ir(OCIOSO, [...efeitos, aviso(TXT.nadaSalvar)])
      // Ditado novo nesta mesma fala também exige organizar e mostrar antes de gravar.
      if (tela.precisaOrganizar || ditouAgora) {
        return ir({ fase: 'executando', organizando: true }, [...efeitos, { tipo: 'organizarTela' }])
      }
      return ir({ fase: 'executando' }, [...efeitos, { tipo: 'salvarTela' }])
    case 'cancelar':
      return ir(OCIOSO, [...efeitos, tela ? { tipo: 'cancelarTela' } : aviso(TXT.nadaCancelar)])
    case 'parar':
      return ir({ fase: 'pausado' }, [...efeitos, { tipo: 'pararEscuta' }])
    case 'trocarModelo':
      if (tela?.tipo !== 'anamnese') return ir(OCIOSO, [...efeitos, aviso(TXT.semAnamnese)])
      if (!c.nome) return ir(OCIOSO, [...efeitos, aviso(TXT.qualModelo)])
      return ir(OCIOSO, [...efeitos, { tipo: 'trocarModelo', nome: c.nome }])
  }
}

/**
 * Painéis: responde com ou sem "Ok Dental"; outro comando com "Ok Dental" abandona o painel.
 * Sem "Ok Dental" só confirma/confirmo/confirmar confirmam; "sim"/"pode" exigem a ativação na mesma fala.
 */
function falaNoPainel(estado: Painel, texto: string, ctx: ContextoVoz): Resultado {
  const s = separarAtivacao(texto)
  const c = comandoLocal(s.ativou ? s.depois : s.antes, { comAtivacao: s.ativou })
  if (c && (c.tipo === 'confirmar' || c.tipo === 'negar' || c.tipo === 'numero' || c.tipo === 'cancelar')) {
    return responder(estado, c, ctx)
  }
  if (s.ativou && !s.depois) return ir({ ...estado, ate: ctx.agora + CONFIRMACAO_MS }, [{ tipo: 'bip' }])
  if (s.ativou) return comando(s.depois, ctx, [], false)
  return ir(estado)
}

function responder(estado: Painel, c: Resposta, ctx: ContextoVoz): Resultado {
  if (c.tipo === 'negar' || c.tipo === 'cancelar') return ir(OCIOSO)
  const ate = ctx.agora + CONFIRMACAO_MS
  const n = c.tipo === 'numero' ? c.n : 0
  const confirmou = c.tipo === 'confirmar'

  switch (estado.fase) {
    case 'escolhendoPaciente': {
      const paciente = estado.lista[n - 1]
      if (!paciente) return foraDaLista(estado, estado.lista.length)
      return ir({ fase: 'confirmandoPaciente', intencao: estado.intencao, paciente, ate })
    }
    case 'escolhendoDentista': {
      const dentista = estado.lista[n - 1]
      if (!dentista) return foraDaLista(estado, estado.lista.length)
      return comDentista(estado.intencao, estado.paciente, dentista, [])
    }
    case 'escolhendoHorario': {
      const oferta = estado.ofertas.find((o) => o.n === n)
      if (!oferta) return foraDaLista(estado, estado.ofertas.length)
      return ir(
        { fase: 'confirmandoHorario', paciente: estado.paciente, dentista: estado.dentista, intencao: estado.intencao, oferta, ate },
        [aviso(`Marcar ${oferta.texto}? Diga 'confirma'`)],
      )
    }
    case 'confirmandoPaciente':
      return confirmou ? seguir(estado.intencao, estado.paciente, ctx, [], true) : ir(estado)
    case 'confirmandoDescarte':
      return confirmou ? seguir(estado.seguir.intencao, estado.seguir.paciente, ctx, [{ tipo: 'cancelarTela' }], false) : ir(estado)
    case 'confirmandoHorario': {
      if (!confirmou) return ir(estado)
      const { paciente, dentista, intencao, oferta } = estado
      return ir(
        { fase: 'executando', retorno: { paciente, dentista, intencao } },
        [{ tipo: 'marcarRetorno', pacienteId: paciente.id, oferta, motivo: intencao.motivo }],
      )
    }
  }
}

function foraDaLista(estado: EstadoVoz, total: number): Resultado {
  return ir(estado, [aviso(`Diga um número de 1 a ${total}`)])
}

// ── comando interpretado pela IA ──────────────────────────────────────────────

function interpretado(c: Comando, ctx: ContextoVoz): Resultado {
  switch (c.acao) {
    case 'salvar': case 'cancelar': case 'parar':
      return controle({ tipo: c.acao }, ctx, [], false)
    case 'trocar_modelo':
      return controle({ tipo: 'trocarModelo', nome: c.modelo ?? '' }, ctx, [], false)
    case 'desconhecido':
      return ir(OCIOSO, [aviso(TXT.naoEntendi)])
    case 'abrir_paciente':
      return acaoDePaciente({ tipo: 'abrir' }, c, ctx)
    case 'preencher_anamnese':
      return acaoDePaciente({ tipo: 'anamnese', modelo: c.modelo }, c, ctx)
    case 'registrar_evolucao':
      return acaoDePaciente({ tipo: 'evolucao' }, c, ctx)
    case 'agendar_retorno':
      return acaoDePaciente({ tipo: 'retorno', dataAlvo: c.dataAlvo, periodo: c.periodo, dentista: c.dentista, motivo: null }, c, ctx)
  }
}

function acaoDePaciente(intencao: Intencao, c: Comando, ctx: ContextoVoz): Resultado {
  const pend = ctx.pendenciaRetorno
  if (intencao.tipo === 'retorno' && !c.paciente && pend && (!ctx.pacienteNaTela || ctx.pacienteNaTela.id === pend.paciente.id)) {
    // Pendência de retorno da evolução: paciente, data (se não falada), dentista e motivo dela. Já está na tela.
    return seguir({ ...intencao, dataAlvo: c.dataAlvo ?? pend.dataAlvo, motivo: pend.motivo }, pend.paciente, ctx, [], true)
  }
  if (intencao.tipo === 'retorno' && !intencao.dataAlvo) return ir(OCIOSO, [aviso(TXT.paraQuando)])
  if (c.paciente) return ir({ fase: 'buscandoPaciente', intencao, nome: c.paciente }, [{ tipo: 'buscarPacientes', nome: c.paciente }])
  if (ctx.pacienteNaTela) return seguir(intencao, ctx.pacienteNaTela, ctx, [], true) // já está na tela: sem confirmar
  return ir(OCIOSO, [aviso(TXT.qualPaciente)])
}

function pacientes(estado: Extract<EstadoVoz, { fase: 'buscandoPaciente' }>, lista: PacienteVoz[], ctx: ContextoVoz): Resultado {
  const ate = ctx.agora + CONFIRMACAO_MS
  if (lista.length === 0) return ir(OCIOSO, [aviso(`Não encontrei "${estado.nome}"`)])
  if (lista.length === 1) return ir({ fase: 'confirmandoPaciente', intencao: estado.intencao, paciente: lista[0], ate })
  return ir({ fase: 'escolhendoPaciente', intencao: estado.intencao, lista: lista.slice(0, MAX_PACIENTES), ate })
}

// ── seguir com o paciente confirmado ──────────────────────────────────────────

function seguir(intencao: Intencao, paciente: PacienteVoz, ctx: ContextoVoz, efeitos: EfeitoVoz[], checarDescarte: boolean): Resultado {
  const tela = ctx.tela
  // Retorno não abre tela: não há o que descartar.
  if (checarDescarte && intencao.tipo !== 'retorno' && tela?.sujo && tela.pacienteId !== paciente.id) {
    const oque = tela.tipo === 'anamnese' ? 'anamnese' : 'evolução'
    return ir(
      { fase: 'confirmandoDescarte', seguir: { intencao, paciente }, ate: ctx.agora + CONFIRMACAO_MS },
      [...efeitos, aviso(`Há ${oque} não salva. Diga 'confirma' para descartar`)],
    )
  }
  switch (intencao.tipo) {
    case 'abrir':
      return ir(OCIOSO, [...efeitos, abrir(paciente, 'ficha', null, null)])
    case 'anamnese':
      return ir(OCIOSO, [...efeitos, abrir(paciente, 'anamnese', intencao.modelo, null)])
    case 'evolucao':
      return ctx.dentistaDoUsuario
        ? comDentista(intencao, paciente, ctx.dentistaDoUsuario, efeitos)
        : escolherDentista(intencao, paciente, ctx.dentistas, ctx, efeitos)
    case 'retorno': {
      if (intencao.dentista) {
        // Nome falado que não casa com exatamente um dentista: pergunta, não cai no padrão.
        const achados = dentistasCom(intencao.dentista, ctx.dentistas)
        if (achados.length === 1) return comDentista(intencao, paciente, achados[0], efeitos)
        return escolherDentista(intencao, paciente, achados.length > 1 ? achados : ctx.dentistas, ctx, efeitos)
      }
      const pend = ctx.pendenciaRetorno
      const daPendencia = pend && pend.paciente.id === paciente.id ? ctx.dentistas.find((d) => d.id === pend.dentistaId) : undefined
      const dentista = daPendencia ?? ctx.dentistaDoUsuario
      return dentista
        ? comDentista(intencao, paciente, dentista, efeitos)
        : escolherDentista(intencao, paciente, ctx.dentistas, ctx, efeitos)
    }
  }
}

function abrir(paciente: PacienteVoz, destino: 'ficha' | 'anamnese' | 'evolucao', modelo: string | null, dentistaId: string | null): EfeitoVoz {
  return { tipo: 'abrir', paciente, destino, modelo, dentistaId }
}

function escolherDentista(intencao: Intencao, paciente: PacienteVoz, lista: DentistaVoz[], ctx: ContextoVoz, efeitos: EfeitoVoz[]): Resultado {
  if (lista.length === 0) return ir(OCIOSO, [...efeitos, aviso(TXT.semDentistas)])
  return ir({ fase: 'escolhendoDentista', intencao, paciente, lista, ate: ctx.agora + CONFIRMACAO_MS }, efeitos)
}

function comDentista(intencao: Intencao, paciente: PacienteVoz, dentista: DentistaVoz, efeitos: EfeitoVoz[]): Resultado {
  if (intencao.tipo === 'retorno') return buscarHorarios(paciente, dentista, intencao, efeitos)
  return ir(OCIOSO, [...efeitos, abrir(paciente, 'evolucao', null, dentista.id)])
}

function buscarHorarios(paciente: PacienteVoz, dentista: DentistaVoz, intencao: Retorno, efeitos: EfeitoVoz[]): Resultado {
  if (!intencao.dataAlvo) return ir(OCIOSO, [...efeitos, aviso(TXT.paraQuando)])
  return ir(
    { fase: 'buscandoHorarios', paciente, dentista, intencao },
    [...efeitos, { tipo: 'buscarHorarios', dentistaId: dentista.id, dataAlvo: intencao.dataAlvo, periodo: intencao.periodo }],
  )
}

const TITULOS = new Set(['dr', 'dra', 'doutor', 'doutora'])

/** Dentistas em que cada palavra falada é início de alguma palavra do nome (sem acento; ignora títulos). */
function dentistasCom(falado: string, dentistas: DentistaVoz[]): DentistaVoz[] {
  const termos = normalizarFala(falado).split(' ').filter((t) => t && !TITULOS.has(t))
  if (termos.length === 0) return []
  return dentistas.filter((d) => {
    const palavras = normalizarFala(d.nome).split(' ')
    return termos.every((t) => palavras.some((p) => p.startsWith(t)))
  })
}
