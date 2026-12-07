'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ChevronLeft, CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { exibirCpfCnpj, exibirTelefone, mascaraCpfCnpj, mascaraTelefone, soDigitos } from '@/lib/mascaras'
import { useClinicStore } from '@/store/clinicStore'
import { usePode } from '@/lib/acesso/tela'
import { parseValidityDays } from '@/lib/orcamentos/aba'

export default function ClinicaPage() {
  const { clinicId } = useClinicStore()
  const podeEditar = usePode('configuracoes', 'write')
  const [name, setName] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [validity, setValidity] = useState('30')
  // auto_close_since: data em que a opção foi ligada (null = desligada). Só vale para consultas dali em diante.
  const [fecharDia, setFecharDia] = useState(false)
  const [fecharDiaDesde, setFecharDiaDesde] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!clinicId) return
    async function load() {
      const supabase = createClient()
      const { data } = await supabase.from('clinics').select('*').eq('id', clinicId).single()
      if (data) {
        setName(data.name || '')
        setCnpj(exibirCpfCnpj(data.cnpj))
        setPhone(exibirTelefone(data.phone))
        setAddress(data.address || '')
        setValidity(String(data.budget_validity_days ?? 30))
        setFecharDia(!!data.auto_close_since)
        setFecharDiaDesde(data.auto_close_since ?? null)
      }
      setLoading(false)
    }
    load()
  }, [clinicId])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) { setError('Nome da clínica é obrigatório.'); return }
    const v = parseValidityDays(validity)
    if (!v.ok) { setError(v.error); return }
    setError('')
    setSaving(true)
    const supabase = createClient()
    // Ligar grava a data de agora; manter ligada preserva a data original; desligar grava null.
    // Só manda a coluna quando a opção mudou: o resto das configurações salva mesmo sem o GRANT dela.
    const mudouFecharDia = fecharDia !== !!fecharDiaDesde
    const autoCloseSince = fecharDia ? (fecharDiaDesde ?? new Date().toISOString()) : null
    const { data: updated, error: err } = await supabase
      .from('clinics')
      .update({ name: name.trim(), cnpj: soDigitos(cnpj) || null, phone: soDigitos(phone) || null, address: address || null, budget_validity_days: v.days, ...(mudouFecharDia ? { auto_close_since: autoCloseSince } : {}) })
      .eq('id', clinicId)
      .select('id')
    setSaving(false)
    if (err) { setError(`Erro ao salvar: ${err.message}`); return }
    // RLS recusa o UPDATE sem erro (0 linhas): não é "Salvo".
    if (!updated || updated.length === 0) { setError('Não foi possível salvar: nenhuma alteração foi aplicada. Verifique suas permissões.'); return }
    setFecharDiaDesde(autoCloseSince)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="p-6 max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/configuracoes" className="p-1.5 rounded-lg hover:bg-porcelana text-tinta-3">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight">Configurações da clínica</h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="bg-white rounded-xl border border-linha p-6">
          <fieldset disabled={!podeEditar} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Nome da clínica *</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
              placeholder="Ex: Clínica Odontológica Anne"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-tinta mb-1">CPF ou CNPJ</label>
            <input
              value={cnpj}
              onChange={(e) => setCnpj(mascaraCpfCnpj(e.target.value))}
              inputMode="numeric"
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
              placeholder="00.000.000/0001-00"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Telefone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(mascaraTelefone(e.target.value))}
              type="tel"
              inputMode="tel"
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
              placeholder="(11) 99999-0000"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Endereço</label>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo resize-none"
              placeholder="Rua, número, bairro, cidade — SP"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Validade padrão dos orçamentos (dias)</label>
            <input
              type="number"
              min={1}
              max={180}
              value={validity}
              onChange={(e) => setValidity(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo"
            />
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-tinta">
              <input
                type="checkbox"
                checked={fecharDia}
                onChange={(e) => setFecharDia(e.target.checked)}
                className="w-4 h-4 accent-petroleo"
              />
              Fechar o dia automaticamente
            </label>
            <p className="text-xs text-tinta-3 mt-1">
              Use só se a clínica marca a chegada dos pacientes; senão todas as consultas viram Faltou.
            </p>
          </div>

          {!podeEditar && (
            <p className="text-xs text-tinta-3">Só quem edita as Configurações da clínica muda estes dados.</p>
          )}
          </fieldset>

          {error && (
            <p className="mt-5 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          {podeEditar && (
            <div className="flex items-center justify-between pt-7">
              {saved && (
                <span className="flex items-center gap-1.5 text-sm text-[#10B981] font-medium">
                  <CheckCircle2 className="w-4 h-4" /> Salvo com sucesso
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="ml-auto h-10 px-6 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  )
}
