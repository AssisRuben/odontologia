import { Check } from 'lucide-react'
import { MODULOS_OPCIONAIS_DE_PLANO, ROTULO_MODULO_DE_PLANO } from '@/lib/acesso/modulos'
import { formatarCentavos, rotuloLimite } from '@/lib/plataforma/formatoAdmin'

export type PlanoPublico = {
  id: string
  nome: string
  descricao: string | null
  precoCentavos: number
  maxProfissionais: number | null
  diasTeste: number
  modulos: string[]
}

export function PassoPlano({ planos, escolhido, onEscolher }: {
  planos: PlanoPublico[]
  escolhido: string
  onEscolher: (id: string) => void
}) {
  return (
    <div className="space-y-3">
      {planos.map((p) => {
        const marcado = p.id === escolhido
        const extras = MODULOS_OPCIONAIS_DE_PLANO.filter((m) => p.modulos.includes(m)).map((m) => ROTULO_MODULO_DE_PLANO[m])
        return (
          <label
            key={p.id}
            className={`block cursor-pointer rounded-xl p-4 ring-1 transition-colors ${marcado ? 'ring-2 ring-petroleo bg-porcelana' : 'ring-linha hover:bg-porcelana'}`}
          >
            <input type="radio" name="plano" className="sr-only" checked={marcado} onChange={() => onEscolher(p.id)} />
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-tinta">{p.nome}</span>
              <span className="text-sm text-tinta">{formatarCentavos(p.precoCentavos)}/mês</span>
            </div>
            {p.descricao && <p className="text-sm text-tinta-3 mt-1">{p.descricao}</p>}
            <ul className="mt-2 space-y-1 text-sm text-tinta-3">
              <li>Dentistas: {rotuloLimite(p.maxProfissionais)}</li>
              {extras.length > 0 && <li>Inclui: {extras.join(', ')}</li>}
              {p.diasTeste > 0 && (
                <li className="flex items-center gap-1 text-petroleo font-medium">
                  <Check className="w-4 h-4" /> {p.diasTeste} dias grátis
                </li>
              )}
            </ul>
          </label>
        )
      })}
    </div>
  )
}
