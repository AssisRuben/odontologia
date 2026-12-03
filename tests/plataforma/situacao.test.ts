import { describe, expect, it } from 'vitest';
import { MODULOS, MODULOS_ESSENCIAIS } from '@/lib/acesso/modulos';
import { clinicaBloqueada, diasDeTeste, hojeSaoPaulo, modulosDoPlano, modulosDoPlanoEmbutido } from '@/lib/plataforma/situacao';

const t = (iso: string) => new Date(iso);

describe('situação da clínica', () => {
  it('hojeSaoPaulo usa o fuso de São Paulo', () => {
    expect(hojeSaoPaulo(t('2026-12-02T02:59:00Z'))).toBe('2026-12-01');
    expect(hojeSaoPaulo(t('2026-12-02T03:00:00Z'))).toBe('2026-12-02');
  });
  it('bloqueia suspensa e cancelada', () => {
    expect(clinicaBloqueada({ status: 'suspensa', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(true);
    expect(clinicaBloqueada({ status: 'cancelada', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(true);
  });
  it('ativa e atrasada não bloqueiam', () => {
    for (const status of ['ativa', 'atrasada'] as const)
      expect(clinicaBloqueada({ status, trialEndsAt: '2020-01-01' }, t('2026-12-01T12:00:00Z'))).toBe(false);
  });
  it('teste: último dia libera, dia seguinte bloqueia (meia-noite de São Paulo)', () => {
    const c = { status: 'em_teste' as const, trialEndsAt: '2026-12-01' };
    expect(clinicaBloqueada(c, t('2026-12-02T02:59:00Z'))).toBe(false);
    expect(clinicaBloqueada(c, t('2026-12-02T03:00:00Z'))).toBe(true);
  });
  it('teste sem data não bloqueia', () => {
    expect(clinicaBloqueada({ status: 'em_teste', trialEndsAt: null }, t('2026-12-01T12:00:00Z'))).toBe(false);
  });
  it('diasDeTeste', () => {
    expect(diasDeTeste('2026-12-11', t('2026-12-01T12:00:00Z'))).toBe(10);
    expect(diasDeTeste('2026-12-01', t('2026-12-01T12:00:00Z'))).toBe(0);
    expect(diasDeTeste(null, t('2026-12-01T12:00:00Z'))).toBeNull();
  });
  it('modulosDoPlano', () => {
    expect(modulosDoPlano(null)).toEqual([...MODULOS]);
    expect(modulosDoPlano(['estoque', 'xyz'])).toEqual(
      MODULOS.filter((m) => MODULOS_ESSENCIAIS.includes(m) || m === 'estoque'),
    );
  });
  it('modulosDoPlanoEmbutido: plans(modules) do PostgREST; sem plano = todos', () => {
    expect(modulosDoPlanoEmbutido(null)).toEqual([...MODULOS]);
    expect(modulosDoPlanoEmbutido(undefined)).toEqual([...MODULOS]);
    expect(modulosDoPlanoEmbutido({ modules: ['estoque'] })).toEqual(modulosDoPlano(['estoque']));
    expect(modulosDoPlanoEmbutido([{ modules: [] }])).toEqual([...MODULOS_ESSENCIAIS]);
  });
});
