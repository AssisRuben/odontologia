'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { LogoDente } from '@/components/layout/LogoDente'
import { Campo } from '@/components/cadastro/Campo'
import { PassoPlano, type PlanoPublico } from '@/components/cadastro/PassoPlano'
import { passoValido, type DadosCadastro, type Passo } from '@/lib/assinatura/camposCadastro'
import { FORMAS, ROTULO_FORMA, type FormaPagamento } from '@/lib/assinatura/regras'
import { mascaraCpfCnpj, mascaraTelefone } from '@/lib/mascaras'

const PASSOS = ['1. Plano', '2. Clínica', '3. Você', '4. Pagamento'] as const

const TEXTO_FORMA: Record<FormaPagamento, string> = {
  cartao:
    'Cartão de crédito — você paga a 1ª mensalidade pelo link da fatura até o fim do teste, e as seguintes são cobradas sozinhas no mesmo cartão. Nós nunca vemos o número do cartão.',
  pix_boleto: 'Pix ou boleto — a fatura chega por e-mail antes do fim do teste e também aparece no sistema.',
}

const MSG_ERRO_REDE = 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.'

export default function CadastroPage({ searchParams }: { searchParams: Promise<{ plano?: string | string[] }> }) {
  const { plano: planoParam } = use(searchParams)
  const planoDaUrl = Array.isArray(planoParam) ? planoParam[0] : planoParam

  const [planos, setPlanos] = useState<PlanoPublico[] | null>(null)
  const [passo, setPasso] = useState<Passo>(1)
  const [dados, setDados] = useState<DadosCadastro>({
    planoId: '',
    clinica: { nome: '', documento: '', telefone: '', endereco: '' },
    voce: { nome: '', email: '', senha: '' },
    forma: '',
  })
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [emailEnviado, setEmailEnviado] = useState('')

  useEffect(() => {
    let cancelado = false
    fetch('/api/public/planos')
      .then((r) => (r.ok ? r.json() : { planos: [] }))
      .then((j: { planos?: PlanoPublico[] }) => {
        if (cancelado) return
        const lista = j.planos ?? []
        setPlanos(lista)
        const inicial = lista.find((p) => p.id === planoDaUrl) ?? (lista.length === 1 ? lista[0] : undefined)
        if (inicial) setDados((d) => ({ ...d, planoId: inicial.id }))
      })
      .catch(() => { if (!cancelado) setPlanos([]) })
    return () => { cancelado = true }
  }, [planoDaUrl])

  const clinica = (campo: keyof DadosCadastro['clinica'], mascara: (v: string) => string = (v) => v) => ({
    value: dados.clinica[campo],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setDados({ ...dados, clinica: { ...dados.clinica, [campo]: mascara(e.target.value) } }),
  })
  const voce = (campo: keyof DadosCadastro['voce']) => ({
    value: dados.voce[campo],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setDados({ ...dados, voce: { ...dados.voce, [campo]: e.target.value } }),
  })

  async function enviar() {
    setEnviando(true)
    try {
      const r = await fetch('/api/public/cadastro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planoId: dados.planoId, clinica: dados.clinica, voce: dados.voce, forma: dados.forma }),
      })
      if (r.ok) {
        setEmailEnviado(dados.voce.email.trim().toLowerCase())
        return
      }
      const j = (await r.json().catch(() => ({}))) as { error?: string }
      setError(j.error ?? 'Erro interno. Tente novamente.')
    } catch {
      setError(MSG_ERRO_REDE)
    } finally {
      setEnviando(false)
    }
  }

  function avancar(e: React.FormEvent) {
    e.preventDefault()
    const msg = passoValido(passo, dados)
    if (msg) return setError(msg)
    setError('')
    if (passo < 4) setPasso((passo + 1) as Passo)
    else void enviar()
  }

  function voltar() {
    setError('')
    setPasso((passo - 1) as Passo)
  }

  return (
    <div className="min-h-screen bg-porcelana flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-center gap-3 mb-8">
          <LogoDente size={42} />
          <span className="font-display text-[28px] font-bold tracking-tight text-tinta">Dental</span>
        </div>

        <div className="bg-white rounded-2xl ring-1 ring-linha shadow-[0_24px_48px_-28px_rgba(23,59,71,0.35)] p-8">
          {emailEnviado ? (
            <>
              <h1 className="text-2xl font-semibold text-tinta mb-3">Quase lá!</h1>
              <p className="text-sm text-tinta-3">
                Enviamos um link de confirmação para {emailEnviado}. Abra o e-mail para entrar no sistema.
              </p>
            </>
          ) : planos === null ? (
            <p className="text-sm text-tinta-3">Carregando...</p>
          ) : planos.length === 0 ? (
            <p className="text-sm text-tinta-3">Cadastro indisponível no momento.</p>
          ) : (
            <>
              <h1 className="text-2xl font-semibold text-tinta mb-4">Criar sua conta</h1>
              <ol className="flex gap-2 mb-6 text-xs">
                {PASSOS.map((nome, i) => (
                  <li
                    key={nome}
                    className={`flex-1 rounded-full px-2 py-1 text-center ${i + 1 === passo ? 'bg-petroleo text-white font-medium' : 'bg-porcelana text-tinta-3'}`}
                  >
                    {nome}
                  </li>
                ))}
              </ol>

              <form onSubmit={avancar} className="space-y-4" noValidate>
                {passo === 1 && (
                  <PassoPlano planos={planos} escolhido={dados.planoId} onEscolher={(id) => setDados({ ...dados, planoId: id })} />
                )}
                {passo === 2 && (
                  <>
                    <Campo rotulo="Nome da clínica" type="text" autoComplete="organization" {...clinica('nome')} />
                    <Campo rotulo="CPF ou CNPJ" type="text" inputMode="numeric" {...clinica('documento', mascaraCpfCnpj)} />
                    <Campo rotulo="Telefone com DDD" type="tel" autoComplete="tel" {...clinica('telefone', mascaraTelefone)} />
                    <Campo rotulo="Endereço" type="text" autoComplete="street-address" {...clinica('endereco')} />
                  </>
                )}
                {passo === 3 && (
                  <>
                    <Campo rotulo="Seu nome" type="text" autoComplete="name" {...voce('nome')} />
                    <Campo rotulo="E-mail" type="email" autoComplete="email" {...voce('email')} />
                    <Campo rotulo="Senha (8 a 72 caracteres)" type="password" autoComplete="new-password" {...voce('senha')} />
                  </>
                )}
                {passo === 4 && (
                  <div className="space-y-3">
                    {FORMAS.map((f) => (
                      <label
                        key={f}
                        className={`block cursor-pointer rounded-xl p-4 ring-1 text-sm text-tinta-3 ${dados.forma === f ? 'ring-2 ring-petroleo bg-porcelana' : 'ring-linha hover:bg-porcelana'}`}
                      >
                        <input
                          type="radio"
                          name="forma"
                          className="sr-only"
                          checked={dados.forma === f}
                          onChange={() => setDados({ ...dados, forma: f })}
                        />
                        <span className="block font-semibold text-tinta mb-1">{ROTULO_FORMA[f]}</span>
                        {TEXTO_FORMA[f]}
                      </label>
                    ))}
                  </div>
                )}

                {error && <div className="p-3 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>}

                <div className="flex gap-3">
                  {passo > 1 && (
                    <button
                      type="button"
                      onClick={voltar}
                      disabled={enviando}
                      className="h-10 px-4 rounded-lg border border-linha text-sm text-tinta hover:bg-porcelana disabled:opacity-50"
                    >
                      Voltar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={enviando}
                    className="flex-1 h-10 bg-petroleo text-white rounded-lg text-sm font-medium hover:bg-petroleo-escuro transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {passo < 4 ? 'Continuar' : enviando ? 'Criando conta...' : 'Criar conta'}
                  </button>
                </div>
              </form>
            </>
          )}

          <p className="text-center text-sm text-tinta-3 mt-6">
            Já tem uma conta?{' '}
            <Link href="/login" className="text-petroleo font-medium hover:underline">
              Entrar
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
