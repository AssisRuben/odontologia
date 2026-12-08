// Resposta da função excluir_paciente (supabase/2026-12-03-excluir-paciente.sql) e o texto para a tela.

export type RespostaExclusao =
  | { ok: true }
  | { ok: false; motivo: 'nao_encontrado' | 'sem_permissao' | 'tem_historico'; tabelas?: string[] }

const ROTULOS: Record<string, string> = {
  appointments: 'consultas',
  evolutions: 'evoluções',
  anamneses: 'anamneses',
  treatments: 'tratamentos',
  budgets: 'orçamentos',
  payments: 'pagamentos',
  documents: 'documentos',
  issued_documents: 'documentos emitidos',
  insurance_guides: 'guias de convênio',
  prosthetics: 'próteses',
  messages: 'mensagens de WhatsApp',
  conversations: 'conversas de WhatsApp',
  payment_customers: 'cadastro de cobrança',
  legacy_payments: 'pagamentos importados',
  import_links: 'dados importados',
}

function emLista(itens: string[]): string {
  return itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

/** Texto explicando por que o paciente não foi excluído; null quando foi. */
export function mensagemExclusao(r: RespostaExclusao): string | null {
  if (r.ok) return null
  if (r.motivo === 'sem_permissao') return 'Você não tem permissão para excluir pacientes.'
  if (r.motivo === 'nao_encontrado') return 'Este paciente não foi encontrado. Ele pode já ter sido excluído.'
  const nomes = [...new Set((r.tabelas ?? []).map((t) => ROTULOS[t] ?? 'outros registros'))]
  const oque = nomes.length ? emLista(nomes) : 'registros'
  return `Não dá para excluir: este paciente já tem ${oque}. Use o cadastro que tem o histórico.`
}
