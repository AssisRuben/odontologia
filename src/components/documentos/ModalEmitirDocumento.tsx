'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Plus, Printer, RotateCcw, Trash2, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useClinicStore } from '@/store/clinicStore'
import { usePode } from '@/lib/acesso/tela'
import { dentistaTravado, ROTULO_TIPO, TITULO_TIPO, type Cabecalho, type TipoDocumento } from '@/lib/documentos/tipos'
import { cidadeDoEndereco, consultaDoDia, formatarCro, horarioDaConsulta, localEData } from '@/lib/documentos/formatar'
import { MODELOS_RECEITA, type ItemReceita } from '@/lib/documentos/receitas'
import {
  finalidadeTexto, montarTexto, pendenciaFinalidade, rotuloCiente, validarDados, type DadosDocumento, type OpcaoFinalidade,
} from '@/lib/documentos/textos'
import { emitirDocumento, type DocumentoEmitido } from '@/lib/documentos/repo'
import { dentistaInicial, hojeSp, itemVazio, pedeDuasVias } from '@/lib/documentos/emissao'
import JanelaImpressao from './JanelaImpressao'
import { mascaraCpf } from '@/lib/mascaras'

interface Props {
  tipo: TipoDocumento
  paciente: { id: string; name: string; cpf: string | null; nascimento: string | null; sexo: string | null }
  consultas: { id: string; start_time: string; end_time: string; status: string; professional_id: string }[]
  professionals: { id: string; name: string; cro: string | null; user_id?: string | null }[]
  clinicId: string
  onClose: () => void
  onEmitido: (doc: DocumentoEmitido) => void
}

type Clinica = { name: string; address: string | null; phone: string | null }

const input = 'w-full h-10 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo disabled:bg-porcelana disabled:text-tinta-3'
const select = `${input} bg-white`
const label = 'block text-sm font-medium text-tinta mb-1'

const chaveCidade = (clinicId: string) => `documentos:cidade:${clinicId}`

function lerCidadeSalva(clinicId: string): string | null {
  try {
    return localStorage.getItem(chaveCidade(clinicId))
  } catch {
    return null
  }
}

