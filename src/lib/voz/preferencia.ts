const PREFIXO = 'okdental:'

export function chaveVoz(clinicId: string, userId: string): string {
  return `${PREFIXO}${clinicId}:${userId}`
}

/** O "Ok Dental" está ligado neste computador para esta clínica e este usuário? */
export function lerVozAtiva(storage: Pick<Storage, 'getItem'>, clinicId: string | null, userId: string | null): boolean {
  if (!clinicId || !userId) return false
  try {
    return storage.getItem(chaveVoz(clinicId, userId)) === '1'
  } catch {
    return false
  }
}

export function gravarVozAtiva(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  clinicId: string | null,
  userId: string | null,
  ativo: boolean,
): void {
  if (!clinicId || !userId) return
  try {
    if (ativo) storage.setItem(chaveVoz(clinicId, userId), '1')
    else storage.removeItem(chaveVoz(clinicId, userId))
  } catch {
    // armazenamento indisponível: a preferência só não persiste
  }
}

/** Remove toda preferência do Ok Dental (chamado antes de sair da conta). */
export function limparPreferenciaVoz(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
  try {
    const chaves: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k && k.startsWith(PREFIXO)) chaves.push(k)
    }
    chaves.forEach((k) => storage.removeItem(k))
  } catch {
    // ignora
  }
}
