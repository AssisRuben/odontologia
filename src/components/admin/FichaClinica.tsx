'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { chamar, inputCls, selectCls } from '@/components/usuarios/tipos'
import { SeloSituacao } from '@/components/admin/SeloSituacao'
import { acoesCobranca, acoesSituacao, formatarCentavos, formatarData, vencimentoPadrao } from '@/lib/plataforma/formatoAdmin'
import { ROTULO_FORMA, STATUS_PAGOS, rotuloStatusCobranca } from '@/lib/assinatura/regras'
import type { CobrancaFicha } from '@/lib/plataforma/clinicasRepo'
import { hojeSaoPaulo, type Situacao } from '@/lib/plataforma/situacao'
import { exibirCpfCnpj, exibirTelefone } from '@/lib/mascaras'

type Ficha = {
  clinica: {
    id: string; nome: string; cnpj: string | null; telefone: string | null; endereco: string | null
    plano: { id: string; nome: string } | null; situacao: Situacao; bloqueada: boolean
    trialEndsAt: string | null; manualSuspension: boolean; cancelledAt: string | null
    deleteAfter: string | null; criadaEm: string
  }
  usuarios: { nome: string; email: string; cargo: string; ativo: boolean }[]
  cobranca: CobrancaFicha
  eventos: { quando: string; tipo: string; quemNome: string | null; detalhe: unknown }[]
  aApagar: boolean
}
type PlanoOpcao = { id: string; nome: string; ativo: boolean }

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-tinta-3">{rotulo}</dt>
      <dd className="text-sm text-tinta">{children || '—'}</dd>
    </div>
  )
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-linha p-4">
      <h2 className="font-semibold text-tinta mb-3">{titulo}</h2>
      {children}
    </section>
  )
}