export default function ModalEmitirDocumento({ tipo, paciente, consultas, professionals, clinicId, onClose, onEmitido }: Props) {
  const isOwner = useClinicStore((s) => s.isOwner)
  const professionalId = useClinicStore((s) => s.professionalId)
  const suporte = useClinicStore((s) => s.suporte)
  const userId = useClinicStore((s) => s.userId)
  const podeConfigurar = usePode('configuracoes', 'write')
  const travado = dentistaTravado({ isOwner, professionalId, suporte: suporte !== null })

  const [data, setData] = useState(() => hojeSp())
  const [profId, setProfId] = useState(() => dentistaInicial({ travado, professionals, userId, consultas, data: hojeSp() }))
  const [horas, setHoras] = useState(() => horarioDaConsulta(consultas, hojeSp()) ?? { inicio: '', fim: '' })
  const [horasTocadas, setHorasTocadas] = useState(false)

  // Afastamento
  const [dias, setDias] = useState('')
  const [inicio, setInicio] = useState(() => hojeSp())
  const [inicioTocado, setInicioTocado] = useState(false)
  const [cid, setCid] = useState('')
  const [cidAutorizado, setCidAutorizado] = useState(false)
  // Período
  const [repouso, setRepouso] = useState<'turno' | 'dia'>('turno')
  // Acompanhante
  const [acompNome, setAcompNome] = useState('')
  const [acompCpf, setAcompCpf] = useState('')
  // Receituário
  // Atestados e declarações: finalidade obrigatória (abre sem opção) e linha de Ciente.
  const [opcaoFinalidade, setOpcaoFinalidade] = useState<OpcaoFinalidade | null>(null)
  const [finalidadeOutra, setFinalidadeOutra] = useState('')
  const [incluirCiente, setIncluirCiente] = useState(true)

  const [itens, setItens] = useState<ItemReceita[]>(() => [itemVazio()])
  const [viasManual, setViasManual] = useState<boolean | null>(null)

  const [clinica, setClinica] = useState<Clinica | null>(null)
  const [erroClinica, setErroClinica] = useState('')
  const [cidade, setCidade] = useState('')

  const [textoEditado, setTextoEditado] = useState<string | null>(null)
  const [emitindo, setEmitindo] = useState(false)
  const [erro, setErro] = useState('')
  const [emitido, setEmitido] = useState<DocumentoEmitido | null>(null)

  useEffect(() => {
    let ativo = true
    createClient()
      .from('clinics')
      .select('name, address, phone')
      .eq('id', clinicId)
      .single()
      .then(({ data: c, error }) => {
        if (!ativo) return
        if (error || !c) {
          setErroClinica('Não foi possível carregar os dados da clínica. Feche e tente de novo.')
          return
        }
        setClinica(c as Clinica)
        // Lembrada neste navegador; senão a do endereço da clínica. Não apaga o que já foi digitado.
        setCidade((atual) => atual || (lerCidadeSalva(clinicId) ?? cidadeDoEndereco(c.address) ?? ''))
      })
    return () => { ativo = false }
  }, [clinicId])

  // Depois de emitir, a janela da folha abre e a impressão é disparada.
  useEffect(() => {
    if (emitido) window.print()
  }, [emitido])

  if (emitido) return <JanelaImpressao doc={emitido} onClose={onClose} />

  const prof = professionals.find((p) => p.id === profId) ?? null
  const cro = formatarCro(prof?.cro)
  const pessoa = { nome: paciente.name, cpf: paciente.cpf, nascimento: paciente.nascimento, sexo: paciente.sexo }
  const diasNum = dias.trim() === '' ? NaN : Number(dias)

  const dados: DadosDocumento = (() => {
    const base = { paciente: pessoa, data }
    const finalidade = finalidadeTexto(opcaoFinalidade, finalidadeOutra)
    switch (tipo) {
      case 'atestado_afastamento':
        return { ...base, tipo, finalidade, dias: diasNum, inicio, cid: cid.trim() || null, cidAutorizado }
      case 'atestado_periodo':
        return { ...base, tipo, finalidade, horaInicio: horas.inicio, horaFim: horas.fim, repouso }
      case 'declaracao_comparecimento':
        return { ...base, tipo, finalidade, horaInicio: horas.inicio, horaFim: horas.fim }
      case 'declaracao_acompanhante':
        return { ...base, tipo, finalidade, horaInicio: horas.inicio, horaFim: horas.fim, acompanhante: { nome: acompNome, cpf: acompCpf.trim() || null } }
      case 'receituario':
        return { ...base, tipo, itens }
    }
  })()

  const temFinalidade = tipo !== 'receituario'
  const datasOk = !!data && (tipo !== 'atestado_afastamento' || !!inicio)
  const textoAuto = datasOk ? montarTexto(dados) : ''
  const texto = textoEditado ?? textoAuto
  const duasVias = viasManual ?? pedeDuasVias(itens)

  const faltando =
    (!data && 'Informe a data do documento.') ||
    (tipo === 'atestado_afastamento' && !inicio && 'Informe a data de início do afastamento.') ||
    (temFinalidade && pendenciaFinalidade(opcaoFinalidade, finalidadeOutra, texto)) ||
    validarDados(dados) ||
    (!prof && 'Escolha o dentista.') ||
    (!texto.trim() && 'O texto do documento está vazio.') ||
    null

  function mudarData(v: string) {
    setData(v)
    if (!horasTocadas) setHoras((v && horarioDaConsulta(consultas, v)) || { inicio: '', fim: '' })
    if (!inicioTocado) setInicio(v)
  }

  function mudarHora(campo: 'inicio' | 'fim', v: string) {
    setHorasTocadas(true)
    setHoras((h) => ({ ...h, [campo]: v }))
  }

  function mudarCidade(v: string) {
    setCidade(v)
    try {
      localStorage.setItem(chaveCidade(clinicId), v)
    } catch {
      // localStorage indisponível: a cidade só não fica lembrada.
    }
  }

  function mudarItem(i: number, campo: keyof ItemReceita, v: string) {
    setItens((lista) => lista.map((it, j) => (j === i ? { ...it, [campo]: v } : it)))
  }

  function inserirModelo(id: string) {
    const m = MODELOS_RECEITA.find((x) => x.id === id)
    if (!m) return
    setItens((lista) => {
      const preenchidos = lista.filter((it) => it.medicamento.trim() || it.quantidade.trim() || it.posologia.trim())
      return [...preenchidos, { ...m.item }]
    })
  }

  async function emitir() {
    if (faltando || !prof || !clinica || emitindo) return
    setEmitindo(true)
    setErro('')
    const header: Cabecalho = {
      clinica: { nome: clinica.name, endereco: clinica.address, telefone: clinica.phone },
      dentista: { nome: prof.name, cro },
      local: localEData(cidade, data),
      ciente: incluirCiente ? rotuloCiente(tipo) : null,
    }
    const r = await emitirDocumento(createClient(), {
      clinicId,
      patientId: paciente.id,
      professionalId: prof.id,
      appointmentId: consultaDoDia(consultas, data)?.id ?? null,
      kind: tipo,
      title: TITULO_TIPO[tipo],
      body: texto,
      header,
      copies: tipo === 'receituario' && duasVias ? 2 : 1,
    })
    setEmitindo(false)
    if (!r.ok) {
      setErro(r.erro)
      return
    }
    onEmitido(r.doc)
    setEmitido(r.doc)
  }

  const temHorario = tipo === 'atestado_periodo' || tipo === 'declaracao_comparecimento' || tipo === 'declaracao_acompanhante'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-2xl mx-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-linha">
          <div>
            <h2 className="text-base font-semibold text-tinta">{ROTULO_TIPO[tipo]}</h2>
            <p className="text-xs text-tinta-3">{paciente.name}</p>
          </div>
          <button onClick={onClose} className="p-1 rounded text-tinta-4 hover:text-tinta-2" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {erroClinica && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erroClinica}</p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="doc-dentista">Dentista</label>
              <select id="doc-dentista" value={profId} onChange={(e) => setProfId(e.target.value)} disabled={travado !== null} className={select}>
                {!prof && <option value="">Escolha o dentista</option>}
                {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="doc-data">Data do documento</label>
              <input id="doc-data" type="date" value={data} onChange={(e) => mudarData(e.target.value)} className={input} />
            </div>
          </div>

          {prof && !cro && (
            <div className="flex items-start gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <p>
                Sem CRO: o documento sai só com o nome.
                {podeConfigurar && (
                  <>
                    {' '}
                    <Link href="/configuracoes/profissionais" target="_blank" rel="noopener" className="font-medium underline">Cadastrar o CRO</Link>
                  </>
                )}
              </p>
            </div>
          )}

          {tipo === 'atestado_afastamento' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={label} htmlFor="doc-dias">Dias de afastamento</label>
                  <input id="doc-dias" type="number" min={1} step={1} inputMode="numeric" value={dias}
                    onChange={(e) => setDias(e.target.value)} className={input} />
                </div>
                <div>
                  <label className={label} htmlFor="doc-inicio">A partir de</label>
                  <input id="doc-inicio" type="date" value={inicio}
                    onChange={(e) => { setInicioTocado(true); setInicio(e.target.value) }} className={input} />
                </div>
                <div>
                  <label className={label} htmlFor="doc-cid">CID (opcional)</label>
                  <input id="doc-cid" value={cid} onChange={(e) => setCid(e.target.value)} className={input} />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-sm text-tinta">
                <input type="checkbox" checked={cidAutorizado} onChange={(e) => setCidAutorizado(e.target.checked)}
                  className="w-4 h-4 rounded border-linha-forte" />
                Paciente autorizou incluir o CID
              </label>
            </div>
          )}

          {tipo === 'declaracao_acompanhante' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className={label} htmlFor="doc-acomp">Nome do acompanhante</label>
                <input id="doc-acomp" value={acompNome} onChange={(e) => setAcompNome(e.target.value)} className={input} />
              </div>
              <div>
                <label className={label} htmlFor="doc-acomp-cpf">CPF (opcional)</label>
                <input id="doc-acomp-cpf" inputMode="numeric" placeholder="000.000.000-00" value={acompCpf} onChange={(e) => setAcompCpf(mascaraCpf(e.target.value))} className={input} />
              </div>
            </div>
          )}

          {temHorario && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={label} htmlFor="doc-hora-inicio">Chegada</label>
                <input id="doc-hora-inicio" type="time" value={horas.inicio} onChange={(e) => mudarHora('inicio', e.target.value)} className={input} />
              </div>
              <div>
                <label className={label} htmlFor="doc-hora-fim">Saída</label>
                <input id="doc-hora-fim" type="time" value={horas.fim} onChange={(e) => mudarHora('fim', e.target.value)} className={input} />
              </div>
              {tipo === 'atestado_periodo' && (
                <div>
                  <label className={label} htmlFor="doc-repouso">Repouso</label>
                  <select id="doc-repouso" value={repouso} onChange={(e) => setRepouso(e.target.value as 'turno' | 'dia')} className={select}>
                    <option value="turno">Restante do turno</option>
                    <option value="dia">Restante do dia</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {temFinalidade && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={label} htmlFor="doc-finalidade">Finalidade</label>
                  <select id="doc-finalidade" value={opcaoFinalidade ?? ''}
                    onChange={(e) => setOpcaoFinalidade((e.target.value || null) as OpcaoFinalidade | null)} className={select}>
                    <option value="">Escolha…</option>
                    <option value="trabalhistas">Trabalhistas</option>
                    <option value="escolares">Escolares</option>
                    <option value="outra">Outra</option>
                  </select>
                </div>
                {opcaoFinalidade === 'outra' && (
                  <div className="col-span-2">
                    <label className={label} htmlFor="doc-finalidade-outra">Complete a frase</label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-tinta-2">para</span>
                      <input id="doc-finalidade-outra" value={finalidadeOutra} placeholder="fins de concurso público"
                        onChange={(e) => setFinalidadeOutra(e.target.value)} className={input} />
                    </div>
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-sm text-tinta">
                <input type="checkbox" checked={incluirCiente} onChange={(e) => setIncluirCiente(e.target.checked)}
                  className="w-4 h-4 rounded border-linha-forte" />
                Incluir linha de Ciente ({rotuloCiente(tipo)?.toLowerCase()} assina)
              </label>
            </div>
          )}

          {tipo === 'receituario' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-tinta-3 uppercase tracking-wide">Medicamentos</p>
                {MODELOS_RECEITA.length > 0 && (
                  <select value="" onChange={(e) => inserirModelo(e.target.value)} aria-label="Inserir modelo"
                    className="h-9 px-2 rounded-lg border border-linha text-sm bg-white focus:outline-none focus:ring-2 focus:ring-petroleo">
                    <option value="">Inserir modelo…</option>
                    {MODELOS_RECEITA.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}
                  </select>
                )}
              </div>
              {itens.map((it, i) => (
                <div key={i} className="rounded-lg border border-linha p-3 space-y-2">
                  <div className="grid grid-cols-[8rem_1fr_9rem_auto] gap-2 items-center">
                    <select value={it.uso} onChange={(e) => mudarItem(i, 'uso', e.target.value)} aria-label="Uso" className={select}>
                      <option value="interno">Uso interno</option>
                      <option value="externo">Uso externo</option>
                    </select>
                    <input value={it.medicamento} onChange={(e) => mudarItem(i, 'medicamento', e.target.value)}
                      placeholder="Medicamento" aria-label="Medicamento" className={input} />
                    <input value={it.quantidade} onChange={(e) => mudarItem(i, 'quantidade', e.target.value)}
                      placeholder="Quantidade" aria-label="Quantidade" className={input} />
                    <button type="button" onClick={() => setItens((lista) => lista.filter((_, j) => j !== i))}
                      disabled={itens.length === 1} aria-label="Remover medicamento"
                      className="p-2 rounded text-tinta-4 hover:text-red-600 disabled:opacity-30 disabled:hover:text-tinta-4">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <input value={it.posologia} onChange={(e) => mudarItem(i, 'posologia', e.target.value)}
                    placeholder="Posologia (como tomar)" aria-label="Posologia" className={input} />
                </div>
              ))}
              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={() => setItens((lista) => [...lista, itemVazio()])}
                  className="flex items-center gap-1.5 text-sm font-medium text-petroleo hover:underline">
                  <Plus className="w-4 h-4" /> Adicionar medicamento
                </button>
                <label className="flex items-center gap-2 cursor-pointer text-sm text-tinta">
                  <input type="checkbox" checked={duasVias} onChange={(e) => setViasManual(e.target.checked)}
                    className="w-4 h-4 rounded border-linha-forte" />
                  Imprimir em 2 vias
                </label>
              </div>
            </div>
          )}

          <div>
            <label className={label} htmlFor="doc-cidade">Cidade</label>
            <input id="doc-cidade" value={cidade} onChange={(e) => mudarCidade(e.target.value)}
              placeholder="Cidade que aparece antes da data" className={input} />
            <p className="text-xs text-tinta-3 mt-1">{localEData(cidade, data || hojeSp())}</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium text-tinta" htmlFor="doc-texto">Texto do documento</label>
              {textoEditado !== null && (
                <button type="button" onClick={() => setTextoEditado(null)}
                  className="flex items-center gap-1 text-xs font-medium text-petroleo hover:underline">
                  <RotateCcw className="w-3.5 h-3.5" /> Refazer a partir do modelo
                </button>
              )}
            </div>
            <textarea id="doc-texto" value={texto} onChange={(e) => setTextoEditado(e.target.value)} rows={8}
              className="w-full px-3 py-2 rounded-lg border border-linha text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-petroleo" />
          </div>

          {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}

          <div className="flex items-center justify-end gap-3">
            <button type="button" onClick={onClose}
              className="h-10 px-4 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana">
              Cancelar
            </button>
            <button type="button" onClick={emitir} disabled={!!faltando || !clinica || emitindo}
              className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
              <Printer className="w-4 h-4" /> {emitindo ? 'Emitindo…' : 'Emitir e imprimir'}
            </button>
          </div>
          {faltando && <p className="text-right text-sm text-tinta-3">{faltando}</p>}
        </div>
      </div>
    </div>
  )
}
