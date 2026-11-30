'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, EyeOff } from 'lucide-react'
import { LogoDente } from '@/components/layout/LogoDente'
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
      const url = new URL(window.location.href)
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const ok = (v: boolean) => { if (!cancelado) setEstado(v ? 'pronto' : 'expirado') }

      if (hash.get('error') || url.searchParams.get('error')) return ok(false)

      // getSession espera o cliente terminar de ler o link (code ou #access_token) por conta própria.
      try {
        if ((await supabase.auth.getSession()).data.session) return ok(true)

        const code = url.searchParams.get('code')
        if (code) {
          const { error: err } = await supabase.auth.exchangeCodeForSession(code)
          return ok(!err)
        }
        const access = hash.get('access_token')
        const refresh = hash.get('refresh_token')
        if (access && refresh) {
          const { error: err } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh })
          return ok(!err)
        }
      } catch {
        // cai no "link expirado"
      }
      ok(false)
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
