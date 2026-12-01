'use client'

import { MODULOS, ROTULO_MODULO, type Modulo, type Nivel, type Permissoes } from '@/lib/acesso/modulos'
import { foraDoPlano } from './grade'

const OPCOES: { nivel: Nivel; rotulo: string }[] = [
  { nivel: 'none', rotulo: 'Não vê' },
  { nivel: 'read', rotulo: 'Só vê' },
  { nivel: 'write', rotulo: 'Vê e altera' },
]

export function permissoesVazias(): Permissoes {
  return Object.fromEntries(MODULOS.map((m) => [m, 'none'])) as Permissoes
}

interface Props {
  valor: Permissoes
  onChange: (p: Permissoes) => void
  /** Módulos liberados pelo plano; os demais ficam desabilitados e o valor salvo é mantido. */
  modulosPlano?: Modulo[]
}

export function GradePermissoes({ valor, onChange, modulosPlano }: Props) {
  return (
    <div className="divide-y divide-porcelana border border-linha rounded-lg">
      {MODULOS.map((m) => {
        const fora = foraDoPlano(m, modulosPlano)
        return (
          <div key={m} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-sm text-tinta">
              {ROTULO_MODULO[m]}
              {fora && <span className="block text-xs text-tinta-3">Não incluso no seu plano</span>}
            </span>
            <div
              role="radiogroup"
              aria-label={ROTULO_MODULO[m]}
              aria-disabled={fora}
              className={`flex rounded-lg border border-linha overflow-hidden shrink-0 ${fora ? 'opacity-50' : ''}`}
            >
              {OPCOES.map((o) => {
                const ativo = valor[m] === o.nivel
                return (
                  <button
                    key={o.nivel}
                    type="button"
                    role="radio"
                    aria-checked={ativo}
                    disabled={fora}
                    onClick={() => onChange({ ...valor, [m]: o.nivel })}
                    className={`px-2.5 h-8 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      ativo ? 'bg-petroleo text-white' : 'bg-white text-tinta-3 hover:bg-porcelana'
                    }`}
                  >
                    {o.rotulo}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
