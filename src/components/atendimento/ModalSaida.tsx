'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { usePode } from '@/lib/acesso/tela'
import { formatCurrency } from '@/lib/utils'
import { todayYmd } from '@/lib/messaging/time'
import { patchDaAcao } from '@/lib/agenda/fluxo'
import { carregarSaida, type DadosSaida } from '@/lib/atendimento/saida'
import {
  procedimentosParaCobrar, tratamentosConvenio, totalJaCobradoCents, dadosFaltando,
} from '@/lib/atendimento/saidaRegras'
import { seloDoTratamento, SELO_COLORS } from '@/lib/convenios/selo'
import { fromCents } from '@/lib/payments/money'
import ListaPagamentos from '@/components/pagamentos/ListaPagamentos'
import { ModalNovaCobranca } from '@/components/pagamentos/ModalNovaCobranca'
import type { Appointment, FiscalInvoice } from '@/types'

interface Props {
  appointment: Appointment
  clinicId: string
  retornoSugerido?: { data: string; motivo: string; professionalId: string } | null
  /** Fuso da clínica (padrão do app: America/Sao_Paulo). */
  fuso?: string
  onClose(): void
  onConcluida(): void
  onAgendarRetorno(o: { patientId: string; professionalId: string; date?: Date; notes?: string }): void
}

function Bloco({ titulo, resolvido, children }: { titulo: string; resolvido: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-linha p-4">
      <div className="flex items-center gap-2 mb-2">
        <span
          aria-label={resolvido ? 'Resolvido' : 'Pendente'}
          className={`w-5 h-5 rounded-full flex items-center justify-center border ${resolvido ? 'bg-petroleo border-petroleo text-white' : 'border-linha text-transparent'}`}
        >
          <Check size={12} />
        </span>
        <h3 className="text-sm font-semibold text-tinta">{titulo}</h3>
      </div>
      {children}
    </section>
  )
}

const linkCls = 'text-sm font-medium text-petroleo hover:underline'
const btnCls = 'h-9 px-3 rounded-lg border border-linha text-sm font-medium text-tinta hover:bg-porcelana'

