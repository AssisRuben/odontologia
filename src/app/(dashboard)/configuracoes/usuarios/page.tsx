'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useClinicStore } from '@/store/clinicStore'
import { useSomenteLeitura } from '@/lib/acesso/tela'
import { ModalConvite } from '@/components/usuarios/ModalConvite'
import {
  chamar, selectCls,
  type CargoLinha, type ProfissionalOpcao, type UsuarioLinha,
} from '@/components/usuarios/tipos'

function situacao(u: UsuarioLinha): string {
  if (!u.ativo) return 'Desativado'
  if (u.convitePendente) return 'Convite enviado'
  return 'Ativo'
}

export default function UsuariosPage() {
  const { clinicId } = useClinicStore()
  // Clínica bloqueada: o servidor recusa as gravações, então a tela só mostra.
  const somenteLeitura = useSomenteLeitura()
  const [usuarios, setUsuarios] = useState<UsuarioLinha[]>([])
  const [cargos, setCargos] = useState<CargoLinha[]>([])
  const [profissionais, setProfissionais] = useState<ProfissionalOpcao[]>([])
  const [loading, setLoading] = useState(true)
  const [convidando, setConvidando] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [meuUserId, setMeuUserId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  const carregar = useCallback(async () => {
    if (!clinicId) return
    const supabase = createClient()
    const [u, c, p, eu] = await Promise.all([
      chamar<{ usuarios: UsuarioLinha[] }>('/api/usuarios'),
      chamar<{ cargos: CargoLinha[] }>('/api/cargos'),
      supabase.from('professionals').select('id, name').eq('clinic_id', clinicId).order('name'),
      supabase.auth.getUser(),
    ])
    if (u.ok) setUsuarios(u.data.usuarios); else setToast({ text: u.error, error: true })
    if (c.ok) setCargos(c.data.cargos); else setToast({ text: c.error, error: true })
    if (p.data) setProfissionais(p.data as ProfissionalOpcao[])
    setMeuUserId(eu.data.user?.id ?? null)
    setLoading(false)
  }, [clinicId])

  useEffect(() => { carregar() }, [carregar]) // eslint-disable-line react-hooks/set-state-in-effect

  const ligados = useMemo(
    () => new Set(usuarios.map((u) => u.profissionalId).filter((x): x is string => !!x)),
    [usuarios],
  )

  async function editar(u: UsuarioLinha, body: Record<string, unknown>) {
    setOcupado(u.id)
    const r = await chamar(`/api/usuarios/${u.id}`, { method: 'PATCH', body })
    setOcupado(null)
    if (!r.ok) setToast({ text: r.error, error: true })
    await carregar()
  }

  async function reenviar(u: UsuarioLinha) {
    setOcupado(u.id)
    const r = await chamar(`/api/usuarios/${u.id}/reenviar`, { method: 'POST' })
    setOcupado(null)
    setToast(r.ok ? { text: `Link enviado para ${u.email}.`, error: false } : { text: r.error, error: true })
  }

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Link href="/configuracoes" aria-label="Voltar" className="p-1.5 rounded-lg hover:bg-porcelana text-tinta-3">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight">Usuários</h1>
        </div>
        {!somenteLeitura && (
          <button
            onClick={() => setConvidando(true)}
            disabled={loading || cargos.length === 0}
            className="flex items-center gap-1.5 px-4 h-9 bg-petroleo text-white text-sm font-medium rounded-lg hover:bg-petroleo-escuro transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> Convidar usuário
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-linha overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                <th className="px-4 py-3 font-medium">Nome</th>
                <th className="px-4 py-3 font-medium">E-mail</th>
                <th className="px-4 py-3 font-medium">Cargo</th>
                <th className="px-4 py-3 font-medium">Profissional da agenda</th>
                <th className="px-4 py-3 font-medium">Situação</th>
                <th className="px-4 py-3 font-medium"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-porcelana">
              {usuarios.map((u) => {
                const bloqueado = ocupado === u.id
                // Só a própria linha fica travada (o servidor recusa mudar o próprio acesso); outros Donos são editáveis.
                const propria = !meuUserId || u.userId === meuUserId
                const travada = propria || somenteLeitura
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3 text-tinta font-medium">{u.nome || '—'}</td>
                    <td className="px-4 py-3 text-tinta-2">{u.email}</td>
                    <td className="px-4 py-3">
                      {travada ? (
                        <span className="text-tinta-2">{u.cargoNome}</span>
                      ) : (
                        <select
                          aria-label={`Cargo de ${u.nome || u.email}`}
                          value={u.cargoId}
                          disabled={bloqueado}
                          onChange={(e) => editar(u, { cargoId: e.target.value })}
                          className={selectCls}
                        >
                          {cargos.map((c) => (
                            <option key={c.id} value={c.id}>{c.nome}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {travada ? (
                        <span className="text-tinta-2">{u.profissionalNome ?? '—'}</span>
                      ) : (
                        <select
                          aria-label={`Profissional da agenda de ${u.nome || u.email}`}
                          value={u.profissionalId ?? ''}
                          disabled={bloqueado}
                          onChange={(e) => editar(u, { profissionalId: e.target.value || null })}
                          className={selectCls}
                        >
                          <option value="">Nenhum</option>
                          {profissionais.map((p) => (
                            <option key={p.id} value={p.id} disabled={ligados.has(p.id) && p.id !== u.profissionalId}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3 text-tinta-2">{situacao(u)}</td>
                    <td className="px-4 py-3">
                      {!travada && (
                        <div className="flex items-center justify-end gap-3 whitespace-nowrap">
                          {u.ativo && (
                            <button onClick={() => reenviar(u)} disabled={bloqueado} className="text-xs text-petroleo hover:underline disabled:opacity-50">
                              {u.convitePendente ? 'Reenviar convite' : 'Enviar link de senha'}
                            </button>
                          )}
                          <button
                            onClick={() => editar(u, { ativo: !u.ativo })}
                            disabled={bloqueado}
                            className={`text-xs hover:underline disabled:opacity-50 ${u.ativo ? 'text-red-600' : 'text-petroleo'}`}
                          >
                            {u.ativo ? 'Desativar' : 'Reativar'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {convidando && !somenteLeitura && (
        <ModalConvite
          cargos={cargos}
          profissionais={profissionais}
          profissionaisLigados={ligados}
          onClose={() => setConvidando(false)}
          onSent={(text) => {
            setConvidando(false)
            setToast({ text, error: false })
            carregar()
          }}
        />
      )}

      {toast && (
        <div role="status" className={`fixed bottom-4 right-4 z-[60] text-white text-sm px-4 py-2 rounded-lg shadow-lg max-w-sm ${toast.error ? 'bg-red-600' : 'bg-tinta'}`}>
          {toast.text}
        </div>
      )}
    </div>
  )
}
