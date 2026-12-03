'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { chamar, inputCls, selectCls, type CargoLinha, type ProfissionalOpcao } from './tipos'

interface Props {
  cargos: CargoLinha[]
  profissionais: ProfissionalOpcao[]
  /** Profissionais que já têm usuário (não podem ser ligados de novo). */
  profissionaisLigados: Set<string>
  onClose: () => void
  onSent: (mensagem: string) => void
}

export function ModalConvite({ cargos, profissionais, profissionaisLigados, onClose, onSent }: Props) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [cargoId, setCargoId] = useState(cargos.find((c) => !c.ehDono)?.id ?? '')
  const [profissionalId, setProfissionalId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!nome.trim()) { setError('Informe o nome.'); return }
    if (!email.trim()) { setError('Informe o e-mail.'); return }
    if (!cargoId) { setError('Escolha o cargo.'); return }
    setError('')
    setSaving(true)
    const r = await chamar<{ convidado: boolean }>('/api/usuarios', {
      method: 'POST',
      body: { nome: nome.trim(), email: email.trim(), cargoId, profissionalId: profissionalId || null },
    })
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    onSent(
      r.data.convidado
        ? `Convite enviado para ${email.trim()}.`
        : `${nome.trim()} já tinha conta e já pode entrar.`,
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div role="dialog" aria-label="Convidar usuário" className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-linha">
          <h2 className="text-base font-semibold text-tinta">Convidar usuário</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1 rounded text-tinta-4 hover:text-tinta-2">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={enviar} className="p-5 space-y-4">
          <div>
            <label htmlFor="conv-nome" className="block text-sm font-medium text-tinta mb-1">Nome *</label>
            <input id="conv-nome" value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="conv-email" className="block text-sm font-medium text-tinta mb-1">E-mail *</label>
            <input id="conv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="conv-cargo" className="block text-sm font-medium text-tinta mb-1">Cargo *</label>
            <select id="conv-cargo" value={cargoId} onChange={(e) => setCargoId(e.target.value)} className={`${selectCls} w-full h-10`}>
              {cargos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="conv-prof" className="block text-sm font-medium text-tinta mb-1">Profissional da agenda</label>
            <select id="conv-prof" value={profissionalId} onChange={(e) => setProfissionalId(e.target.value)} className={`${selectCls} w-full h-10`}>
              <option value="">Nenhum</option>
              {profissionais.map((p) => (
                <option key={p.id} value={p.id} disabled={profissionaisLigados.has(p.id)}>
                  {p.name}{profissionaisLigados.has(p.id) ? ' (já tem usuário)' : ''}
                </option>
              ))}
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="flex-1 h-10 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
              {saving ? 'Enviando...' : 'Convidar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
