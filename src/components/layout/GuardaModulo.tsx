'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useClinicStore } from '@/store/clinicStore'
import { primeiraRotaPermitida, rotaPermitida } from '@/lib/acesso/tela'

/**
 * Esconde a página quando o cargo não tem acesso ao módulo da rota.
 * Quem entra pela agenda (destino padrão do login) sem acesso a ela é levado
 * para a primeira página que pode abrir.
 */
export function GuardaModulo({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const permissoes = useClinicStore((s) => s.permissoes)
  const isOwner = useClinicStore((s) => s.isOwner)

  // Enquanto o acesso carrega, a página segue como antes (os dados já esperam a clínica).
  const carregado = permissoes !== null
  const permitido = !carregado || rotaPermitida(pathname, permissoes, isOwner)
  const destino = carregado ? primeiraRotaPermitida(permissoes, isOwner) : '/agenda'
  const ehAgenda = pathname === '/agenda' || pathname.startsWith('/agenda/')

  useEffect(() => {
    if (!permitido && ehAgenda && destino !== pathname) router.replace(destino)
  }, [permitido, ehAgenda, destino, pathname, router])

  if (permitido) return <>{children}</>
  if (ehAgenda) return null

  return (
    <div className="flex items-center justify-center p-6 min-h-[60vh]">
      <div className="bg-white rounded-xl border border-linha p-6 max-w-md text-center space-y-4">
        <p className="text-tinta font-semibold">Você não tem acesso a este módulo</p>
        <p className="text-sm text-tinta-3">Se precisar dele, fale com o responsável pela clínica.</p>
        <div className="flex justify-center">
          <Link href={destino}
            className="px-4 py-2 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro">
            Ir para uma página liberada
          </Link>
        </div>
      </div>
    </div>
  )
}
