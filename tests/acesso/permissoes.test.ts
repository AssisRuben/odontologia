import { describe, expect, it } from 'vitest';
import { MODULOS } from '@/lib/acesso/modulos';
import { CARGOS_PRONTOS, PERMISSOES_DONO } from '@/lib/acesso/cargosProntos';
import { ABAS_PACIENTE, acessoDaRota, pode, validarPermissoes } from '@/lib/acesso/permissoes';

const rec = CARGOS_PRONTOS.find((c) => c.nome === 'Recepcionista')!.permissoes;
const dent = CARGOS_PRONTOS.find((c) => c.nome === 'Dentista')!.permissoes;

describe('modulos', () => {
  it('tem as 12 chaves na ordem', () => {
    expect([...MODULOS]).toEqual([
      'agenda', 'pacientes', 'prontuario', 'orcamentos', 'financeiro', 'convenios',
      'mensagens', 'agente_ia', 'protese', 'estoque', 'relatorios', 'configuracoes',
    ]);
  });
});

describe('cargos prontos', () => {
  it('recepcionista', () => {
    expect(rec.prontuario).toBe('none');
    expect(rec.financeiro).toBe('write');
    expect(rec.agente_ia).toBe('write');
    expect(rec.configuracoes).toBe('none');
  });
  it('dentista', () => {
    expect(dent.prontuario).toBe('write');
    expect(dent.financeiro).toBe('none');
    expect(dent.convenios).toBe('read');
  });
  it('dono tem tudo em write', () => {
    expect(MODULOS.every((m) => PERMISSOES_DONO[m] === 'write')).toBe(true);
  });
});

describe('pode', () => {
  it('avalia níveis', () => {
    expect(pode(rec, 'financeiro', 'read')).toBe(true);
    expect(pode(dent, 'convenios', 'write')).toBe(false);
    expect(pode(dent, ['financeiro', 'prontuario'], 'read')).toBe(true);
  });
});

describe('validarPermissoes', () => {
  it('rejeita chave desconhecida e nível inválido', () => {
    expect(validarPermissoes({ agenda: 'write', xyz: 'read' }).ok).toBe(false);
    expect(validarPermissoes({ agenda: 'tudo' }).ok).toBe(false);
    expect(validarPermissoes(null).ok).toBe(false);
  });
  it('módulo ausente vira none', () => {
    const r = validarPermissoes({ agenda: 'read' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.permissoes.agenda).toBe('read');
      expect(r.permissoes.financeiro).toBe('none');
    }
  });
});

describe('acessoDaRota', () => {
  it('mapeia rotas', () => {
    expect(acessoDaRota('/configuracoes/usuarios')).toEqual({ dono: true });
    expect(acessoDaRota('/configuracoes/cargos/x')).toEqual({ dono: true });
    expect(acessoDaRota('/configuracoes/plano')).toEqual({ dono: true });
    expect(acessoDaRota('/configuracoes/agente')).toEqual({ modulos: ['agente_ia'] });
    expect(acessoDaRota('/configuracoes/agenteX')).toEqual({ modulos: ['configuracoes'] });
    expect(acessoDaRota('/configuracoes/taxas')).toEqual({ modulos: ['configuracoes'] });
    expect(acessoDaRota('/configuracoes/etiquetas')).toEqual({ modulos: ['agenda', 'configuracoes'] });
    expect(acessoDaRota('/configuracoes')).toEqual({
      modulos: ['configuracoes', 'agente_ia', 'mensagens', 'convenios', 'protese', 'agenda'],
    });
    expect(acessoDaRota('/financeiro')).toEqual({ modulos: ['financeiro'] });
    expect(acessoDaRota('/pacientes/abc')).toEqual({ modulos: ['pacientes'] });
    expect(acessoDaRota('/ajuda')).toEqual({ livre: true });
    expect(acessoDaRota('/qualquer')).toEqual({ livre: true });
  });
  it('abas do paciente', () => {
    expect(ABAS_PACIENTE.anamneses).toBe('prontuario');
    expect(Object.keys(ABAS_PACIENTE)).toHaveLength(9);
  });
});
