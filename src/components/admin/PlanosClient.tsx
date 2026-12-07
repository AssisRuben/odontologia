'use client'

import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { chamar, inputCls } from '@/components/usuarios/tipos'
import { MODULOS, MODULOS_ESSENCIAIS, MODULOS_SO_DE_PLANO, ROTULO_MODULO_DE_PLANO, type Modulo, type ModuloDePlano } from '@/lib/acesso/modulos'
import { planoVazio } from '@/lib/plataforma/planos'
import { formatarCentavos, reaisParaCentavos, rotuloLimite } from '@/lib/plataforma/formatoAdmin'

type Plano = {
  id: string; nome: string; descricao: string; precoCentavos: number; maxProfissionais: number | null
  diasTeste: number; modulos: ModuloDePlano[]; publico: boolean; ativo: boolean; ordem: number; clinicas: number
}

type Form = {
  id: string | null; nome: string; descricao: string; preco: string; max: string; diasTeste: string
  ordem: string; modulos: ModuloDePlano[]; publico: boolean; ativo: boolean
}

const VAZIO: Form = {
  id: null, nome: '', descricao: '', preco: '', max: '', diasTeste: '14', ordem: '0',
  modulos: planoVazio().modulos, publico: true, ativo: true,
}

const reais = (c: number) => (c / 100).toFixed(2).replace('.', ',')

function doPlano(p: Plano): Form {
  return {
    id: p.id, nome: p.nome, descricao: p.descricao, preco: reais(p.precoCentavos),
    max: p.maxProfissionais === null ? '' : String(p.maxProfissionais), diasTeste: String(p.diasTeste),
    ordem: String(p.ordem), modulos: p.modulos, publico: p.publico, ativo: p.ativo,
  }
}

