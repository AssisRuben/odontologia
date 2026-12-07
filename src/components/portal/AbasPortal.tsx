'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const ABAS = [
  { rota: '', rotulo: 'Início', icone: '🏠' },
  { rota: '/consultas', rotulo: 'Consultas', icone: '📅' },
  { rota: '/tratamento', rotulo: 'Tratamento', icone: '🦷' },
  { rota: '/pagar', rotulo: 'Pagar', icone: '💳' },
  { rota: '/docs', rotulo: 'Docs e cuidados', icone: '📄' },
]

export default function AbasPortal({ token }: { token: string }) {
  const caminho = usePathname().replace(/\/+$/, '')
  const base = `/p/${token}`
  return (
    <nav aria-label="Portal do paciente" className="fixed inset-x-0 bottom-0 z-10 border-t border-linha bg-white">
      <ul className="mx-auto flex max-w-lg">
        {ABAS.map((a) => {
          const href = base + a.rota
          const ativa = a.rota === '' ? caminho === base : caminho === href || caminho.startsWith(`${href}/`)
          return (
            <li key={a.rota} className="min-w-0 flex-1">
              <Link
                href={href}
                aria-current={ativa ? 'page' : undefined}
                className={`flex flex-col items-center px-0.5 py-2 text-center text-[10px] leading-tight ${ativa ? 'font-bold text-petroleo' : 'text-tinta-4'}`}
              >
                <span aria-hidden="true" className="text-[17px] leading-none">{a.icone}</span>
                <span className="mt-0.5 w-full break-words">{a.rotulo}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
