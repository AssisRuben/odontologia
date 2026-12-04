/**
 * Ok Dental ligado depois de (re)consultar a conexão de IA. Uma falha de rede ou do servidor não é
 * "a clínica desligou": mantém o que já se sabia, e só desliga se ainda não havia resposta nenhuma.
 */
export function ligadoApos(
  anterior: boolean | null,
  resposta: { conectado?: boolean; vozComando?: boolean } | 'falha',
): boolean {
  if (resposta === 'falha') return anterior ?? false
  return resposta.conectado === true && resposta.vozComando === true
}
