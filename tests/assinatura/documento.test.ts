import { describe, expect, it } from 'vitest';
import { validarCpfCnpj } from '@/lib/assinatura/documento';

describe('validarCpfCnpj', () => {
  it('aceita CPF e CNPJ válidos e devolve só dígitos', () => {
    expect(validarCpfCnpj('529.982.247-25')).toBe('52998224725');
    expect(validarCpfCnpj('11.222.333/0001-81')).toBe('11222333000181');
  });
  it('rejeita repetidos, dígito errado e tamanho errado', () => {
    expect(validarCpfCnpj('111.111.111-11')).toBeNull();
    expect(validarCpfCnpj('529.982.247-26')).toBeNull();
    expect(validarCpfCnpj('123')).toBeNull();
  });
});
