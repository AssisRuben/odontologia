import { MarcaDental } from './MarcaDental'

export default function TopoPortal({ clinica, primeiroNome }: { clinica: string; primeiroNome: string }) {
  return (
    <header className="bg-petroleo px-4 pb-4 pt-4 text-white">
      <div className="mx-auto max-w-lg">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] opacity-90">
          <MarcaDental tamanho="pequena" />
          <span>· Portal do paciente</span>
        </div>
        <p className="truncate text-[11px] opacity-75">{clinica}</p>
        <h1 className="truncate text-lg font-semibold">Olá, {primeiroNome}</h1>
      </div>
    </header>
  )
}
