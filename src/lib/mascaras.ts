// Máscaras dos campos de CPF, CNPJ e telefone. Só mudam o que aparece na tela:
// o banco guarda só os dígitos (use soDigitos ao salvar).

export function soDigitos(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '')
}

/** Encaixa os dígitos nos grupos, com o separador antes de cada grupo depois do primeiro. */
function agrupar(d: string, grupos: [tamanho: number, separador: string][]): string {
  let saida = ''
  let i = 0
  for (const [tamanho, separador] of grupos) {
    if (i >= d.length) break
    saida += (i > 0 ? separador : '') + d.slice(i, i + tamanho)
    i += tamanho
  }
  return saida
}

/** 000.000.000-00, aos poucos enquanto se digita. */
export function mascaraCpf(v: string | null | undefined): string {
  return agrupar(soDigitos(v).slice(0, 11), [[3, ''], [3, '.'], [3, '.'], [2, '-']])
}

/** 00.000.000/0000-00, aos poucos enquanto se digita. */
export function mascaraCnpj(v: string | null | undefined): string {
  return agrupar(soDigitos(v).slice(0, 14), [[2, ''], [3, '.'], [3, '.'], [4, '/'], [2, '-']])
}

/** CPF até 11 dígitos; CNPJ a partir do 12º. */
export function mascaraCpfCnpj(v: string | null | undefined): string {
  return soDigitos(v).length > 11 ? mascaraCnpj(v) : mascaraCpf(v)
}

/** (00) 0000-0000 ou (00) 00000-0000; tira o 55 do país se vier colado. */
export function mascaraTelefone(v: string | null | undefined): string {
  let d = soDigitos(v)
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2)
  d = d.slice(0, 11)
  if (!d) return ''
  const ddd = `(${d.slice(0, 2)}`
  if (d.length <= 2) return ddd
  const numero = d.slice(2)
  const antes = numero.length === 9 ? 5 : 4
  return `${ddd}) ${agrupar(numero, [[antes, ''], [5, '-']])}`
}

// Para mostrar o que veio do banco: só formata quando é um número completo, sem texto junto
// (ex.: "ramal 2"); senão mostra como foi gravado.
const SO_NUMERO = /^[\d\s()+.\-/]*$/

export function exibirTelefone(v: string | null | undefined): string {
  const s = (v ?? '').trim()
  let d = soDigitos(s)
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2)
  return SO_NUMERO.test(s) && (d.length === 10 || d.length === 11) ? mascaraTelefone(d) : s
}

export function exibirCpfCnpj(v: string | null | undefined): string {
  const s = (v ?? '').trim()
  const n = soDigitos(s).length
  return SO_NUMERO.test(s) && (n === 11 || n === 14) ? mascaraCpfCnpj(s) : s
}
