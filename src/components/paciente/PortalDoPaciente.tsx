'use client'

import { useCallback, useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'

type Estado = {
  portalLigado: boolean
  temDataNascimento: boolean
  link: string | null
  travado: boolean
  ultimoAcesso: string | null
}

const BTN =
  'inline-flex items-center px-3 py-1.5 rounded-lg border border-linha text-xs font-medium text-tinta-2 hover:bg-porcelana transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

export function PortalDoPaciente({ patientId, podeEscrever }: { patientId: string; podeEscrever: boolean }) {
  const [estado, setEstado] = useState<Estado | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null)

  const carregar = useCallback(async () => {
    try {
      const res = await fetch(`/api/portal/pacientes/${patientId}`)
      if (res.ok) setEstado((await res.json()) as Estado)
    } catch {
      // sem estado, o bloco não aparece
    }
  }, [patientId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar()
  }, [carregar])

  async function agir(acao: 'enviar' | 'copiar' | 'novo' | 'destravar') {
    setOcupado(true)
    setAviso(null)
    try {
      const res = await fetch(`/api/portal/pacientes/${patientId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao }),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string; url?: string }
      if (!res.ok) {
        setAviso({ texto: json.error ?? 'Não foi possível concluir.', erro: true })
        return
      }
      if (acao === 'copiar' && json.url) {
        await navigator.clipboard.writeText(json.url)
        setAviso({ texto: 'Link copiado.', erro: false })
      } else if (acao === 'enviar') {
        setAviso({ texto: 'Link enviado pelo WhatsApp.', erro: false })
      } else if (acao === 'novo') {
        setAviso({ texto: 'Novo link gerado.', erro: false })
      } else {
        setAviso({ texto: 'Acesso destravado.', erro: false })
      }
      await carregar()
    } catch {
      setAviso({ texto: 'Não foi possível concluir.', erro: true })
    } finally {
      setOcupado(false)
    }
  }

  if (!estado || !estado.portalLigado) return null

  return (
    <div className="mt-3 text-xs text-tinta-3">
      <p>
        Último acesso ao portal:{' '}
        {estado.ultimoAcesso ? format(parseISO(estado.ultimoAcesso), 'dd/MM/yyyy HH:mm') : 'Ainda não acessou'}
      </p>
      {podeEscrever && (
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <button
            type="button"
            className={BTN}
            disabled={ocupado || !estado.temDataNascimento}
            title={estado.temDataNascimento ? undefined : 'Cadastre a data de nascimento do paciente para enviar o link.'}
            onClick={() => agir('enviar')}
          >
            Enviar link do portal
          </button>
          <button type="button" className={BTN} disabled={ocupado} onClick={() => agir('copiar')}>
            Copiar link
          </button>
          {estado.travado && (
            <button type="button" className={BTN} disabled={ocupado} onClick={() => agir('destravar')}>
              Destravar acesso
            </button>
          )}
          <button
            type="button"
            className={BTN}
            disabled={ocupado}
            onClick={() => {
              if (window.confirm('O link antigo para de funcionar. Continuar?')) void agir('novo')
            }}
          >
            Gerar novo link
          </button>
        </div>
      )}
      {aviso && (
        <p className={`mt-1 ${aviso.erro ? 'text-red-700' : 'text-tinta-2'}`} role="status">
          {aviso.texto}
        </p>
      )}
    </div>
  )
}