export function PlanosClient() {
  const [planos, setPlanos] = useState<Plano[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    const r = await chamar<{ planos: Plano[] }>('/api/admin/planos')
    if (r.ok) setPlanos(r.data.planos); else setErro(r.error)
    setLoading(false)
  }, [])

  useEffect(() => { carregar() }, [carregar]) // eslint-disable-line react-hooks/set-state-in-effect

  function abrir(f: Form) { setErro(null); setForm(f) }

  async function salvar() {
    if (!form) return
    const precoCentavos = reaisParaCentavos(form.preco)
    if (precoCentavos === null) { setErro('Preço inválido. Use o formato 99,90.'); return }
    const max = form.max.trim()
    if (max !== '' && !/^\d+$/.test(max)) { setErro('Máximo de dentistas deve ser vazio (sem limite) ou um número inteiro.'); return }
    const dias = form.diasTeste.trim()
    const ordem = form.ordem.trim()
    if (!/^\d+$/.test(dias)) { setErro('Dias de teste deve ser um número inteiro.'); return }
    if (!/^-?\d+$/.test(ordem)) { setErro('Ordem deve ser um número inteiro.'); return }
    const corpo = {
      nome: form.nome, descricao: form.descricao, precoCentavos,
      maxProfissionais: max === '' ? null : Number(max), diasTeste: Number(dias), ordem: Number(ordem),
      modulos: form.modulos.filter((m) => !MODULOS_ESSENCIAIS.includes(m as Modulo)),
      publico: form.publico, ativo: form.ativo,
    }
    setSalvando(true)
    setErro(null)
    const r = form.id
      ? await chamar(`/api/admin/planos/${form.id}`, { method: 'PATCH', body: corpo })
      : await chamar('/api/admin/planos', { method: 'POST', body: corpo })
    setSalvando(false)
    if (!r.ok) { setErro(r.error); return }
    setForm(null)
    await carregar()
  }

  function alternarModulo(m: ModuloDePlano) {
    setForm((f) => f && { ...f, modulos: f.modulos.includes(m) ? f.modulos.filter((x) => x !== m) : [...f.modulos, m] })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-tinta">Planos</h1>
        <Button onClick={() => abrir(VAZIO)}><Plus className="w-4 h-4" /> Novo plano</Button>
      </div>

      {erro && !form && <p className="text-sm text-destructive">{erro}</p>}

      <div className="bg-white rounded-xl border border-linha overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-tinta-3 border-b border-linha">
              <th className="px-4 py-3 font-medium">Plano</th>
              <th className="px-4 py-3 font-medium">Preço</th>
              <th className="px-4 py-3 font-medium">Dentistas</th>
              <th className="px-4 py-3 font-medium">Teste</th>
              <th className="px-4 py-3 font-medium">Clínicas</th>
              <th className="px-4 py-3 font-medium">Visibilidade</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="px-4 py-6 text-tinta-3">Carregando…</td></tr>}
            {planos.map((p) => (
              <tr key={p.id} className="border-b border-porcelana last:border-0">
                <td className="px-4 py-3 font-medium text-tinta">{p.nome}{!p.ativo && <span className="ml-2 text-xs text-tinta-3">(inativo)</span>}</td>
                <td className="px-4 py-3 text-tinta-2">{formatarCentavos(p.precoCentavos)}</td>
                <td className="px-4 py-3 text-tinta-2">{rotuloLimite(p.maxProfissionais)}</td>
                <td className="px-4 py-3 text-tinta-2">{p.diasTeste} dias</td>
                <td className="px-4 py-3 text-tinta-2">{p.clinicas}</td>
                <td className="px-4 py-3 text-tinta-2">{p.publico ? 'Público' : 'Privado'}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant="outline" size="sm" onClick={() => abrir(doPlano(p))}>Editar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <section className="bg-white rounded-xl border border-linha p-4 space-y-4 max-w-2xl">
          <h2 className="font-semibold text-tinta">{form.id ? 'Editar plano' : 'Novo plano'}</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-sm text-tinta-2">Nome
              <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} className={inputCls} />
            </label>
            <label className="col-span-2 text-sm text-tinta-2">Descrição
              <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} className={inputCls} />
            </label>
            <label className="text-sm text-tinta-2">Preço mensal (R$)
              <input value={form.preco} onChange={(e) => setForm({ ...form, preco: e.target.value })} inputMode="decimal" placeholder="99,90" className={inputCls} />
            </label>
            <label className="text-sm text-tinta-2">Máximo de dentistas
              <input value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} inputMode="numeric" placeholder="Vazio = sem limite" className={inputCls} />
            </label>
            <label className="text-sm text-tinta-2">Dias de teste
              <input value={form.diasTeste} onChange={(e) => setForm({ ...form, diasTeste: e.target.value })} inputMode="numeric" className={inputCls} />
            </label>
            <label className="text-sm text-tinta-2">Ordem
              <input value={form.ordem} onChange={(e) => setForm({ ...form, ordem: e.target.value })} inputMode="numeric" className={inputCls} />
            </label>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-tinta mb-2">Módulos</legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[...MODULOS, ...MODULOS_SO_DE_PLANO].map((m) => {
                const essencial = MODULOS_ESSENCIAIS.includes(m as Modulo)
                return (
                  <label key={m} className="flex items-center gap-2 text-sm text-tinta-2">
                    <input
                      type="checkbox"
                      checked={essencial || form.modulos.includes(m)}
                      disabled={essencial}
                      onChange={() => alternarModulo(m)}
                    />
                    {ROTULO_MODULO_DE_PLANO[m]}
                    {essencial && <span className="text-xs text-tinta-4">essencial</span>}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div className="flex gap-6 text-sm text-tinta-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.publico} onChange={(e) => setForm({ ...form, publico: e.target.checked })} /> Público
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} /> Ativo
            </label>
          </div>

          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
          <div className="flex gap-2">
            <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
            <Button variant="outline" onClick={() => setForm(null)} disabled={salvando}>Cancelar</Button>
          </div>
        </section>
      )}
    </div>
  )
}
