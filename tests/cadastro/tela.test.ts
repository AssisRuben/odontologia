import { describe, expect, it } from 'vitest';
import { passoValido, type DadosCadastro } from '@/lib/assinatura/camposCadastro';
import { validarCadastro } from '@/lib/assinatura/cadastro';
import { destinoDoRegister, ehPaginaAuth } from '@/lib/auth/paginasAuth';

const PLANO = '11111111-1111-4111-8111-111111111111';
const dados = (mudar: Partial<DadosCadastro> = {}): DadosCadastro => ({
  planoId: PLANO,
  clinica: { nome: 'Clínica Sorriso Teste', documento: '529.982.247-25', telefone: '(11) 98765-4321', endereco: 'Rua das Flores, 100' },
  voce: { nome: 'Dra. Ana Teste', email: 'ana@exemplo.com', senha: 'senha-forte-1' },
  forma: 'cartao',
  ...mudar,
});

describe('passoValido', () => {
  it('aceita dados completos em todos os passos', () => {
    for (const p of [1, 2, 3, 4] as const) expect(passoValido(p, dados())).toBeNull();
  });
  it('passo 1: exige plano', () => {
    expect(passoValido(1, dados({ planoId: '' }))).toBe('Escolha um plano.');
  });
  it('passo 2: nome, CPF/CNPJ, telefone e endereço, nessa ordem', () => {
    const c = dados().clinica;
    expect(passoValido(2, dados({ clinica: { ...c, nome: 'A' } }))).toBe('Informe o nome da clínica (2 a 120 caracteres).');
    expect(passoValido(2, dados({ clinica: { ...c, documento: '111.111.111-11' } }))).toBe('CPF ou CNPJ inválido.');
    expect(passoValido(2, dados({ clinica: { ...c, telefone: '123' } }))).toBe('Informe o telefone com DDD.');
    expect(passoValido(2, dados({ clinica: { ...c, endereco: 'Rua' } }))).toBe('Informe o endereço (5 a 300 caracteres).');
  });
  it('passo 3: nome, e-mail e senha curta', () => {
    const v = dados().voce;
    expect(passoValido(3, dados({ voce: { ...v, nome: '' } }))).toBe('Informe seu nome (2 a 120 caracteres).');
    expect(passoValido(3, dados({ voce: { ...v, email: 'ana@' } }))).toBe('E-mail inválido.');
    expect(passoValido(3, dados({ voce: { ...v, senha: '1234567' } }))).toBe('A senha precisa ter de 8 a 72 caracteres.');
  });
  it('passo 4: exige a forma de pagamento', () => {
    expect(passoValido(4, dados({ forma: '' }))).toBe('Escolha a forma de pagamento.');
  });
  it('mensagens iguais às do servidor (validarCadastro)', () => {
    const d = dados({ clinica: { ...dados().clinica, documento: '123' } });
    const r = validarCadastro(d);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toBe(passoValido(2, d));
  });
});

describe('páginas de autenticação', () => {
  it('/cadastro, /login e /register ficam abertos sem login', () => {
    expect(ehPaginaAuth('/cadastro')).toBe(true);
    expect(ehPaginaAuth('/login')).toBe(true);
    expect(ehPaginaAuth('/register')).toBe(true);
    expect(ehPaginaAuth('/agenda')).toBe(false);
    expect(ehPaginaAuth('/cadastros')).toBe(false);
  });
  it('/register?plano=x vai para /cadastro?plano=x', () => {
    expect(destinoDoRegister('x')).toBe('/cadastro?plano=x');
    expect(destinoDoRegister(['a b', 'c'])).toBe('/cadastro?plano=a%20b');
    expect(destinoDoRegister(undefined)).toBe('/cadastro');
  });
});
