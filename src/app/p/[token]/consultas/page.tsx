import ShellPortal from '@/components/portal/ShellPortal'
import ListaConsultas from '@/components/portal/ListaConsultas'
import AcoesConsulta from '@/components/portal/AcoesConsulta'
import { podeAlterar } from '@/lib/portal/agenda'
import { exigirSessao, idsTiposAtivosParaMarcar } from '@/lib/portal/pagina'
import { podeMarcarPortal } from '@/lib/portal/visao'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: PageProps<'/p/[token]/consultas'>) {
  const { token } = await params
  const { sessao, deps } = await exigirSessao(token)
  const agora = new Date()
  const desde = new Date(agora)
  desde.setFullYear(desde.getFullYear() - 1)
  const todas = await deps.consultas(sessao.clinicId, sessao.patientId, desde)
  const ativa = (s: string) => s !== 'cancelled' && s !== 'no_show'
  const futuras = todas.filter((c) => new Date(c.start_time) > agora && ativa(c.status)).sort((a, b) => a.start_time.localeCompare(b.start_time))
  const passadas = todas.filter((c) => new Date(c.start_time) <= agora || !ativa(c.status)).sort((a, b) => b.start_time.localeCompare(a.start_time))
  const tz = sessao.clinica.timezone
  const cfg = sessao.clinica.portal_config
  const podeMarcar = podeMarcarPortal(cfg, sessao.somenteLeitura, await idsTiposAtivosParaMarcar(sessao))
  return (
    <ShellPortal token={token} sessao={sessao}>
      <ListaConsultas
        futuras={futuras}
        passadas={passadas}
        tz={tz}
        marcar={podeMarcar ? `/p/${token}/marcar` : null}
        acoes={(c) => (
          <AcoesConsulta
            token={token}
            consulta={{ id: c.id, status: c.status, start_time: c.start_time }}
            tz={tz}
            podeAlterar={podeAlterar(c, agora, cfg.horas_minimas_alterar)}
            bloqueada={sessao.somenteLeitura}
            whatsapp={sessao.clinica.whatsapp}
          />
        )}
      />
    </ShellPortal>
  )
}
