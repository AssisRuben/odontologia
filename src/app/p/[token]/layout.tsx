import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export async function generateMetadata({ params }: LayoutProps<'/p/[token]'>): Promise<Metadata> {
  const { token } = await params
  return {
    title: 'Portal do paciente',
    robots: { index: false, follow: false },
    manifest: `/p/${token}/manifest.webmanifest`,
    icons: { icon: '/p/icone.svg' },
  }
}

// A moldura com topo e abas só existe nas telas com sessão (ShellPortal); a tela de acesso fica limpa.
export default function Layout({ children }: { children: ReactNode }) {
  return children
}
