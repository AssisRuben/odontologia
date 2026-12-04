'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { ChevronLeft, Plus } from 'lucide-react'
import { usePode } from '@/lib/acesso/tela'
import { useClinicStore } from '@/store/clinicStore'
import { createClient } from '@/lib/supabase/client'
import {
  MAX_NOME_ETIQUETA,
  PALETA_ETIQUETAS,
  corPadraoNova,
  type CorEtiqueta,
  type Etiqueta,
} from '@/lib/agenda/etiquetas'
import {
  atualizarEtiqueta,
  carregarEtiquetas,
  contarUsoEtiqueta,
  criarEtiqueta,
  excluirEtiqueta,
  textoConfirmacaoExcluir,
} from '@/lib/agenda/etiquetas-dados'
import { SeletorCorEtiqueta } from '@/components/agenda/SeletorCorEtiqueta'

const ERRO_CARREGAR = 'Não foi possível carregar as etiquetas. Tente de novo.'
const ERRO_CONTAR = 'Não foi possível verificar o uso da etiqueta. Tente de novo.'

const inputCls =
  'w-full h-10 px-3 rounded-lg border border-linha text-sm text-tinta bg-white focus:outline-none focus:ring-2 focus:ring-petroleo'
const btnPrimario =
  'h-10 px-5 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50'
const btnSecundario =
  'h-10 px-4 rounded-lg border border-linha text-sm font-medium text-tinta-2 hover:bg-porcelana transition-colors disabled:opacity-50'
const btnPerigo =
  'h-10 px-4 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-50'

function Bolinha({ cor }: { cor: CorEtiqueta }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-3 h-3 rounded-full shrink-0"
      style={{ backgroundColor: PALETA_ETIQUETAS[cor].hex }}
    />
  )
}

