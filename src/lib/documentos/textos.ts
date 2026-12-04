import { formatCpf } from '@/lib/payments/cpf'
import { dataCurta, idadeEm, porExtenso } from './formatar'
import { textoReceita, type ItemReceita } from './receitas'

type Pessoa = { nome: string; cpf: string | null }
type Base = { paciente: Pessoa & { nascimento?: string | null; sexo?: string | null }; data: string }

export type DadosDocumento =
  | (Base & { tipo: 'atestado_afastamento'; dias: number; inicio: string; cid: string | null; cidAutorizado: boolean })
  | (Base & { tipo: 'atestado_periodo'; horaInicio: string; horaFim: string; repouso: 'turno' | 'dia' })
  | (Base & { tipo: 'declaracao_comparecimento'; horaInicio: string; horaFim: string })
  | (Base & { tipo: 'declaracao_acompanhante'; horaInicio: string; horaFim: string; acompanhante: Pessoa })
  | (Base & { tipo: 'receituario'; itens: ItemReceita[] })

/** "Nome, CPF 000.000.000-00" ou só "Nome" quando não há CPF. */
function pessoa(p: Pessoa): string {
  const nome = p.nome.trim()
  const cpf = (p.cpf ?? '').trim()
  return /\d/.test(cpf) ? `${nome}, CPF ${formatCpf(cpf)}` : nome
}

export function montarTexto(d: DadosDocumento): string {
  switch (d.tipo) {
    case 'atestado_afastamento': {
      let t = `Atesto, para os devidos fins, que ${pessoa(d.paciente)}, esteve sob meus cuidados profissionais em ${dataCurta(d.data)} e necessita de ${d.dias} (${porExtenso(d.dias)}) ${d.dias === 1 ? 'dia' : 'dias'} de afastamento de suas atividades, a partir de ${dataCurta(d.inicio)}.`
      const cid = (d.cid ?? '').trim()
      if (d.cidAutorizado && cid) t += `\n\nCID: ${cid}`
      return t
    }
    case 'atestado_periodo':
      return `Atesto, para os devidos fins, que ${pessoa(d.paciente)}, esteve sob meus cuidados profissionais no dia ${dataCurta(d.data)}, das ${d.horaInicio} às ${d.horaFim}, necessitando de repouso no restante do ${d.repouso}.`
    case 'declaracao_comparecimento':
      return `Declaro, para os devidos fins, que ${pessoa(d.paciente)}, compareceu a esta clínica no dia ${dataCurta(d.data)}, das ${d.horaInicio} às ${d.horaFim}, para atendimento odontológico.`
    case 'declaracao_acompanhante':
      return `Declaro, para os devidos fins, que ${pessoa(d.acompanhante)}, esteve nesta clínica no dia ${dataCurta(d.data)}, das ${d.horaInicio} às ${d.horaFim}, acompanhando ${d.paciente.nome.trim()} em atendimento odontológico.`
    case 'receituario': {
      const idade = idadeEm(d.paciente.nascimento, d.data)
      const sexo = (d.paciente.sexo ?? '').trim()
      const extras = [
        idade !== null ? `Idade: ${idade} ${idade === 1 ? 'ano' : 'anos'}` : '',
        sexo ? `Sexo: ${sexo}` : '',
      ].filter(Boolean).join(' · ')
      return `Paciente: ${d.paciente.nome.trim()}\n${extras ? `${extras}\n` : ''}\n${textoReceita(d.itens)}`
    }
  }
}

function validarHorarios(inicio: string, fim: string): string | null {
  if (!inicio || !fim) return 'Informe os horários.'
  if (fim <= inicio) return 'O horário de saída precisa ser depois do de chegada.'
  return null
}

export function validarDados(d: DadosDocumento): string | null {
  switch (d.tipo) {
    case 'atestado_afastamento':
      if (!Number.isInteger(d.dias) || d.dias <= 0) return 'Informe quantos dias de afastamento.'
      return d.dias > 365 ? 'Informe até 365 dias de afastamento.' : null
    case 'atestado_periodo':
    case 'declaracao_comparecimento':
      return validarHorarios(d.horaInicio, d.horaFim)
    case 'declaracao_acompanhante':
      if (!d.acompanhante.nome.trim()) return 'Informe o nome do acompanhante.'
      return validarHorarios(d.horaInicio, d.horaFim)
    case 'receituario':
      return d.itens.some((i) => i.medicamento.trim() !== '') ? null : 'Inclua pelo menos um medicamento.'
  }
}
