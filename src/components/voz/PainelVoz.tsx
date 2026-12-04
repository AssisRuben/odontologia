'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Mic, MicOff, Pause, Play, X } from 'lucide-react'
import { ModalBaixaMaterial } from '@/components/kits/ModalBaixaMaterial'
import type { EstadoEscuta } from '@/lib/voz/escuta'
import type { EstadoVoz, Intencao, PacienteVoz } from '@/lib/voz/maquina'
import { semBaixa, semPaciente } from '@/lib/voz/pendencias'
import { cn } from '@/lib/utils'
import { useVozStore, type PendenciasVoz } from '@/store/vozStore'

export type AvisoVoz = { id: number; texto: string }

type Props = {
  estado: EstadoVoz
  escuta: EstadoEscuta
  erroEscuta?: string
  agora: number
  avisos: AvisoVoz[]
  onPausar(): void
  onRetomar(): void
}

const TITULO: Record<Intencao['tipo'], string> = {
  abrir: 'Abrir paciente',
  anamnese: 'Preencher anamnese',
  evolucao: 'Registrar evolução',
  retorno: 'Agendar retorno',
}

/**
 * Indicador fixo (canto inferior esquerdo), painel grande de confirmação/escolha e avisos do Ok Dental.
 * Camadas em z-[80]: acima dos modais da página (z-[60]/z-[70]), para o clique no indicador nunca cair no fundo deles.
 */
export function PainelVoz({ estado, escuta, erroEscuta, agora, avisos, onPausar, onRetomar }: Props) {
  // Fila de baixas aberta pela faixa de pendências: um ModalBaixaMaterial por tratamento, fora do canto fixo.
  const [fila, setFila] = useState<string[]>([])

  function fecharBaixa(resolvido: boolean) {
    const v = useVozStore.getState()
    if (resolvido) v.setPendencias(semBaixa(v.pendencias, fila[0]))
    setFila((f) => f.slice(1))
  }

  return (
    <div className="print:hidden">
      <Painel estado={estado} agora={agora} />
      {fila.length > 0 && (
        // Acima dos modais da página, abaixo das camadas do Ok Dental.
        <div className="relative z-[75]">
          <ModalBaixaMaterial key={fila[0]} treatmentId={fila[0]} onClose={fecharBaixa} />
        </div>
      )}
      <div className="fixed left-4 bottom-20 md:bottom-4 z-[80] flex flex-col items-start gap-2 max-w-[calc(100vw-2rem)]">
        {avisos.map((a) => (
          <div key={a.id} role="status" className="max-w-md rounded-xl bg-petroleo text-white px-4 py-3 text-lg shadow-lg">
            {a.texto}
          </div>
        ))}
        <FaixaPendencias baixando={fila.length > 0} onDarBaixa={setFila} />
        <Indicador estado={estado} escuta={escuta} erro={erroEscuta} onPausar={onPausar} onRetomar={onRetomar} />
      </div>
    </div>
  )
}

/** O que as evoluções salvas por voz deixaram para depois: uma linha por paciente (baixa de material e retorno). */
function FaixaPendencias({ baixando, onDarBaixa }: { baixando: boolean; onDarBaixa(ids: string[]): void }) {
  const lista = useVozStore((s) => s.pendencias)
  if (lista.length === 0) return null
  return (
    <div role="status" className="max-w-md rounded-xl border border-linha bg-white px-4 py-3 shadow-lg space-y-3">
      {lista.map((pend) => (
        <LinhaPendencias key={pend.pacienteId} pend={pend} baixando={baixando} onDarBaixa={onDarBaixa} />
      ))}
    </div>
  )
}

function LinhaPendencias({ pend, baixando, onDarBaixa }: { pend: PendenciasVoz; baixando: boolean; onDarBaixa(ids: string[]): void }) {
  const router = useRouter()

  function agendarRetorno() {
    if (!pend.retorno) return
    const q = new URLSearchParams({ aba: 'consultas', retorno: pend.retorno.data, prof: pend.retorno.professionalId, motivo: pend.retorno.motivo })
    router.push(`/pacientes/${pend.pacienteId}?${q.toString()}`)
  }

  function dispensar() {
    const v = useVozStore.getState()
    v.setPendencias(semPaciente(v.pendencias, pend.pacienteId))
  }

  const partes: string[] = []
  if (pend.baixas.length > 0) partes.push(`baixa de material (${pend.baixas.length})`)
  if (pend.retorno) {
    const [, m, d] = pend.retorno.data.split('-')
    partes.push(`agendar retorno (${d}/${m})`)
  }
  const botao = 'h-8 px-3 rounded-lg border border-petroleo bg-petroleo-50 text-sm font-medium text-petroleo hover:bg-petroleo-100'

  if (partes.length === 0) return null
  return (
    <div>
      <div className="flex items-start gap-3">
        <p className="flex-1 text-sm text-tinta">
          <span className="font-semibold">Pendências de {pend.pacienteNome}:</span> {partes.join(' · ')}
        </p>
        <button type="button" onClick={dispensar} aria-label={`Dispensar pendências de ${pend.pacienteNome}`} title="Dispensar" className="p-1 -m-1 rounded-full text-tinta-4 hover:bg-porcelana hover:text-tinta-2">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {pend.baixas.length > 0 && (
          <button type="button" onClick={() => onDarBaixa(pend.baixas)} disabled={baixando} className={cn(botao, 'disabled:opacity-50')}>Dar baixa</button>
        )}
        {pend.retorno && <button type="button" onClick={agendarRetorno} className={botao}>Agendar retorno</button>}
      </div>
    </div>
  )
}

