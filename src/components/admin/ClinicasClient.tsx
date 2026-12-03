'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { chamar, inputCls, selectCls } from '@/components/usuarios/tipos'
import { SeloSituacao } from '@/components/admin/SeloSituacao'
import { ROTULO_SITUACAO, SITUACOES, hojeSaoPaulo } from '@/lib/plataforma/situacao'
import { filtrarClinicas, formatarData, rotuloLimite } from '@/lib/plataforma/formatoAdmin'
import type { ClinicaLista } from '@/lib/plataforma/clinicasRepo'

type PlanoOpcao = { id: string; nome: string }

export function ClinicasClient() {
  const [clinicas, setClinicas] = useState<ClinicaLista[]>([])
  const [planos, setPlanos] = useState<PlanoOpcao[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('')
  const [plano, setPlano] = useState('')

  useEffect(() => {
    let vivo = true
    Promise.all([
      chamar<{ clinicas: ClinicaLista[] }>('/api/admin/clinicas'),
      chamar<{ planos: PlanoOpcao[] }>('/api/admin/planos'),
    ]).then(([c, p]) => {
      if (!vivo) return
      if (c.ok) setClinicas(c.data.clinicas); else setErro(c.error)
      if (p.ok) setPlanos(p.data.planos)
      setLoading(false)
    })
    return () => { vivo = false }
  }, [])

  const visiveis = useMemo(() => filtrarClinicas(clinicas, { busca, situacao, plano }), [clinicas, busca, situacao, plano])
  const aApagar = useMemo(() => {
    const hoje = hojeSaoPaulo(new Date())
    return clinicas.filter((c) => c.deleteAfter !== null && c.deleteAfter <= hoje)
  }, [clinicas])

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-tinta">Clínicas</h1>

      <div className="flex flex-wrap gap-3">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome"
          aria-label="Buscar por nome"
          className={`${inputCls} max-w-xs`}
        />
        <select value={situacao} onChange={(e) => setSituacao(e.target.value)} aria-label="Situação" className={`${selectCls} h-10`}>
          <option value="">Todas as situações</option>
          {SITUACOES.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
        </select>
        <select value={plano} onChange={(e) => setPlano(e.target.value)} aria-label="Plano" className={`${selectCls} h-10`}>
          <option value="">Todos os planos</option>
          {planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </div>

      {erro && <p className="text-sm text-destructive">{erro}</p>}

      <div className="bg-white rounded-xl border border-linha overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-tinta-3 border-b border-linha">
              <th className="px-4 py-3 font-medium">Clínica</th>
              <th className="px-4 py-3 font-medium">Plano</th>
              <th className="px-4 py-3 font-medium">Situação</th>
              <th className="px-4 py-3 font-medium">Fim do teste</th>
              <th className="px-4 py-3 font-medium">Próxima cobrança</th>
              <th className="px-4 py-3 font-medium">Dentistas</th>
              <th className="px-4 py-3 font-medium">Criada em</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="px-4 py-6 text-tinta-3">Carregando…</td></tr>}
            {!loading && visiveis.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-tinta-3">Nenhuma clínica encontrada.</td></tr>}
            {visiveis.map((c) => (
              <tr key={c.id} className="border-b border-porcelana last:border-0 hover:bg-porcelana-2">
                <td className="px-4 py-3">
                  <Link href={`/admin/clinicas/${c.id}`} className="font-medium text-petroleo hover:underline">{c.nome}</Link>
                </td>
                <td className="px-4 py-3 text-tinta-2">{c.plano?.nome ?? '—'}</td>
                <td className="px-4 py-3"><SeloSituacao situacao={c.situacao} bloqueada={c.bloqueada} /></td>
                <td className="px-4 py-3 text-tinta-2">{formatarData(c.trialEndsAt)}</td>
                <td className="px-4 py-3 text-tinta-2">{formatarData(c.proximaCobranca)}</td>
                <td className="px-4 py-3 text-tinta-2">{c.profissionais} / {rotuloLimite(c.maxProfissionais)}</td>
                <td className="px-4 py-3 text-tinta-2">{formatarData(c.criadaEm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {aApagar.length > 0 && (
        <section className="bg-white rounded-xl border border-linha p-4">
          <h2 className="font-semibold text-tinta mb-1">Clínicas a apagar</h2>
          <p className="text-xs text-tinta-3 mb-3">
            Prazo de retenção vencido. A exclusão virá em etapa futura, junto com a exportação dos dados.
          </p>
          <ul className="text-sm space-y-1">
            {aApagar.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/clinicas/${c.id}`} className="text-petroleo hover:underline">{c.nome}</Link>
                <span className="text-tinta-3"> — apagar desde {formatarData(c.deleteAfter)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
