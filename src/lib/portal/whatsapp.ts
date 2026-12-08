/**
 * Link "Falar com a clínica" (wa.me) a partir do telefone da clínica (clinics.phone).
 * O wa.me exige o código do país: 10 dígitos (fixo) ou 11 (celular) ganham o 55;
 * 12–13 dígitos começando em 55 já estão completos. Qualquer outra coisa → null
 * (a tela mostra só o texto, sem link). Fixo continua válido: a clínica pode ter
 * WhatsApp Business num número fixo.
 */
export function waMe(phone: string | null | undefined): string | null {
  let digits = (phone ?? '').replace(/\D/g, '')
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '')
  if (digits.length === 10 || digits.length === 11) return `https://wa.me/55${digits}`
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) return `https://wa.me/${digits}`
  return null
}
