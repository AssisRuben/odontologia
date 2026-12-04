'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { filtroBuscaPaciente } from '@/lib/busca/pacientes'
import { getSpeechRecognition } from '@/components/ia/fala'
import { criarEscuta, type EstadoEscuta } from '@/lib/voz/escuta'
import { idadeDe, montarContexto, pacienteDaRota } from '@/lib/voz/contexto'
import { reduzir, type DentistaVoz, type EstadoVoz, type EventoVoz, type PacienteVoz } from '@/lib/voz/maquina'
import { semRetorno } from '@/lib/voz/pendencias'
import { lerVozAtiva } from '@/lib/voz/preferencia'
import { useClinicStore } from '@/store/clinicStore'
import { useVozStore } from '@/store/vozStore'
import { criarExecutor } from './executarEfeito'
import { PainelVoz, type AvisoVoz } from './PainelVoz'
import { useVozDisponivel } from './useVozDisponivel'

const MAX_PACIENTES = 5
const AVISO_MS = 6_000

/** Ok Dental global: só monta a escuta com clínica ligada, IA conectada, Chrome, permissão e computador ativado. */
export function AssistenteVoz() {
  const { disponivel } = useVozDisponivel()
  const clinicId = useClinicStore((s) => s.clinicId)
  const userId = useClinicStore((s) => s.userId)
  const computadorAtivo = useVozStore((s) => s.computadorAtivo)

  // Sempre montado (o menu do usuário pode não estar): lê a preferência deste computador.
  useEffect(() => {
    useVozStore.getState().setComputadorAtivo(lerVozAtiva(localStorage, clinicId, userId))
  }, [clinicId, userId])

  if (!disponivel || !computadorAtivo || !clinicId) return null
  return <Assistente key={`${clinicId}:${userId}`} clinicId={clinicId} />
}

