'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  CORES_ETIQUETA,
  MAX_NOME_ETIQUETA,
  PALETA_ETIQUETAS,
  alternarPreservando,
  corPadraoNova,
  etiquetasDaConsulta,
  type CorEtiqueta,
  type Etiqueta,
} from '@/lib/agenda/etiquetas'
import { criarEtiqueta } from '@/lib/agenda/etiquetas-dados'

function Bolinha({ cor }: { cor: CorEtiqueta }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
      style={{ backgroundColor: PALETA_ETIQUETAS[cor].hex }}
    />
  )
}

/**
 * Etiquetas da consulta. O painel abre embaixo do campo (dentro do fluxo, não flutuante),
 * para não ser cortado pela rolagem da janela.
 */
export function CampoEtiquetas({
  clinicId,
  etiquetas,
  valor,
  onChange,
  onCriada,
}: {
  clinicId: string
  etiquetas: Etiqueta[]
  valor: string[]
  onChange: (ids: string[]) => void
  onCriada: (e: Etiqueta) => void
}) {
  const id = useId()
  const [aberto, setAberto] = useState(false)
  const [erro, setErro] = useState('')
  const [criando, setCriando] = useState(false)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState<CorEtiqueta>('vermelho')
  const [salvando, setSalvando] = useState(false)
  const [erroCriar, setErroCriar] = useState('')
  const raiz = useRef<HTMLDivElement>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const campoNome = useRef<HTMLInputElement>(null)

  const porId = useMemo(() => new Map(etiquetas.map((e) => [e.id, e])), [etiquetas])
  const escolhidas = etiquetasDaConsulta({ tag_ids: valor }, porId)

  // Fecha o painel; o formulário de criar e os erros só existem com ele aberto.
  function fechar() {
    setAberto(false)
    setCriando(false)
    setErro('')
    setErroCriar('')
  }
  const fecharRef = useRef(fechar)
  useEffect(() => { fecharRef.current = fechar })

  // Clique fora fecha.
  useEffect(() => {
    if (!aberto) return
    function aoClicar(e: MouseEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) fecharRef.current()
    }
    document.addEventListener('mousedown', aoClicar)
    return () => document.removeEventListener('mousedown', aoClicar)
  }, [aberto])

  useEffect(() => {
    if (criando) campoNome.current?.focus()
  }, [criando])

  // Ids que a tela não conhece (outra aba, lista que não carregou) são mantidos; o banco descarta os excluídos.
  function marcar(tagId: string) {
    const r = alternarPreservando(valor, new Set(porId.keys()), tagId)
    setErro(r.erro ?? '')
    if (!r.erro) onChange(r.ids)
  }

  function abrirCriar() {
    setNome('')
    setCor(corPadraoNova(etiquetas))
    setErroCriar('')
    setCriando(true)
  }

  async function criar() {
    if (salvando) return
    setSalvando(true)
    setErroCriar('')
    const r = await criarEtiqueta(createClient(), clinicId, nome, cor, etiquetas)
    setSalvando(false)
    if (r.ok) {
      onCriada(r.etiqueta)
      setCriando(false)
      marcarNova(r.etiqueta.id)
      botao.current?.focus()
      return
    }
    setErroCriar(r.erro)
    if (r.existente) {
      if (!porId.has(r.existente.id)) onCriada(r.existente)
      marcarNova(r.existente.id)
    }
  }

  // Só marca (nunca desmarca) a etiqueta recém-criada ou a existente com o mesmo nome.
  function marcarNova(tagId: string) {
    if (!valor.includes(tagId)) marcar(tagId)
  }

  return (
    <div
      ref={raiz}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && aberto) {
          e.preventDefault()
          e.stopPropagation()
          fechar()
          botao.current?.focus()
        }
      }}
    >
      <span id={`${id}-rotulo`} className="block text-sm font-medium text-tinta mb-1">Etiquetas</span>
      <button
        ref={botao}
        type="button"
        aria-labelledby={`${id}-rotulo ${id}-resumo`}
        aria-expanded={aberto}
        aria-controls={`${id}-painel`}
        onClick={() => (aberto ? fechar() : setAberto(true))}
        className="w-full min-h-10 px-3 py-1.5 flex items-center gap-2 rounded-lg border border-linha bg-white text-sm text-left hover:border-petroleo focus:outline-none focus:ring-2 focus:ring-petroleo transition-colors"
      >
        <span id={`${id}-resumo`} className="flex-1 flex flex-wrap gap-1.5 min-w-0">
          {escolhidas.length === 0 ? (
            <span className="text-tinta-3">Nenhuma</span>
          ) : (
            escolhidas.map((e) => (
              <span key={e.id} className="inline-flex items-center gap-1.5 max-w-full px-2 py-0.5 rounded-full bg-porcelana text-xs text-tinta">
                <Bolinha cor={e.color} />
                <span className="truncate">{e.name}</span>
              </span>
            ))
          )}
        </span>
        <ChevronDown aria-hidden="true" className={`w-4 h-4 shrink-0 text-tinta-3 transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>

      {aberto && (
        <div id={`${id}-painel`} className="mt-1 rounded-lg border border-linha bg-white">
          {etiquetas.length > 0 && (
            <ul aria-labelledby={`${id}-rotulo`} className="max-h-56 overflow-y-auto py-1">
              {etiquetas.map((e) => (
                <li key={e.id}>
                  <label className="flex items-center gap-2.5 px-3 py-2 text-sm text-tinta cursor-pointer hover:bg-porcelana has-[:focus-visible]:bg-porcelana">
                    <input
                      type="checkbox"
                      checked={valor.includes(e.id)}
                      onChange={() => marcar(e.id)}
                      // Enter marca, em vez de enviar o formulário da janela.
                      onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); marcar(e.id) } }}
                      className="w-4 h-4 accent-petroleo focus:outline-none focus-visible:ring-2 focus-visible:ring-petroleo rounded"
                    />
                    <Bolinha cor={e.color} />
                    <span className="truncate">{e.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {erro && <p role="alert" className="px-3 pb-2 text-xs text-red-600">{erro}</p>}

          {!criando ? (
            <button
              type="button"
              onClick={abrirCriar}
              className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm font-medium text-petroleo text-left rounded-b-lg hover:bg-porcelana focus:outline-none focus-visible:bg-porcelana focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-petroleo ${etiquetas.length > 0 ? 'border-t border-linha' : 'rounded-t-lg'}`}
            >
              <Plus aria-hidden="true" className="w-4 h-4 shrink-0" />
              Criar nova etiqueta
            </button>
          ) : (
            <div className={`p-3 space-y-2.5 bg-porcelana rounded-b-lg ${etiquetas.length > 0 ? 'border-t border-linha' : 'rounded-t-lg'}`}>
              <input
                ref={campoNome}
                aria-label="Nome da nova etiqueta"
                value={nome}
                maxLength={MAX_NOME_ETIQUETA}
                onChange={(e) => { setNome(e.target.value); setErroCriar('') }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void criar() } }}
                placeholder="Nome da etiqueta"
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm bg-white focus:outline-none focus:ring-2 focus:ring-petroleo"
              />
              <div role="group" aria-label="Cor da etiqueta" className="flex flex-wrap gap-2">
                {CORES_ETIQUETA.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={PALETA_ETIQUETAS[c].nome}
                    aria-pressed={c === cor}
                    onClick={() => setCor(c)}
                    className={`w-7 h-7 rounded-full border-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-petroleo ${c === cor ? 'border-tinta' : 'border-white'}`}
                    style={{ backgroundColor: PALETA_ETIQUETAS[c].hex }}
                  />
                ))}
              </div>
              {erroCriar && <p role="alert" className="text-xs text-red-600">{erroCriar}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void criar()}
                  disabled={salvando}
                  className="h-9 px-4 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-petroleo disabled:opacity-50"
                >
                  {salvando ? 'Criando...' : 'Criar'}
                </button>
                <button
                  type="button"
                  onClick={() => { setCriando(false); setErroCriar(''); botao.current?.focus() }}
                  className="h-9 px-4 rounded-lg border border-linha text-sm text-tinta-2 bg-white hover:bg-porcelana-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-petroleo"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
