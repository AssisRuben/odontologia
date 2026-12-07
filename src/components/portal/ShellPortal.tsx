import type { ReactNode } from 'react'
import type { SessaoPortal } from '@/lib/portal/contexto'
import { MarcaDental } from './MarcaDental'
import TopoPortal from './TopoPortal'
import AbasPortal from './AbasPortal'

/** Moldura das telas com sessão: topo, conteúdo, rodapé e abas. A tela de acesso não a usa. */
export default function ShellPortal({ token, sessao, children }: { token: string; sessao: SessaoPortal; children: ReactNode }) {
  return (
    <div className="min-h-full bg-porcelana-2 pb-20">
      <TopoPortal token={token} clinica={sessao.clinica.name} primeiroNome={sessao.primeiroNome} />
      <main className="mx-auto flex w-full max-w-lg flex-col gap-3 px-3 py-3">{children}</main>
      <footer className="flex items-center justify-center gap-1 pb-2 pt-1 text-[10px] text-tinta-4">
        <MarcaDental tamanho="pequena" />
        <span>Portal do paciente Dental</span>
      </footer>
      <AbasPortal token={token} />
    </div>
  )
}
