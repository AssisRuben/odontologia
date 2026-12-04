import { describe, expect, it } from 'vitest';
import { MODULOS, MODULOS_ESSENCIAIS, MODULOS_OPCIONAIS } from '@/lib/acesso/modulos';

describe('módulos essenciais e opcionais', () => {
  it('essenciais + opcionais = MODULOS, sem repetir', () => {
    expect([...MODULOS_ESSENCIAIS, ...MODULOS_OPCIONAIS].sort()).toEqual([...MODULOS].sort());
    expect(MODULOS_OPCIONAIS).toEqual(['convenios', 'mensagens', 'agente_ia', 'protese', 'estoque']);
  });
});
