'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useClinicStore } from '@/store/clinicStore'
import { useSomenteLeitura } from '@/lib/acesso/tela'
import { GradePermissoes, permissoesVazias } from '@/components/usuarios/GradePermissoes'
import { chamar, inputCls, selectCls, type CargoLinha } from '@/components/usuarios/tipos'
import type { Permissoes } from '@/lib/acesso/modulos'

interface Editor {
  id: string | null
  nome: string
  permissoes: Permissoes
}

export default function CargosPage() {
  const { clinicId, modulosPlano } = useClinicStore()
  // Clínica bloqueada: o servidor recusa as gravações, então a tela só mostra.
  const somenteLeitura = useSomenteLeitura()
  const [cargos, setCargos] = useState<CargoLinha[]>([])
  const [loading, setLoading] = useState(true)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [apagando, setApagando] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const carregar = useCallback(async () => {
    const r = await chamar<{ cargos: CargoLinha[] }>('/api/cargos')
    if (r.ok) setCargos(r.data.cargos); else setToast({ text: r.error, error: true })
    setLoading(false)
  }, [])

  useEffect(() => { if (clinicId) carregar() }, [clinicId, carregar]) // eslint-disable-line react-hooks/set-state-in-effect

  function abrirNovo() {
    setError('')
    setEditor({ id: null, nome: '', permissoes: permissoesVazias() })
  }

  function abrirEdicao(c: CargoLinha) {
    setError('')
    setEditor({ id: c.id, nome: c.nome, permissoes: { ...c.permissoes } })
  }

  function copiarDe(id: string) {
    const origem = cargos.find((c) => c.id === id)
    if (origem) setEditor((e) => (e ? { ...e, permissoes: { ...origem.permissoes } } : e))
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault()
    if (!editor) return
    if (!editor.nome.trim()) { setError('Informe o nome do cargo.'); return }
    setError('')
    setSaving(true)
    // O PATCH substitui o mapa inteiro: sempre vão todos os módulos.
    const body = { nome: editor.nome.trim(), permissoes: editor.permissoes }
    const r = editor.id
      ? await chamar(`/api/cargos/${editor.id}`, { method: 'PATCH', body })
      : await chamar('/api/cargos', { method: 'POST', body })
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setEditor(null)
    setToast({ text: editor.id ? 'Cargo salvo.' : 'Cargo criado.', error: false })
    carregar()
  }

  async function apagar(c: CargoLinha) {
    setApagando(c.id)
    const r = await chamar(`/api/cargos/${c.id}`, { method: 'DELETE' })
    setApagando(null)
    if (!r.ok) setToast({ text: r.error, error: true })
    else setToast({ text: 'Cargo apagado.', error: false })
    carregar()
  }

  return (
    <div className="p-6 max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link href="/configuracoes" aria-label="Voltar" className="p-1.5 rounded-lg hover:bg-porcelana text-tinta-3">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight">Cargos</h1>
        </div>
        {!somenteLeitura && (
          <button
            onClick={abrirNovo}
            className="flex items-center gap-1.5 px-4 h-9 bg-petroleo text-white text-sm font-medium rounded-lg hover:bg-petroleo-escuro transition-colors"
          >
            <Plus className="w-4 h-4" /> Novo cargo
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-linha divide-y divide-porcelana">
          {cargos.map((c) => (
            <div key={c.id} className="flex items-center gap-4 px-5 py-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-tinta flex items-center gap-2">
                  {c.nome}
                  {c.ehDono && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-porcelana text-petroleo">Acesso total</span>
                  )}
                </p>
                <p className="text-xs text-tinta-3">
                  {c.usuarios === 1 ? '1 usuário' : `${c.usuarios} usuários`}
                </p>
              </div>
              {!c.ehDono && !somenteLeitura && (
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => abrirEdicao(c)} aria-label={`Editar ${c.nome}`}
                    className="p-1.5 rounded-lg text-tinta-3 hover:bg-porcelana hover:text-tinta-2 transition-colors">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => apagar(c)}
                    disabled={c.usuarios > 0 || apagando === c.id}
                    aria-label={`Apagar ${c.nome}`}
                    title={c.usuarios > 0 ? 'Cargo com usuários não pode ser apagado' : undefined}
                    className="p-1.5 rounded-lg text-tinta-3 hover:bg-red-50 hover:text-red-500 transition-colors disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-tinta-3"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {editor && !somenteLeitura && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditor(null)} />
          <div role="dialog" aria-label={editor.id ? 'Editar cargo' : 'Novo cargo'} className="relative bg-white rounded-xl shadow-xl w-full max-w-xl mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-linha">
              <h2 className="text-base font-semibold text-tinta">{editor.id ? 'Editar cargo' : 'Novo cargo'}</h2>
              <button type="button" onClick={() => setEditor(null)} aria-label="Fechar" className="p-1 rounded text-tinta-4 hover:text-tinta-2">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={salvar} className="p-5 space-y-4">
              <div>
                <label htmlFor="cargo-nome" className="block text-sm font-medium text-tinta mb-1">Nome *</label>
                <input id="cargo-nome" value={editor.nome} onChange={(e) => setEditor({ ...editor, nome: e.target.value })}
                  className={inputCls} placeholder="Auxiliar" />
              </div>
              {!editor.id && (
                <div>
                  <label htmlFor="cargo-copiar" className="block text-sm font-medium text-tinta mb-1">Copiar de</label>
                  <select id="cargo-copiar" defaultValue="" onChange={(e) => e.target.value && copiarDe(e.target.value)}
                    className={`${selectCls} w-full h-10`}>
                    <option value="">Começar do zero</option>
                    {cargos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                </div>
              )}
              <div>
                <p className="block text-sm font-medium text-tinta mb-2">Permissões</p>
                <GradePermissoes valor={editor.permissoes} modulosPlano={modulosPlano} onChange={(permissoes) => setEditor({ ...editor, permissoes })} />
              </div>
              {error && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setEditor(null)}
                  className="flex-1 h-10 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana">
                  Cancelar
                </button>
                <button type="submit" disabled={saving}
                  className="flex-1 h-10 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
                  {saving ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className={`fixed bottom-4 right-4 z-[60] text-white text-sm px-4 py-2 rounded-lg shadow-lg max-w-sm ${toast.error ? 'bg-red-600' : 'bg-tinta'}`}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
