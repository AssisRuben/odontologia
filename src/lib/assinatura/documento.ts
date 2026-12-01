function digito(base: number[], pesos: number[]): number {
  const soma = base.reduce((acc, n, i) => acc + n * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Só dígitos de um CPF (11) ou CNPJ (14) com dígitos verificadores válidos; senão null. */
export function validarCpfCnpj(v: string): string | null {
  const d = (v ?? '').replace(/\D/g, '');
  if ((d.length !== 11 && d.length !== 14) || /^(\d)\1+$/.test(d)) return null;
  const n = d.split('').map(Number);
  if (d.length === 11) {
    const d1 = digito(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = digito([...n.slice(0, 9), d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d1 === n[9] && d2 === n[10] ? d : null;
  }
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const d1 = digito(n.slice(0, 12), p1);
  const d2 = digito([...n.slice(0, 12), d1], [6, ...p1]);
  return d1 === n[12] && d2 === n[13] ? d : null;
}
