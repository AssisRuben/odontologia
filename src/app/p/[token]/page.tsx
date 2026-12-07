import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { createPortalDeps } from '@/lib/portal/repo'
import { abrirSessao } from '@/lib/portal/contexto'
import { nomeCookie } from '@/lib/portal/sessao'
import { TEXTO_INDISPONIVEL } from '@/lib/portal/acesso'
import TelaAcesso from '@/components/portal/TelaAcesso'
import ShellPortal from '@/components/portal/ShellPortal'
import CartaoProximaConsulta from '@/components/portal/CartaoProximaConsulta'
import CartaoParcela from '@/components/portal/CartaoParcela'
import AtalhosInicio from '@/components/portal/AtalhosInicio'
import AcoesConsulta from '@/components/portal/AcoesConsulta'
import { podeAlterar } from '@/lib/portal/agenda'
import { hojeNoFuso, montarInicio } from '@/lib/portal/visao'
import { idsTiposAtivosParaMarcar } from '@/lib/portal/pagina'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Portal do paciente',
  robots: { index: false, follow: false },
}

const AVISOS: Record<string, string> = {
  marcada: 'Consulta marcada',
  remarcada: 'Consulta remarcada',
  desmarcada: 'Consulta desmarcada',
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

export default async function Page({ params, searchParams }: PageProps<'/p/[token]'>) {
  const { token } = await params
  const { ok } = await searchParams
  const aviso = typeof ok === 'string' ? (AVISOS[ok] ?? null) : null
  const jar = await cookies()
  const deps = createPortalDeps(createAdminClient())
  const agora = new Date()
  let r
  try {
    r = await abrirSessao(token, jar.get(nomeCookie())?.value, agora, deps, process.env.PORTAL_SECRET)
  } catch (e) {
    console.error('[portal/page] falha:', (e as Error).message)
    return <Card texto="Não foi possível abrir o portal. Tente novamente em instantes." />
  }

  if (r.kind === 'indisponivel') return <Card texto={r.texto || TEXTO_INDISPONIVEL} />
  if (r.kind === 'acesso') return <TelaAcesso token={token} primeiroNome={r.primeiroNome} clinica={r.clinica} aviso={r.aviso} />
  const { sessao } = r
  const tz = sessao.clinica.timezone
  let view
  try {
    const desde = new Date(agora)
    desde.setFullYear(desde.getFullYear() - 1)
    const [consultas, parcelas, tratamentos, orcamento, idsTiposAtivos] = await Promise.all([
      deps.consultas(sessao.clinicId, sessao.patientId, desde),
      deps.parcelas(sessao.clinicId, sessao.patientId),
      deps.tratamentos(sessao.clinicId, sessao.patientId),
      deps.orcamentoPendente(sessao.clinicId, sessao.patientId),
      idsTiposAtivosParaMarcar(sessao),
    ])
    view = montarInicio({ consultas, parcelas, tratamentos, orcamento, agora, config: sessao.clinica.portal_config, tz,
      somenteLeitura: sessao.somenteLeitura, idsTiposAtivos })
  } catch (e) {
    console.error('[portal/page] falha ao ler dados:', (e as Error).message)
    return <Card texto="Não foi possível abrir o portal. Tente novamente em instantes." />
  }

  return (
    <ShellPortal token={token} sessao={sessao}>
      {aviso && (
        <p role="status" className="rounded-xl border border-petroleo-100 bg-petroleo-50 p-3 text-[13px] font-semibold text-petroleo">
          ✓ {aviso}
        </p>
      )}
      {view.orcamentoToken && (
        <a href={`/orcamento/${view.orcamentoToken}`} className="rounded-xl border border-petroleo-100 bg-petroleo-50 p-3 text-[13px] font-semibold text-petroleo">
          Você tem um orçamento para aprovar
        </a>
      )}
      <CartaoProximaConsulta
        consulta={view.proxima}
        tz={tz}
        acoes={view.proxima && (
          <AcoesConsulta
            token={token}
            consulta={{ id: view.proxima.id, status: view.proxima.status, start_time: view.proxima.start_time }}
            tz={tz}
            podeAlterar={podeAlterar(view.proxima, agora, sessao.clinica.portal_config.horas_minimas_alterar)}
            bloqueada={sessao.somenteLeitura}
            whatsapp={sessao.clinica.whatsapp}
          />
        )}
      />
      {view.parcelaDestaque && <CartaoParcela token={token} parcela={view.parcelaDestaque} hoje={hojeNoFuso(agora, tz)} />}
      <AtalhosInicio token={token} view={view} />
    </ShellPortal>
  )
}
