import { describe, expect, it } from 'vitest';
import { MODULOS, type Permissoes } from '@/lib/acesso/modulos';
import { CARGOS_PRONTOS, PERMISSOES_DONO } from '@/lib/acesso/cargosProntos';
import { abaPermitida, estadoDoAcesso, primeiraRotaPermitida, rotaPermitida } from '@/lib/acesso/tela';

const rec = CARGOS_PRONTOS.find((c) => c.nome === 'Recepcionista')!.permissoes;
const dent = CARGOS_PRONTOS.find((c) => c.nome === 'Dentista')!.permissoes;
const tudoNone = Object.fromEntries(MODULOS.map((m) => [m, 'none'])) as Permissoes;

const base = {
  clinic_id: 'c1',
  clinic_name: 'Clínica Teste',
  role_id: 'r1',
  role_name: 'Recepcionista',
  is_owner: false,
  active: true,
  professional_id: null,
  professional_name: null,
};

describe('estadoDoAcesso', () => {
  it('sem vínculo', () => {
    expect(estadoDoAcesso(null)).toBe('sem-clinica');
    expect(estadoDoAcesso(undefined)).toBe('sem-clinica');
  });
  it('desativado', () => {
    expect(estadoDoAcesso({ ...base, active: false, permissoes: rec })).toBe('desativado');
  });
  it('cargo sem nenhum módulo', () => {
    expect(estadoDoAcesso({ ...base, permissoes: tudoNone })).toBe('sem-modulos');
    expect(estadoDoAcesso({ ...base, permissoes: {} })).toBe('sem-modulos');
    expect(estadoDoAcesso({ ...base, permissoes: null })).toBe('sem-modulos');
  });
  it('Dono passa mesmo sem módulos', () => {
    expect(estadoDoAcesso({ ...base, is_owner: true, permissoes: tudoNone })).toBe('ok');
  });
  it('cargo com algum módulo', () => {
    expect(estadoDoAcesso({ ...base, permissoes: { financeiro: 'read' } })).toBe('ok');
  });
});

describe('rotaPermitida', () => {
  it('dentista não vê o financeiro', () => {
    expect(rotaPermitida('/financeiro', dent, false)).toBe(false);
    expect(rotaPermitida('/agenda', dent, false)).toBe(true);
  });
  it('índice de configurações aparece para quem tem um dos cartões', () => {
    expect(rotaPermitida('/configuracoes', rec, false)).toBe(true);
    expect(rotaPermitida('/configuracoes', tudoNone, false)).toBe(false);
  });
  it('usuários e cargos só para o Dono', () => {
    expect(rotaPermitida('/configuracoes/usuarios', rec, false)).toBe(false);
    expect(rotaPermitida('/configuracoes/cargos', PERMISSOES_DONO, false)).toBe(false);
    expect(rotaPermitida('/configuracoes/usuarios', tudoNone, true)).toBe(true);
    expect(rotaPermitida('/configuracoes/plano', rec, false)).toBe(false);
    expect(rotaPermitida('/configuracoes/plano', tudoNone, true)).toBe(true);
  });
  it('rotas livres', () => {
    expect(rotaPermitida('/ajuda', tudoNone, false)).toBe(true);
  });
  it('Dono sem atalho: o módulo decide', () => {
    expect(rotaPermitida('/estoque', { ...tudoNone, estoque: 'none' }, true)).toBe(false);
    expect(rotaPermitida('/estoque', { ...tudoNone, estoque: 'read' }, true)).toBe(true);
  });
});

describe('abaPermitida', () => {
  it('filtra as abas da ficha pelo módulo', () => {
    expect(abaPermitida('evolucoes', rec, false)).toBe(false);
    expect(abaPermitida('pagamentos', rec, false)).toBe(true);
    expect(abaPermitida('pagamentos', dent, false)).toBe(false);
    expect(abaPermitida('evolucoes', dent, false)).toBe(true);
  });
  it('aba desconhecida não aparece, nem pelo protótipo', () => {
    expect(abaPermitida('constructor', PERMISSOES_DONO, false)).toBe(false);
    expect(abaPermitida('xyz', tudoNone, true)).toBe(false);
  });
  it('Dono sem atalho: módulo fora do plano some', () => {
    expect(abaPermitida('pagamentos', tudoNone, true)).toBe(false);
  });
});

describe('primeiraRotaPermitida', () => {
  it('segue a ordem do menu', () => {
    expect(primeiraRotaPermitida({ ...tudoNone, financeiro: 'read' }, false)).toBe('/financeiro');
    expect(primeiraRotaPermitida(rec, false)).toBe('/agenda');
    expect(primeiraRotaPermitida({ ...tudoNone, agente_ia: 'read' }, false)).toBe('/configuracoes');
  });
  it('Dono vai para a agenda', () => {
    expect(primeiraRotaPermitida({ ...tudoNone, financeiro: 'read' }, true)).toBe('/financeiro');
  });
  it('sem nada cai na ajuda', () => {
    expect(primeiraRotaPermitida(tudoNone, false)).toBe('/ajuda');
  });
});
