'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { partesDataHora } from './formato'

type Horario = { profissionalId: string; profissional: string; inicio: string; fim: string }
type TipoOpcao = { id: string; nome: string; duracao: number; profissionais: { id: string; nome: string }[] }
type Resposta = { dias?: string[]; dia?: string; horarios?: Horario[]; aviso?: string; semExpediente?: boolean; error?: string }

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const CARTAO = 'rounded-xl border border-linha bg-white p-3 text-[13px]'
const TITULO = 'mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-tinta-3'

function rotuloDia(ymd: string): { semana: string; dia: number } {
  const [y, m, d] = ymd.split('-').map(Number)
  return { semana: SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], dia: d }
}

/** Escolha de dia e horário (tela 4 do mockup). Em `marcar` escolhe também tipo e dentista. */
export default function EscolherHorario(props: {
  token: string
  tz: string
} & ({ modo: 'marcar'; tipos: TipoOpcao[] } | { modo: 'remarcar'; consultaId: string; linkWhats: string | null })) {
  const { token, tz } = props
  const router = useRouter()
  const tipos = props.modo === 'marcar' ? props.tipos : []
  const [tipoId, setTipoId] = useState(tipos[0]?.id ?? '')
  const [profissional, setProfissional] = useState('qualquer')
  const [dia, setDia] = useState<string | null>(null)
  const [dias, setDias] = useState<string[]>([])
  const [horarios, setHorarios] = useState<Horario[]>([])
  const [carregando, setCarregando] = useState(true)
  const [aviso, setAviso] = useState<string | null>(null)
  const [semExpediente, setSemExpediente] = useState(false)
  const [escolhido, setEscolhido] = useState<Horario | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const consultaId = props.modo === 'remarcar' ? props.consultaId : null
  const tipo = tipos.find((t) => t.id === tipoId) ?? null

  const buscar = useCallback(async (diaPedido: string | null) => {
    setCarregando(true)
    setEscolhido(null)
    setAviso(null)
    const q = new URLSearchParams(
      consultaId ? { modo: 'remarcar', consulta: consultaId } : { modo: 'marcar', tipo: tipoId, profissional },
    )
    if (diaPedido) q.set('dia', diaPedido)
    try {
      const res = await fetch(`/p/${token}/api/agenda/horarios?${q}`, { cache: 'no-store' })
      const j = (await res.json().catch(() => null)) as Resposta | null
      if (!res.ok || !j) {
        setHorarios([])
        setAviso(j?.error ?? 'Não foi possível carregar os horários. Tente novamente.')
      } else {
        setDias(j.dias ?? [])
        setDia(j.dia ?? null)
        setHorarios(j.horarios ?? [])
        setAviso(j.aviso ?? null)
        setSemExpediente(j.semExpediente === true)
      }
    } catch {
      setAviso('Sem conexão. Tente novamente.')
    }
    setCarregando(false)
  }, [token, consultaId, tipoId, profissional])

  // Ao trocar tipo ou dentista, volta a procurar o primeiro dia com horário.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca inicial e ao trocar filtro
    void buscar(null)
  }, [buscar])

  // Com "qualquer dentista" o mesmo horário pode aparecer para mais de um; mostra cada horário uma vez.
  const porHora = horarios.filter((h, i) => horarios.findIndex((x) => x.inicio === h.inicio) === i)

  async function confirmar() {
    if (!escolhido || enviando) return
    setEnviando(true)
    setErro(null)
    const body = consultaId
      ? { consultaId, inicio: escolhido.inicio }
      : { tipoId, profissionalId: escolhido.profissionalId, inicio: escolhido.inicio }
    try {
      const res = await fetch(`/p/${token}/api/agenda/${consultaId ? 'remarcar' : 'marcar'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        router.push(`/p/${token}?ok=${consultaId ? 'remarcada' : 'marcada'}`)
        return
      }
      const j = (await res.json().catch(() => null)) as { error?: string } | null
      setErro(j?.error ?? 'Não foi possível concluir. Tente novamente.')
      if (res.status === 409) void buscar(dia)
    } catch {
      setErro('Sem conexão. Tente novamente.')
    }
    setEnviando(false)
  }

  const chip = (sel: boolean) =>
    `rounded-lg border px-2.5 py-1.5 text-xs ${sel ? 'border-petroleo bg-petroleo text-white' : 'border-petroleo-200 bg-white text-petroleo'}`
  const p = escolhido ? partesDataHora(escolhido.inicio, tz) : null

  // Dentista ficou sem expediente depois que a página abriu: em vez dos dias, "Falar com a clínica".
  if (semExpediente) {
    const link = props.modo === 'remarcar' ? props.linkWhats : null
    return (
      <div className="rounded-xl border border-linha bg-white p-4 text-[13px] text-tinta-2">
        <p>{aviso}</p>
        {link && (
          <a href={link} className="mt-2 block rounded-lg bg-petroleo-50 px-3 py-2 text-center text-xs font-semibold text-petroleo">
            Falar com a clínica
          </a>
        )}
      </div>
    )
  }

  return (
    <>
      {props.modo === 'marcar' && (
        <>
          <section className={CARTAO}>
            <h2 className={TITULO}>Tipo</h2>
            <div className="flex flex-wrap gap-1.5">
              {tipos.map((t) => (
                <button key={t.id} type="button" onClick={() => { setTipoId(t.id); setProfissional('qualquer') }} className={chip(t.id === tipoId)}>
                  <b>{t.nome}</b> · {t.duracao} min
                </button>
              ))}
            </div>
          </section>
          <section className={CARTAO}>
            <h2 className={TITULO}>Dentista</h2>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setProfissional('qualquer')} className={chip(profissional === 'qualquer')}>
                Qualquer dentista
              </button>
              {(tipo?.profissionais ?? []).map((pr) => (
                <button key={pr.id} type="button" onClick={() => setProfissional(pr.id)} className={chip(profissional === pr.id)}>
                  {pr.nome}
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      <section className={CARTAO}>
        <h2 className={TITULO}>Dia</h2>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {dias.map((d) => {
            const r = rotuloDia(d)
            const sel = d === dia
            return (
              <button
                key={d}
                type="button"
                onClick={() => { setDia(d); void buscar(d) }}
                aria-pressed={sel}
                className={`min-w-11 shrink-0 rounded-lg py-1.5 text-center text-[11px] leading-tight ${sel ? 'bg-petroleo text-white' : 'bg-porcelana text-tinta-2'}`}
              >
                {r.semana}<br /><b className="text-[13px]">{r.dia}</b>
              </button>
            )
          })}
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {carregando ? (
            <p className="text-xs text-tinta-3">Procurando horários...</p>
          ) : aviso ? (
            <p className="text-xs text-tinta-3">{aviso}</p>
          ) : porHora.length === 0 ? (
            <p className="text-xs text-tinta-3">Sem horários livres neste dia. Escolha outro.</p>
          ) : (
            porHora.map((h) => (
              <button key={h.inicio} type="button" onClick={() => setEscolhido(h)} className={chip(escolhido?.inicio === h.inicio)}>
                {partesDataHora(h.inicio, tz).hora}
              </button>
            ))
          )}
        </div>
      </section>

      {erro && <p role="alert" className="text-sm text-gengiva-escuro">{erro}</p>}
      {escolhido && p && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={confirmar}
            disabled={enviando}
            className="w-full rounded-xl bg-gengiva px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {enviando ? 'Enviando...' : `Confirmar ${p.semana} ${p.data} às ${p.hora}`}
          </button>
          {!consultaId && <p className="text-center text-[11px] text-tinta-3">com {escolhido.profissional}</p>}
        </div>
      )}
    </>
  )
}
