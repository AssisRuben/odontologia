'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { LogoDente } from '@/components/layout/LogoDente'
import { origemDoLink } from '@/lib/auth/origemDoLink'
import { createClient } from '@/lib/supabase/client'

const LINK_EXPIRADO = 'Este link expirou. Peça ao responsável pela clínica para reenviar o convite.'

export default function DefinirSenhaPage() {
  const router = useRouter()
  const [estado, setEstado] = useState<'carregando' | 'pronto' | 'expirado'>('carregando')
  const [senha, setSenha] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelado = false
    async function preparar() {
      const supabase = createClient()
      const ok = (v: boolean) => { if (!cancelado) setEstado(v ? 'pronto' : 'expirado') }
      const origem = origemDoLink(window.location.search, window.location.hash)

      // Sem link válido na URL nunca se usa a sessão que já existia: a senha trocada seria de outra conta.
      if (origem === 'erro' || origem === 'nenhum') return ok(false)

      try {
        const search = new URLSearchParams(window.location.search)
        const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
        // O cliente tenta consumir o link sozinho ao iniciar; espera isso terminar.
        await supabase.auth.getSession()
        const aindaNaUrl = origemDoLink(window.location.search, window.location.hash) === origem
        if (aindaNaUrl) {
          // Link não consumido pelo cliente: processa à mão (falha = link inválido/expirado).
          const { error: err } = origem === 'code'
            ? await supabase.auth.exchangeCodeForSession(search.get('code')!)
            : await supabase.auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! })
          if (err) return ok(false)
          // Os tokens do link não ficam na barra de endereço nem no histórico.
          if (origem !== 'code') window.history.replaceState(null, '', window.location.pathname + window.location.search)
        }
        // Confere no servidor quem é o usuário da sessão resultante.
        const { data, error: errUser } = await supabase.auth.getUser()
        return ok(!errUser && !!data.user)
      } catch {
        return ok(false)
      }
    }
    preparar()
    return () => { cancelado = true }
  }, [])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (senha.length < 6) { setError('A senha deve ter pelo menos 6 caracteres.'); return }
    if (senha !== confirmar) { setError('As senhas não conferem.'); return }
    setError('')
    setSaving(true)
    try {
      const { error: err } = await createClient().auth.updateUser({ password: senha })
      if (err) {
        setError(err.message)
        setSaving(false)
        return
      }
    } catch {
      setError('Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.')
      setSaving(false)
      return
    }
    router.push('/agenda')
    router.refresh()
  }

  const campo = 'w-full h-11 px-3 rounded-lg border border-linha text-sm focus:outline-none focus:ring-2 focus:ring-petroleo'

  return (
    <div className="min-h-screen bg-porcelana flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-8">
          <LogoDente size={42} />
          <span className="font-display text-[28px] font-bold tracking-tight text-tinta">Dental</span>
        </div>
        <div className="bg-white rounded-xl border border-linha p-6">
          <h1 className="text-xl font-semibold text-tinta mb-1">Definir senha</h1>
          {estado === 'carregando' && (
            <div className="flex justify-center py-10">
              <div className="w-7 h-7 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
            </div>
          )}
          {estado === 'expirado' && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{LINK_EXPIRADO}</p>
          )}
          {estado === 'pronto' && (
            <form onSubmit={handleSubmit} className="space-y-4 mt-4">
              <div>
                <label htmlFor="nova-senha" className="block text-sm font-medium text-tinta mb-1">Nova senha</label>
                <div className="relative">
                  <input id="nova-senha" type={mostrar ? 'text' : 'password'} value={senha} autoComplete="new-password"
                    onChange={(e) => setSenha(e.target.value)} className={`${campo} pr-10`} />
                  <button type="button" onClick={() => setMostrar((v) => !v)} aria-label={mostrar ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-tinta-4 hover:text-tinta-2">
                    {mostrar ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="confirmar-senha" className="block text-sm font-medium text-tinta mb-1">Confirmar senha</label>
                <input id="confirmar-senha" type={mostrar ? 'text' : 'password'} value={confirmar} autoComplete="new-password"
                  onChange={(e) => setConfirmar(e.target.value)} className={campo} />
              </div>
              {error && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
              <button type="submit" disabled={saving}
                className="w-full h-11 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro disabled:opacity-50">
                {saving ? 'Salvando...' : 'Definir senha e entrar'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
