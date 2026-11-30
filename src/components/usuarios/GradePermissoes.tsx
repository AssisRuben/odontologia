'use client'

import { MODULOS, ROTULO_MODULO, type Nivel, type Permissoes } from '@/lib/acesso/modulos'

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
}

export function GradePermissoes({ valor, onChange }: Props) {
  return (
    <div className="divide-y divide-porcelana border border-linha rounded-lg">
      {MODULOS.map((m) => (
        <div key={m} className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="text-sm text-tinta">{ROTULO_MODULO[m]}</span>
          <div role="radiogroup" aria-label={ROTULO_MODULO[m]} className="flex rounded-lg border border-linha overflow-hidden shrink-0">
            {OPCOES.map((o) => {
              const ativo = valor[m] === o.nivel
              return (
                <button
                  key={o.nivel}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => onChange({ ...valor, [m]: o.nivel })}
                  className={`px-2.5 h-8 text-xs font-medium transition-colors ${
                    ativo ? 'bg-petroleo text-white' : 'bg-white text-tinta-3 hover:bg-porcelana'
                  }`}
                >
                  {o.rotulo}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