export function ModalSaida({
  appointment, retornoSugerido, fuso = 'America/Sao_Paulo', onClose, onConcluida, onAgendarRetorno,
}: Props) {
  const verFinanceiro = usePode('financeiro', 'read')
  const agirFinanceiro = usePode('financeiro', 'write')
  const hojeYmd = useMemo(() => todayYmd(new Date(), fuso), [fuso])
  const [dados, setDados] = useState<DadosSaida | null>(null)
  const [invoices, setInvoices] = useState<FiscalInvoice[]>([])
  const [erroCarga, setErroCarga] = useState('')
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [cobranca, setCobranca] = useState<{ cents?: number; descricao?: string } | null>(null)
  const [cobrouAgora, setCobrouAgora] = useState(false)
  const [semRetorno, setSemRetorno] = useState(false)
  const [retornoAgendado, setRetornoAgendado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  const carregar = useCallback(async () => {
    const supabase = createClient()
    try {
      const d = await carregarSaida(supabase, appointment, hojeYmd, { financeiro: verFinanceiro })
      setDados(d)
      setErroCarga('')
      const ids = [...d.parcelas, ...d.ligados].map(p => p.id)
      if (ids.length > 0) {
        const { data } = await supabase.from('fiscal_invoices').select('*').in('payment_id', ids)
        setInvoices((data as FiscalInvoice[]) || [])
      } else {
        setInvoices([])
      }
      return d
    } catch (e) {
      setErroCarga(e instanceof Error ? e.message : 'Não foi possível carregar a saída.')
      return null
    }
  }, [appointment, hojeYmd, verFinanceiro])

  // Carga inicial: marca os procedimentos a cobrar conforme o orçamento e o que já foi cobrado.
  useEffect(() => {
    let vivo = true
    ;(async () => {
      const d = await carregar()
      if (!vivo || !d) return
      const jaCobrado = totalJaCobradoCents(d.ligados) > 0
      setMarcados(new Set(
        procedimentosParaCobrar(d.tratamentosHoje, d.temOrcamentoAprovado, jaCobrado)
          .filter(p => p.marcado).map(p => p.id),
      ))
    })()
    return () => { vivo = false }
  }, [carregar])

  async function concluir() {
    setSalvando(true)
    setErro('')
    const { error } = await createClient()
      .from('appointments').update(patchDaAcao('saida', new Date())).eq('id', appointment.id)
    setSalvando(false)
    if (error) { setErro('Não foi possível concluir a saída. Tente de novo.'); return }
    onConcluida()
  }

  const jaCobradoCents = dados ? totalJaCobradoCents(dados.ligados) : 0
  const paraCobrar = dados
    ? procedimentosParaCobrar(dados.tratamentosHoje, dados.temOrcamentoAprovado, jaCobradoCents > 0)
    : []
  const convenio = dados ? tratamentosConvenio(dados.tratamentosHoje) : []
  const faltando = dados ? dadosFaltando(dados.paciente) : []
  const patientId = appointment.patient_id
  const nome = dados?.paciente?.name ?? appointment.patient?.name ?? 'Paciente'

  function cobrarMarcados() {
    const sel = paraCobrar.filter(p => marcados.has(p.id))
    const dd = `${hojeYmd.slice(8, 10)}/${hojeYmd.slice(5, 7)}`
    setCobranca({
      cents: sel.reduce((s, p) => s + p.valueCents, 0),
      descricao: `Procedimentos de ${dd}: ${sel.map(p => p.procedure).join(', ')}`,
    })
  }

  const pagamentoResolvido = !!dados && (
    cobrouAgora || jaCobradoCents > 0 ||
    (dados.parcelas.length === 0 && !paraCobrar.some(p => p.marcado))
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white shadow-xl w-full h-full sm:h-auto sm:max-h-[90vh] sm:max-w-xl sm:rounded-xl sm:mx-4 overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-linha">
          <div>
            <h2 className="text-base font-semibold text-tinta">Saída do paciente</h2>
            <p className="text-xs text-tinta-3 mt-0.5">{nome}</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="text-tinta-3 hover:text-tinta"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          {erroCarga && <p className="text-sm text-red-600">{erroCarga}</p>}
          {!dados && !erroCarga && <p className="text-sm text-tinta-3">Carregando…</p>}
          {dados && (
            <>
              <Bloco titulo="Feito hoje" resolvido>
                {dados.tratamentosHoje.length === 0
                  ? <p className="text-sm text-tinta-3">Nenhum procedimento marcado como feito hoje.</p>
                  : <ul className="text-sm text-tinta list-disc pl-5">
                      {dados.tratamentosHoje.map(t => <li key={t.id}>{t.procedure}</li>)}
                    </ul>}
                {dados.evolucao && <p className="text-xs text-tinta-3 mt-2 line-clamp-3">Evolução: {dados.evolucao}</p>}
                <Link href={`/pacientes/${patientId}?aba=tratamentos`} className={`${linkCls} inline-block mt-2`}>
                  Marcar procedimento como feito
                </Link>
              </Bloco>

              {verFinanceiro && (
                <Bloco titulo="Pagamento" resolvido={pagamentoResolvido}>
                  {dados.parcelas.length > 0 && (
                    <div className="mb-3">
                      <p className="text-xs text-tinta-3 mb-1">Parcelas em aberto</p>
                      <ListaPagamentos
                        payments={dados.parcelas}
                        invoices={invoices}
                        appointmentId={appointment.id}
                        onChanged={async () => { await carregar(); setCobrouAgora(true) }}
                      />
                    </div>
                  )}
                  {jaCobradoCents > 0 && (
                    <p className="text-sm text-tinta mb-2">Já cobrado nesta consulta: {formatCurrency(fromCents(jaCobradoCents))}</p>
                  )}
                  {paraCobrar.length > 0 && (
                    <ul className="space-y-1 mb-2">
                      {paraCobrar.map(p => (
                        <li key={p.id}>
                          <label className="flex items-center gap-2 text-sm text-tinta">
                            <input
                              type="checkbox"
                              checked={marcados.has(p.id)}
                              disabled={!agirFinanceiro}
                              onChange={e => setMarcados(prev => {
                                const n = new Set(prev)
                                if (e.target.checked) n.add(p.id); else n.delete(p.id)
                                return n
                              })}
                            />
                            <span className="flex-1">{p.procedure}</span>
                            <span>{formatCurrency(fromCents(p.valueCents))}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                  {agirFinanceiro && (
                    <div className="flex flex-wrap gap-2">
                      {paraCobrar.length > 0 && (
                        <button className={btnCls} disabled={marcados.size === 0} onClick={cobrarMarcados}>Cobrar</button>
                      )}
                      <button className={btnCls} onClick={() => setCobranca({})}>Cobrar outro valor</button>
                    </div>
                  )}
                  {convenio.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-linha">
                      <p className="text-xs text-tinta-3 mb-1">Convênio (não gera cobrança)</p>
                      <ul className="space-y-1">
                        {convenio.map(t => {
                          const selo = seloDoTratamento(t, dados.itensGuia, dados.procById)
                          return (
                            <li key={t.id} className="flex items-center gap-2 text-sm text-tinta">
                              <span className="flex-1">{t.procedure}</span>
                              <span className="text-xs font-medium px-2 py-0.5 rounded-full"
                                style={{ backgroundColor: SELO_COLORS[selo].bg, color: SELO_COLORS[selo].color }}>
                                {selo}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                      <Link href={`/pacientes/${patientId}?aba=tratamentos`} className={`${linkCls} inline-block mt-1`}>
                        Ver guias
                      </Link>
                    </div>
                  )}
                </Bloco>
              )}

              <Bloco titulo="Retorno" resolvido={!!dados.proxima || retornoAgendado || semRetorno}>
                {dados.proxima ? (
                  <p className="text-sm text-tinta">
                    Próxima consulta: {new Date(dados.proxima.start_time).toLocaleString('pt-BR', {
                      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: fuso,
                    })}
                  </p>
                ) : semRetorno ? (
                  <p className="text-sm text-tinta-3">Sem retorno.</p>
                ) : (
                  <>
                    {retornoSugerido && (
                      <p className="text-xs text-tinta-3 mb-2">Sugestão: {retornoSugerido.data} — {retornoSugerido.motivo}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={btnCls}
                        onClick={() => {
                          setRetornoAgendado(true)
                          onAgendarRetorno({
                            patientId,
                            professionalId: retornoSugerido?.professionalId ?? appointment.professional_id,
                            date: retornoSugerido ? new Date(`${retornoSugerido.data}T09:00:00`) : undefined,
                            notes: retornoSugerido?.motivo,
                          })
                        }}
                      >
                        Agendar retorno
                      </button>
                      <button className={btnCls} onClick={() => setSemRetorno(true)}>Sem retorno</button>
                    </div>
                  </>
                )}
              </Bloco>

              <Bloco titulo="Dados do paciente" resolvido={faltando.length === 0}>
                {faltando.length === 0
                  ? <p className="text-sm text-tinta-3">Telefone e CPF preenchidos.</p>
                  : <>
                      <p className="text-sm text-tinta">
                        Falta: {faltando.map(f => (f === 'telefone' ? 'telefone/WhatsApp' : 'CPF')).join(' e ')}
                        {faltando.includes('cpf') && ' (o CPF é exigido pela cobrança e pela nota)'}.
                      </p>
                      <Link href={`/pacientes/${patientId}`} className={`${linkCls} inline-block mt-1`}>Editar paciente</Link>
                    </>}
              </Bloco>
            </>
          )}
        </div>

        <div className="p-5 border-t border-linha">
          {erro && <p className="text-sm text-red-600 mb-2">{erro}</p>}
          <button
            onClick={concluir}
            disabled={salvando}
            className="w-full h-11 rounded-lg bg-petroleo text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60"
          >
            {salvando ? 'Concluindo…' : 'Concluir saída'}
          </button>
        </div>
      </div>

      {cobranca && dados && (
        <ModalNovaCobranca
          patient={{
            id: patientId,
            name: nome,
            cpf: dados.paciente.cpf,
            whatsapp_opt_out: dados.paciente.whatsapp_opt_out,
          }}
          appointmentId={appointment.id}
          initialAmountCents={cobranca.cents}
          initialDescription={cobranca.descricao}
          onClose={() => setCobranca(null)}
          onCreated={async () => { setCobranca(null); setCobrouAgora(true); setMarcados(new Set()); await carregar() }}
        />
      )}
    </div>
  )
}