function Assistente({ clinicId }: { clinicId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const [estado, setEstado] = useState<EstadoVoz>({ fase: 'ocioso' })
  const [escuta, setEscuta] = useState<{ estado: EstadoEscuta; erro?: string }>({ estado: 'parada' })
  const [avisos, setAvisos] = useState<AvisoVoz[]>([])
  const [agora, setAgora] = useState(() => Date.now())

  const estadoRef = useRef<EstadoVoz>(estado)
  const pacienteNaTela = useRef<PacienteVoz | null>(null)
  const dentistas = useRef<DentistaVoz[]>([])
  const despacharRef = useRef<(e: EventoVoz) => void>(() => {})
  const escutaRef = useRef<{ iniciar(): void; parar(): void } | null>(null)
  const executorRef = useRef<{ novaGeracao(): void } | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const proximoAviso = useRef(0)

  const avisar = useCallback((texto: string) => {
    const id = ++proximoAviso.current
    setAvisos((l) => [...l, { id, texto }])
    setTimeout(() => setAvisos((l) => l.filter((a) => a.id !== id)), AVISO_MS)
  }, [])

  /** Cria/retoma o AudioContext (o Chrome o deixa suspenso até um gesto do usuário). */
  const prepararAudio = useCallback((): AudioContext | null => {
    try {
      const ctx = (audio.current ??= new AudioContext())
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      return ctx
    } catch {
      return null
    }
  }, [])

  const bip = useCallback(() => {
    try {
      const ctx = prepararAudio()
      if (!ctx) return
      const osc = ctx.createOscillator()
      osc.frequency.value = 880
      osc.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.12)
    } catch {
      // sem áudio: segue sem bip
    }
  }, [prepararAudio])

  // Executor dos efeitos e escuta: vivem enquanto o assistente estiver montado.
  useEffect(() => {
    const executor = criarExecutor({
      despachar: (e) => despacharRef.current(e),
      fase: () => estadoRef.current.fase,
      alvo: () => useVozStore.getState().alvo,
      navegar: (url) => router.push(url),
      avisar,
      bip,
      pararEscuta: () => {
        escutaRef.current?.parar()
        useVozStore.getState().setAtivo(false)
      },
      buscarPacientes: async (nome, signal) => {
        const filtro = filtroBuscaPaciente(nome)
        if (!filtro) return []
        // Mesma busca da lupa do topo (BuscaRapida), com a data de nascimento para a idade.
        const { data, error } = await createClient()
          .from('patients')
          .select('id, name, birthdate')
          .eq('clinic_id', clinicId)
          .or(filtro)
          .order('name')
          .limit(MAX_PACIENTES)
          .abortSignal(signal)
        if (error) throw error
        const hoje = new Date()
        return (data ?? []).map((p) => ({ id: p.id as string, nome: p.name as string, idade: idadeDe(p.birthdate as string | null, hoje) }))
      },
      retornoMarcado: (pacienteId) => {
        const v = useVozStore.getState()
        v.setPendencias(semRetorno(v.pendencias, pacienteId))
      },
      fetch: (...a) => fetch(...a),
    })
    executorRef.current = executor

    despacharRef.current = (evento) => {
      const { professionalId, professionalName } = useClinicStore.getState()
      const ctx = montarContexto({
        agora: Date.now(), alvo: useVozStore.getState().alvo, pacienteNaTela: pacienteNaTela.current,
        professionalId, professionalName, dentistas: dentistas.current, pendencias: useVozStore.getState().pendencias,
      })
      const r = reduzir(estadoRef.current, evento, ctx)
      estadoRef.current = r.estado
      setEstado(r.estado)
      setAgora(ctx.agora)
      r.efeitos.forEach((e) => executor.executar(e))
    }

    const Ctor = getSpeechRecognition(window)
    if (Ctor) {
      const e = criarEscuta(Ctor, {
        onFinal: (texto) => despacharRef.current({ tipo: 'fala', texto }),
        onEstado: (s, erro) => setEscuta({ estado: s, erro }),
      })
      escutaRef.current = e
      e.iniciar()
    }

    return () => {
      despacharRef.current = () => {}
      executor.encerrar()
      executorRef.current = null
      escutaRef.current?.parar()
      escutaRef.current = null
      useVozStore.getState().setAtivo(false)
      void audio.current?.close().catch(() => {})
      audio.current = null
    }
  }, [clinicId, router, avisar, bip])

  // Ativo = escutando de verdade e não pausado (a BarraVoz desliga Ditar/Gravar).
  const pausado = estado.fase === 'pausado'
  useEffect(() => {
    useVozStore.getState().setAtivo(escuta.estado === 'ouvindo' && !pausado)
  }, [escuta.estado, pausado])

  // Dentistas da clínica, para escolher e casar nomes falados.
  useEffect(() => {
    let cancelado = false
    void createClient().from('professionals').select('id, name').eq('clinic_id', clinicId).order('name')
      .then(({ data }) => {
        if (!cancelado) dentistas.current = (data ?? []).map((p) => ({ id: p.id as string, nome: p.name as string }))
      })
    return () => { cancelado = true }
  }, [clinicId])

  // Paciente aberto na tela (ficha /pacientes/<id>).
  const idNaTela = pacienteDaRota(pathname)
  useEffect(() => {
    pacienteNaTela.current = null
    if (!idNaTela) return
    let cancelado = false
    void createClient().from('patients').select('id, name, birthdate').eq('clinic_id', clinicId).eq('id', idNaTela).maybeSingle()
      .then(({ data }) => {
        if (cancelado || !data) return
        pacienteNaTela.current = { id: data.id as string, nome: data.name as string, idade: idadeDe(data.birthdate as string | null, new Date()) }
      })
    return () => { cancelado = true }
  }, [clinicId, idNaTela])

  // Relógio: expira as janelas e atualiza o tempo restante do painel.
  const temPrazo = 'ate' in estado
  useEffect(() => {
    if (!temPrazo) return
    const t = setInterval(() => {
      setAgora(Date.now())
      despacharRef.current({ tipo: 'tique' })
    }, 1_000)
    return () => clearInterval(t)
  }, [temPrazo])

  // Cliques no indicador são gesto do usuário: aproveitam para liberar o áudio do bip.
  function pausar() {
    prepararAudio()
    despacharRef.current({ tipo: 'pausar' })
  }

  function retomar() {
    prepararAudio()
    // Resultados de antes da pausa não valem mais.
    executorRef.current?.novaGeracao()
    despacharRef.current({ tipo: 'retomar' })
    escutaRef.current?.iniciar()
  }

  return (
    <PainelVoz
      estado={estado}
      escuta={escuta.estado}
      erroEscuta={escuta.erro}
      agora={agora}
      avisos={avisos}
      onPausar={pausar}
      onRetomar={retomar}
    />
  )
}
