import { opcoesDuracao, rotuloDuracao } from '@/lib/agenda/duracao'

/** Duração da consulta (opcional): mostra Fim − Início; escolher outra recalcula o Fim. `maximo` evita passar da meia-noite. */
export function CampoDuracao({ minutos, maximo, onChange }: { minutos: number; maximo?: number; onChange: (min: number) => void }) {
  return (
    <div>
      <label htmlFor="campo-duracao" className="block text-sm font-medium text-tinta mb-1">Duração</label>
      <select
        id="campo-duracao"
        value={minutos > 0 ? minutos : ''}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-10 px-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white"
      >
        {minutos <= 0 && <option value="" disabled>—</option>}
        {opcoesDuracao(minutos, maximo).map((m) => (
          <option key={m} value={m}>{rotuloDuracao(m)}</option>
        ))}
      </select>
    </div>
  )
}