function Indicador({ estado, escuta, erro, onPausar, onRetomar }: {
  estado: EstadoVoz; escuta: EstadoEscuta; erro?: string; onPausar(): void; onRetomar(): void
}) {
  const caixa = 'inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-sm shadow-md'
  if (estado.fase === 'pausado') {
    return (
      <button type="button" onClick={onRetomar} className={cn(caixa, 'border-linha text-tinta-3 hover:border-petroleo hover:text-petroleo')}>
        <Play className="w-4 h-4" /> Ok Dental · pausado — clique para retomar
      </button>
    )
  }
  if (escuta === 'falhou') {
    return (
      <button type="button" onClick={onRetomar} title="Tentar de novo" className={cn(caixa, 'border-gengiva text-gengiva-escuro hover:bg-gengiva-50')}>
        <MicOff className="w-4 h-4" /> Ok Dental · falhou: {erro ?? 'a escuta parou'}
      </button>
    )
  }
  const ouvindo = escuta === 'ouvindo'
  const detalhe = estado.fase === 'ouvindoComando' ? 'diga o comando…'
    : estado.fase === 'interpretando' || estado.fase.startsWith('buscando') || estado.fase === 'executando' ? 'processando…'
      : ouvindo ? 'ouvindo' : 'iniciando…'
  return (
    <div className={cn(caixa, 'border-linha text-tinta-2')}>
      <span className="relative flex w-2.5 h-2.5">
        {ouvindo && <span className="absolute inline-flex h-full w-full rounded-full bg-petroleo-medio opacity-60 motion-safe:animate-ping" />}
        <span className={cn('relative inline-flex w-2.5 h-2.5 rounded-full', ouvindo ? 'bg-petroleo' : 'bg-tinta-4')} />
      </span>
      <Mic className="w-4 h-4 text-petroleo" />
      <span>Ok Dental · {detalhe}</span>
      <button type="button" onClick={onPausar} aria-label="Pausar Ok Dental" title="Pausar" className="ml-1 p-1 rounded-full text-tinta-3 hover:bg-porcelana hover:text-petroleo">
        <Pause className="w-4 h-4" />
      </button>
    </div>
  )
}

function nomeIdade(p: PacienteVoz): string {
  return p.idade === null ? p.nome : `${p.nome}, ${p.idade} ${p.idade === 1 ? 'ano' : 'anos'}`
}

function Painel({ estado, agora }: { estado: EstadoVoz; agora: number }) {
  if (!('ate' in estado) || estado.fase === 'ouvindoComando') return null
  const restante = Math.max(0, Math.ceil((estado.ate - agora) / 1000))

  let titulo: string
  let destaque: string | null = null
  let lista: { n: number; t: string }[] = []
  let dica: string
  switch (estado.fase) {
    case 'confirmandoPaciente':
      titulo = TITULO[estado.intencao.tipo]
      destaque = nomeIdade(estado.paciente)
      dica = "Diga 'confirma' ou 'cancela'"
      break
    case 'escolhendoPaciente':
      titulo = `${TITULO[estado.intencao.tipo]}: qual paciente?`
      lista = estado.lista.map((p, i) => ({ n: i + 1, t: nomeIdade(p) }))
      dica = 'Diga o número'
      break
    case 'confirmandoDescarte':
      titulo = 'Há trabalho não salvo na tela'
      destaque = `Descartar e seguir com ${estado.seguir.paciente.nome}?`
      dica = "Diga 'confirma' para descartar ou 'cancela'"
      break
    case 'escolhendoDentista':
      titulo = `${TITULO[estado.intencao.tipo]} de ${estado.paciente.nome}: qual dentista?`
      lista = estado.lista.map((d, i) => ({ n: i + 1, t: d.nome }))
      dica = 'Diga o número'
      break
    case 'escolhendoHorario':
      titulo = `Retorno de ${estado.paciente.nome} com ${estado.dentista.nome}`
      lista = estado.ofertas.map((o) => ({ n: o.n, t: o.texto }))
      dica = 'Diga o número'
      break
    case 'confirmandoHorario':
      titulo = `Retorno de ${estado.paciente.nome} com ${estado.dentista.nome}`
      destaque = `Marcar ${estado.oferta.texto}?`
      dica = "Diga 'confirma' ou 'cancela'"
      break
  }

  return (
    // Sem controles: não bloqueia a página (pointer-events-none também no cartão).
    <div className="fixed inset-x-0 top-[18vh] z-[80] flex justify-center px-4 pointer-events-none">
      <div role="dialog" aria-live="polite" aria-label="Ok Dental" className="pointer-events-none w-full max-w-2xl rounded-2xl border border-linha bg-white shadow-2xl p-6 md:p-8">
        <div className="flex items-start justify-between gap-4">
          <p className="text-lg font-medium text-tinta-3">{titulo}</p>
          <span className="shrink-0 text-sm tabular-nums text-tinta-4">{restante}s</span>
        </div>
        {destaque && <p className="mt-3 text-3xl md:text-4xl font-semibold text-tinta">{destaque}</p>}
        {lista.length > 0 && (
          <ol className="mt-4 space-y-2">
            {lista.map((item) => (
              <li key={item.n} className="flex items-baseline gap-3 text-2xl text-tinta">
                <span className="w-8 shrink-0 text-right font-semibold text-petroleo">{item.n}.</span>
                <span>{item.t}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-5 text-xl text-petroleo">{dica}</p>
      </div>
    </div>
  )
}
