import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalDeps } from '@/lib/portal/repo'
import { abrirSessao } from '@/lib/portal/contexto'
import { nomeCookie } from '@/lib/portal/sessao'
import { TEXTO_INDISPONIVEL } from '@/lib/portal/acesso'
import TelaAcesso from '@/components/portal/TelaAcesso'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Portal do paciente',
  robots: { index: false, follow: false },
}

function Card({ texto }: { texto: string }) {
  return (
    <main className="min-h-full bg-porcelana-2 px-4 py-8">
      <div className="mx-auto w-full max-w-lg rounded-xl border border-linha bg-white p-6 text-center">
        <h1 className="text-lg font-semibold text-tinta">{texto}</h1>
      </div>
    </main>
  )
}

export default async function Page({ params }: PageProps<'/p/[token]'>) {
  const { token } = await params
  const jar = await cookies()
  let r
  try {
    r = await abrirSessao(token, jar.get(nomeCookie())?.value, new Date(), createPortalDeps(createAdminClient()), process.env.PORTAL_SECRET)
  } catch (e) {
    console.error('[portal/page] falha:', (e as Error).message)
    return <Card texto="Não foi possível abrir o portal. Tente novamente em instantes." />
  }

  if (r.kind === 'indisponivel') return <Card texto={r.texto || TEXTO_INDISPONIVEL} />
  if (r.kind === 'acesso') return <TelaAcesso token={token} primeiroNome={r.primeiroNome} clinica={r.clinica} aviso={r.aviso} />
  // O Início do portal chega na próxima etapa.
  return <Card texto={`Olá, ${r.sessao.primeiroNome}`} />
}
