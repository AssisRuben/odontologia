// Busca de texto sem diferenciar acento nem maiúsculas ("Andre" acha "André").

/** Minúsculo e sem acentos/cedilha: 'André Conceição' → 'andre conceicao'. */
export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** `texto` contém `termo`, sem diferenciar acento nem maiúsculas. */
export function contemTexto(texto: string, termo: string): boolean {
  return semAcento(texto).includes(semAcento(termo))
}

const VARIANTES: Record<string, string> = {
  a: 'aàáâãäAÀÁÂÃÄ',
  e: 'eèéêëEÈÉÊË',
  i: 'iìíîïIÌÍÎÏ',
  o: 'oòóôõöOÒÓÔÕÖ',
  u: 'uùúûüUÙÚÛÜ',
  c: 'cçCÇ',
  n: 'nñNÑ',
}

const ESPECIAIS = '.^$*+?()[]{}|\\'

/**
 * Expressão regular (POSIX e JS) que acha `termo` com ou sem acento: 'andre' → 'andr[eèéêë…]'.
 * Usada no banco com o filtro `imatch` (sem maiúsculas). Símbolos de expressão regular viram "qualquer caractere".
 */
export function padraoSemAcento(termo: string): string {
  return [...semAcento(termo)]
    .map((ch) => VARIANTES[ch] ? `[${VARIANTES[ch]}]` : ESPECIAIS.includes(ch) ? '.' : ch)
    .join('')
}
