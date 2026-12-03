'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Patient } from '@/types'

/** Cadastro completo de paciente (tela de Pacientes e atalho da Nova consulta). Devolve o paciente criado. */
export function FormCadastroPaciente({ clinicId, inicial, onClose, onSaved }: {
  clinicId: string
  inicial?: { name?: string; phone?: string }
  onClose: () => void
  onSaved: (p: Patient) => void
}) {
  const [name, setName] = useState(inicial?.name ?? '')
  const [phone, setPhone] = useState(inicial?.phone ?? '')
  const [email, setEmail] = useState('')
  const [cpf, setCpf] = useState('')
  const [birthdate, setBirthdate] = useState('')
  const [gender, setGender] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    const supabase = createClient()
    const { data, error: err } = await supabase.from('patients')
      .insert({ clinic_id: clinicId, name, phone, email, cpf, birthdate: birthdate || null, gender })
      .select().single()
    if (err || !data) { setError('Erro ao salvar paciente.'); setLoading(false); return }
    onSaved(data as Patient)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-linha">
          <h2 className="text-lg font-semibold">Cadastrar paciente</h2>
          <button onClick={onClose} className="text-tinta-3 hover:text-tinta">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">Nome *</label>
            <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Nome completo"
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Telefone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(00) 00000-0000"
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo" />
            </div>
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">CPF</label>
              <input value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="000.000.000-00"
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-tinta mb-1">E-mail</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="paciente@email.com"
              className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Nascimento</label>
              <input type="date" value={birthdate} onChange={(e) => setBirthdate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo" />
            </div>
            <div>
              <label className="block text-sm font-medium text-tinta mb-1">Sexo</label>
              <select value={gender} onChange={(e) => setGender(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo bg-white">
                <option value="">Selecione</option>
                <option value="M">Masculino</option>
                <option value="F">Feminino</option>
                <option value="O">Outro</option>
              </select>
            </div>
          </div>
          {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-lg border border-linha text-sm text-tinta-3 hover:bg-porcelana">Cancelar</button>
            <button type="submit" disabled={loading} className="flex-1 h-10 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
              {loading ? 'Salvando...' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