export default function EtiquetasPage() {
  const podeEditar = usePode(['agenda', 'configuracoes'], 'write')
  const clinicId = useClinicStore((s) => s.clinicId)
  const sb = useMemo(() => createClient(), [])

  const [itens, setItens] = useState<Etiqueta[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erroCarga, setErroCarga] = useState(false)
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState('')

  const [criando, setCriando] = useState(false)
  const [novoNome, setNovoNome] = useState('')
  const [novaCor, setNovaCor] = useState<CorEtiqueta>('vermelho')

  const [editId, setEditId] = useState<string | null>(null)
  const [editNome, setEditNome] = useState('')
  const [editCor, setEditCor] = useState<CorEtiqueta>('vermelho')

  const [excluir, setExcluir] = useState<{ id: string; n: number } | null>(null)

  const carregar = useCallback(async () => {
    if (!clinicId) return
    setCarregando(true)
    setErroCarga(false)
    try {
      setItens(await carregarEtiquetas(sb, clinicId))
    } catch (e) {
      console.error('[etiquetas] carregar', e)
      setErroCarga(true)
    } finally {
      setCarregando(false)
    }
  }, [sb, clinicId])

  useEffect(() => {
    if (!clinicId) return
    let vivo = true
    carregarEtiquetas(sb, clinicId)
      .then((l) => { if (vivo) setItens(l) })
      .catch((e) => {
        console.error('[etiquetas] carregar', e)
        if (vivo) setErroCarga(true)
      })
      .finally(() => { if (vivo) setCarregando(false) })
    return () => { vivo = false }
  }, [sb, clinicId])

  function abrirCriar() {
    setErro('')
    setEditId(null)
    setExcluir(null)
    setNovoNome('')
    setNovaCor(corPadraoNova(itens))
    setCriando(true)
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !clinicId) return
    setBusy(true)
    setErro('')
    const r = await criarEtiqueta(sb, clinicId, novoNome, novaCor, itens)
    if (r.ok) {
      setCriando(false)
      await carregar()
    } else {
      setErro(r.erro)
    }
    setBusy(false)
  }

  function abrirEdicao(et: Etiqueta) {
    setErro('')
    setCriando(false)
    setExcluir(null)
    setEditId(et.id)
    setEditNome(et.name)
    setEditCor(et.color)
  }

  async function salvarEdicao(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !editId) return
    setBusy(true)
    setErro('')
    const r = await atualizarEtiqueta(sb, editId, { name: editNome, color: editCor }, itens)
    if (r.ok) {
      setEditId(null)
      await carregar()
    } else {
      setErro(r.erro)
    }
    setBusy(false)
  }

  async function pedirExclusao(et: Etiqueta) {
    if (busy) return
    setBusy(true)
    setErro('')
    setCriando(false)
    setEditId(null)
    setExcluir(null)
    const n = await contarUsoEtiqueta(sb, et.id)
    if (n === null) setErro(ERRO_CONTAR)
    else setExcluir({ id: et.id, n })
    setBusy(false)
  }

  async function confirmarExclusao() {
    if (busy || !excluir) return
    setBusy(true)
    setErro('')
    const r = await excluirEtiqueta(sb, excluir.id)
    if (r.ok) {
      setExcluir(null)
      await carregar()
    } else {
      setErro(r.erro)
    }
    setBusy(false)
  }

  return (
    <div className="p-6 max-w-2xl">
      <div className="flex items-start gap-3 mb-6">
        <Link href="/configuracoes" className="mt-0.5 p-1.5 rounded-lg hover:bg-porcelana text-tinta-3" aria-label="Voltar para Configurações">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight">Etiquetas da agenda</h1>
          <p className="text-sm text-tinta-3">Lembretes coloridos nas consultas, como Cirurgia ou Ligar.</p>
        </div>
        {podeEditar && !carregando && !erroCarga && !criando && (
          <button type="button" onClick={abrirCriar} className={`${btnPrimario} flex items-center gap-1.5 shrink-0`}>
            <Plus aria-hidden="true" className="w-4 h-4" />
            Nova etiqueta
          </button>
        )}
      </div>

      <div className="space-y-4">
        {podeEditar && criando && (
          <form onSubmit={criar} className="bg-white rounded-xl ring-1 ring-linha p-5 space-y-3">
            <h2 className="text-sm font-semibold text-tinta">Nova etiqueta</h2>
            <input
              autoFocus
              aria-label="Nome da nova etiqueta"
              placeholder="Nome da etiqueta"
              value={novoNome}
              maxLength={MAX_NOME_ETIQUETA}
              onChange={(e) => { setNovoNome(e.target.value); setErro('') }}
              className={inputCls}
            />
            <SeletorCorEtiqueta valor={novaCor} onChange={setNovaCor} />
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => { setCriando(false); setErro('') }} className={btnSecundario}>
                Cancelar
              </button>
              <button type="submit" disabled={busy} className={btnPrimario}>
                {busy ? 'Criando...' : 'Criar'}
              </button>
            </div>
          </form>
        )}

        {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}

        {carregando ? (
          <div className="flex justify-center py-16">
            <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
          </div>
        ) : erroCarga ? (
          <div role="alert" className="bg-white rounded-xl ring-1 ring-linha px-5 py-6 space-y-3">
            <p className="text-sm text-red-600">{ERRO_CARREGAR}</p>
            <button type="button" onClick={() => void carregar()} className={btnSecundario}>
              Tentar de novo
            </button>
          </div>
        ) : itens.length === 0 ? (
          <p className="text-sm text-tinta-3 bg-white rounded-xl ring-1 ring-linha px-5 py-6">
            {podeEditar ? 'Nenhuma etiqueta cadastrada. Crie a primeira em "Nova etiqueta".' : 'Nenhuma etiqueta cadastrada.'}
          </p>
        ) : (
          <ul className="bg-white rounded-xl ring-1 ring-linha divide-y divide-linha">
            {itens.map((et) =>
              podeEditar && editId === et.id ? (
                <li key={et.id}>
                  <form onSubmit={salvarEdicao} className="px-5 py-4 space-y-3">
                    <input
                      autoFocus
                      aria-label="Nome da etiqueta"
                      value={editNome}
                      maxLength={MAX_NOME_ETIQUETA}
                      onChange={(e) => { setEditNome(e.target.value); setErro('') }}
                      className={inputCls}
                    />
                    <SeletorCorEtiqueta valor={editCor} onChange={setEditCor} />
                    <div className="flex justify-end gap-2">
                      <button type="button" disabled={busy} onClick={() => { setEditId(null); setErro('') }} className={btnSecundario}>
                        Cancelar
                      </button>
                      <button type="submit" disabled={busy} className={btnPrimario}>
                        {busy ? 'Salvando...' : 'Salvar'}
                      </button>
                    </div>
                  </form>
                </li>
              ) : podeEditar && excluir?.id === et.id ? (
                <li key={et.id} className="px-5 py-4 space-y-3">
                  <p className="text-sm text-tinta">{textoConfirmacaoExcluir(et.name, excluir.n)}</p>
                  <div className="flex justify-end gap-2">
                    <button type="button" disabled={busy} onClick={() => { setExcluir(null); setErro('') }} className={btnSecundario}>
                      Cancelar
                    </button>
                    <button type="button" disabled={busy} onClick={() => void confirmarExclusao()} className={btnPerigo}>
                      {busy ? 'Excluindo...' : 'Excluir'}
                    </button>
                  </div>
                </li>
              ) : (
                <li key={et.id} className="flex items-center gap-3 px-5 py-4">
                  <Bolinha cor={et.color} />
                  <p className="flex-1 min-w-0 text-sm font-medium text-tinta truncate">{et.name}</p>
                  {podeEditar && (
                    <>
                      <button type="button" disabled={busy} onClick={() => abrirEdicao(et)} aria-label={`Editar ${et.name}`} className={btnSecundario}>
                        Editar
                      </button>
                      <button type="button" disabled={busy} onClick={() => void pedirExclusao(et)} aria-label={`Excluir ${et.name}`} className={btnSecundario}>
                        Excluir
                      </button>
                    </>
                  )}
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