export function FichaClinica({ id }: { id: string }) {
  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [planos, setPlanos] = useState<PlanoOpcao[]>([])
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ texto: string; erro: boolean; aviso?: boolean } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [planoSel, setPlanoSel] = useState('')
  const [ate, setAte] = useState('')
  const [confirmaNome, setConfirmaNome] = useState('')
  const [cancelando, setCancelando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [vencimento, setVencimento] = useState('')

  const carregar = useCallback(async () => {
    const [f, p] = await Promise.all([
      chamar<Ficha>(`/api/admin/clinicas/${id}`),
      chamar<{ planos: PlanoOpcao[] }>('/api/admin/planos'),
    ])
    if (f.ok) { setFicha(f.data); setErroCarga(null) } else setErroCarga(f.error)
    if (p.ok) setPlanos(p.data.planos)
  }, [id])

  useEffect(() => { carregar() }, [carregar]) // eslint-disable-line react-hooks/set-state-in-effect

  async function agir(body: Record<string, unknown>, ok: string) {
    setOcupado(true)
    setMsg(null)
    const r = await chamar<{ ok: true; aviso?: string }>(`/api/admin/clinicas/${id}`, { method: 'PATCH', body })
    setOcupado(false)
    if (!r.ok) setMsg({ texto: r.error, erro: true })
    else if (r.data?.aviso) setMsg({ texto: r.data.aviso, erro: false, aviso: true })
    else setMsg({ texto: ok, erro: false })
    if (r.ok) { setCancelando(false); setConfirmaNome(''); setGerando(false); await carregar() }
  }

  async function entrar() {
    setOcupado(true)
    setMsg(null)
    const r = await chamar<{ redirect: string }>(`/api/admin/clinicas/${id}/entrar`, { method: 'POST' })
    if (r.ok) { window.location.assign(r.data.redirect); return }
    setOcupado(false)
    setMsg({ texto: r.error, erro: true })
  }

  function confirmar(texto: string, body: Record<string, unknown>, ok: string) {
    if (window.confirm(texto)) agir(body, ok)
  }

  function abrirGerar() {
    setVencimento(vencimentoPadrao(ficha?.clinica.trialEndsAt ?? null, hojeSaoPaulo(new Date())))
    setGerando((v) => !v)
  }

  if (erroCarga) return <p className="text-sm text-destructive">{erroCarga}</p>
  if (!ficha) return <p className="text-sm text-tinta-3">Carregando…</p>
  const c = ficha.clinica
  const cob = ficha.cobranca
  const botoesCobranca = acoesCobranca(cob, c.situacao)
  const botoesSituacao = acoesSituacao({
    situacao: c.situacao, manualSuspension: c.manualSuspension, temAssinatura: cob.temAssinatura,
    temPaga: cob.cobrancas.some((f) => STATUS_PAGOS.includes(f.status)),
  })

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center gap-3 flex-wrap">
        <Link href="/admin" aria-label="Voltar" className="p-1.5 rounded-lg hover:bg-porcelana-2 text-tinta-3">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-xl font-semibold text-tinta">{c.nome}</h1>
        <SeloSituacao situacao={c.situacao} bloqueada={c.bloqueada} />
        <Button onClick={entrar} disabled={ocupado} className="ml-auto">Entrar como esta clínica</Button>
      </div>

      {msg && (
        <p role="status" className={`text-sm ${msg.erro ? 'text-destructive' : msg.aviso ? 'bg-gengiva-50 text-gengiva-escuro rounded-lg px-3 py-2' : 'text-petroleo'}`}>
          {msg.texto}
        </p>
      )}
      {ficha.aApagar && (
        <p className="text-sm bg-gengiva-50 text-gengiva-escuro rounded-lg px-3 py-2">
          Prazo de retenção vencido desde {formatarData(c.deleteAfter)}. Esta clínica está na lista de clínicas a apagar.
        </p>
      )}

      <Bloco titulo="Dados gerais">
        <dl className="grid grid-cols-2 gap-3">
          <Campo rotulo="CPF ou CNPJ">{exibirCpfCnpj(c.cnpj)}</Campo>
          <Campo rotulo="Telefone">{exibirTelefone(c.telefone)}</Campo>
          <Campo rotulo="Endereço">{c.endereco}</Campo>
          <Campo rotulo="Criada em">{formatarData(c.criadaEm)}</Campo>
          {c.cancelledAt && <Campo rotulo="Cancelada em">{formatarData(c.cancelledAt)}</Campo>}
          {c.deleteAfter && <Campo rotulo="Apagar a partir de">{formatarData(c.deleteAfter)}</Campo>}
        </dl>
      </Bloco>

      <Bloco titulo="Plano">
        <p className="text-sm text-tinta-2 mb-3">Plano atual: <strong>{c.plano?.nome ?? 'sem plano'}</strong></p>
        <div className="flex gap-2">
          <select value={planoSel} onChange={(e) => setPlanoSel(e.target.value)} aria-label="Novo plano" className={`${selectCls} h-10`}>
            <option value="">Escolha um plano</option>
            {planos.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <Button
            variant="outline"
            disabled={ocupado || !planoSel || planoSel === c.plano?.id}
            onClick={() => confirmar('Trocar o plano desta clínica?', { acao: 'plano', planoId: planoSel }, 'Plano alterado.')}
          >
            Trocar plano
          </Button>
        </div>
      </Bloco>

      <Bloco titulo="Cobrança">
        <dl className="grid grid-cols-2 gap-3 mb-3">
          <Campo rotulo="Forma de pagamento">{cob.forma ? ROTULO_FORMA[cob.forma] : null}</Campo>
          <Campo rotulo="E-mail de cobrança">{cob.emailCobranca}</Campo>
          <Campo rotulo="CPF/CNPJ de cobrança">{cob.documentoFinal && `final ${cob.documentoFinal}`}</Campo>
          <Campo rotulo="Assinatura no Asaas">{cob.temAssinatura ? 'Ativa' : 'Sem assinatura'}</Campo>
          {cob.cancelaEm && <Campo rotulo="Cancela em">{formatarData(cob.cancelaEm)}</Campo>}
        </dl>
        {cob.cobrancas.length === 0 ? <p className="text-sm text-tinta-3 mb-3">Nenhuma fatura.</p> : (
          <div className="overflow-x-auto mb-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-tinta-3 border-b border-linha">
                  <th className="py-2 pr-4 font-medium">Vencimento</th>
                  <th className="py-2 pr-4 font-medium">Valor</th>
                  <th className="py-2 pr-4 font-medium">Situação</th>
                  <th className="py-2 font-medium"><span className="sr-only">Fatura</span></th>
                </tr>
              </thead>
              <tbody>
                {cob.cobrancas.map((f, i) => (
                  <tr key={i} className="border-b border-porcelana last:border-0">
                    <td className="py-2 pr-4 text-tinta">{formatarData(f.vencimento)}</td>
                    <td className="py-2 pr-4 text-tinta-2">{formatarCentavos(f.valorCentavos)}</td>
                    <td className="py-2 pr-4 text-tinta-2">{rotuloStatusCobranca(f.status)}</td>
                    <td className="py-2">
                      {f.link && (
                        <a href={f.link} target="_blank" rel="noopener noreferrer" className="text-petroleo hover:underline">Abrir fatura</a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2 flex-wrap">
          {botoesCobranca.atualizar && (
            <Button variant="outline" disabled={ocupado} onClick={() => agir({ acao: 'atualizar' }, 'Cobrança atualizada do Asaas.')}>
              Atualizar do Asaas
            </Button>
          )}
          {botoesCobranca.gerar && (
            <Button variant="outline" disabled={ocupado} onClick={abrirGerar}>Gerar assinatura</Button>
          )}
        </div>
        {gerando && botoesCobranca.gerar && (
          <div className="mt-3 flex gap-2 items-center flex-wrap">
            <label htmlFor="vencimento-assinatura" className="text-sm text-tinta-2">Primeiro vencimento</label>
            <input id="vencimento-assinatura" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className={`${inputCls} max-w-[11rem]`} />
            <Button disabled={ocupado || !vencimento}
              onClick={() => confirmar(`Gerar a assinatura com primeiro vencimento em ${formatarData(vencimento)}?`, { acao: 'assinatura', vencimento }, 'Assinatura gerada.')}>
              Confirmar
            </Button>
          </div>
        )}
      </Bloco>

      <Bloco titulo="Situação">
        <p className="text-sm text-tinta-2 mb-3">
          {c.manualSuspension ? 'Suspensa manualmente pelo administrador.' : 'Situação controlada pelo plano e pelo teste.'}
        </p>
        <div className="flex gap-2 flex-wrap">
          {botoesSituacao.suspender && (
            <Button variant="outline" disabled={ocupado}
              onClick={() => confirmar('Suspender esta clínica? Ela passa a ser somente leitura.', { acao: 'suspender' }, 'Clínica suspensa.')}>
              Suspender
            </Button>
          )}
          {botoesSituacao.reativar && (
            <Button variant="outline" disabled={ocupado}
              onClick={() => confirmar('Reativar esta clínica?', { acao: 'reativar' }, 'Clínica reativada.')}>
              Reativar
            </Button>
          )}
          {botoesSituacao.cancelar && (
            <Button variant="destructive" disabled={ocupado} onClick={() => setCancelando((v) => !v)}>Cancelar</Button>
          )}
        </div>
        {cancelando && (
          <div className="mt-3 space-y-2">
            <p className="text-sm text-tinta-2">
              Cancelar deixa a clínica somente leitura e agenda a exclusão dos dados. Para confirmar, digite o nome da clínica:
              {' '}<strong>{c.nome}</strong>
            </p>
            <div className="flex gap-2">
              <input value={confirmaNome} onChange={(e) => setConfirmaNome(e.target.value)} aria-label="Nome da clínica" className={`${inputCls} max-w-sm`} />
              <Button
                variant="destructive"
                disabled={ocupado || confirmaNome.trim() !== c.nome}
                onClick={() => agir({ acao: 'cancelar' }, 'Clínica cancelada.')}
              >
                Confirmar cancelamento
              </Button>
            </div>
          </div>
        )}
      </Bloco>

      {botoesSituacao.estenderTeste && (
        <Bloco titulo="Teste">
          <p className="text-sm text-tinta-2 mb-3">Fim do teste: <strong>{formatarData(c.trialEndsAt)}</strong></p>
          {c.situacao === 'suspensa' && (
            <p className="text-sm text-tinta-2 mb-3">Suspensa pela cobrança sem nenhum pagamento: estender o teste volta a clínica para o teste.</p>
          )}
          <div className="flex gap-2">
            <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Novo fim do teste" className={`${inputCls} max-w-[11rem]`} />
            <Button variant="outline" disabled={ocupado || !ate}
              onClick={() => confirmar(`Estender o teste até ${formatarData(ate)}?`, { acao: 'teste', ate }, 'Teste estendido.')}>
              Estender teste
            </Button>
          </div>
        </Bloco>
      )}

      <Bloco titulo="Usuários">
        {ficha.usuarios.length === 0 ? <p className="text-sm text-tinta-3">Nenhum usuário.</p> : (
          <ul className="text-sm divide-y divide-porcelana">
            {ficha.usuarios.map((u, i) => (
              <li key={i} className="py-2 flex flex-wrap gap-x-3">
                <span className="font-medium text-tinta">{u.nome || '—'}</span>
                <span className="text-tinta-3">{u.email}</span>
                <span className="text-tinta-2">{u.cargo}</span>
                {!u.ativo && <span className="text-gengiva-escuro">Desativado</span>}
              </li>
            ))}
          </ul>
        )}
      </Bloco>

      <Bloco titulo="Auditoria">
        {ficha.eventos.length === 0 ? <p className="text-sm text-tinta-3">Nenhum evento.</p> : (
          <ul className="text-sm divide-y divide-porcelana">
            {ficha.eventos.map((e, i) => (
              <li key={i} className="py-2">
                <span className="text-tinta-3">{new Date(e.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>
                {' · '}<span className="font-medium text-tinta">{e.tipo}</span>
                {e.quemNome && <span className="text-tinta-2"> por {e.quemNome}</span>}
                {e.detalhe != null && <span className="block text-xs text-tinta-3 break-all">{JSON.stringify(e.detalhe)}</span>}
              </li>
            ))}
          </ul>
        )}
      </Bloco>
    </div>
  )
}
