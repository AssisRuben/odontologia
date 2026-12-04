'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, FilePlus2, Printer } from 'lucide-react'
import { format } from 'date-fns'
import { TZDate } from '@date-fns/tz'
import { createClient } from '@/lib/supabase/client'
import { useClinicStore } from '@/store/clinicStore'
import { ROTULO_TIPO, tiposPermitidos, type TipoDocumento } from '@/lib/documentos/tipos'
import { listarEmitidos, type DocumentoEmitido } from '@/lib/documentos/repo'
import ModalEmitirDocumento from '@/components/documentos/ModalEmitirDocumento'
import JanelaImpressao from '@/components/documentos/JanelaImpressao'

interface Props {
  paciente: { id: string; name: string; cpf: string | null; nascimento: string | null; sexo: string | null }
  clinicId: string
  consultas: { id: string; start_time: string; end_time: string; status: string; professional_id: string }[]
  professionals: { id: string; name: string; cro?: string | null; user_id?: string | null }[]
}

function dataSp(iso: string): string {
  return format(new TZDate(new Date(iso).getTime(), 'America/Sao_Paulo'), 'dd/MM/yyyy HH:mm')
}

export function SecaoDocumentosEmitidos({ paciente, clinicId, consultas, professionals }: Props) {
  const permissoes = useClinicStore((s) => s.permissoes)
  const tiposLer = useMemo(() => (permissoes ? tiposPermitidos(permissoes, 'read') : []), [permissoes])
  const tiposEmitir = useMemo(() => (permissoes ? tiposPermitidos(permissoes, 'write') : []), [permissoes])
  const podeLer = tiposLer.length > 0

  const [docs, setDocs] = useState<DocumentoEmitido[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState(false)
  const [menuAberto, setMenuAberto] = useState(false)
  const [tipoAberto, setTipoAberto] = useState<TipoDocumento | null>(null)
  const [reimprimindo, setReimprimindo] = useState<DocumentoEmitido | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const profissionais = useMemo(
    () => professionals.map((p) => ({ id: p.id, name: p.name, cro: p.cro ?? null, user_id: p.user_id ?? null })),
    [professionals],
  )

  useEffect(() => {
    if (!podeLer) return
    let cancelado = false
    listarEmitidos(createClient(), paciente.id)
      .then((lista) => { if (!cancelado) setDocs(lista) })
      .catch(() => { if (!cancelado) setErro(true) })
      .finally(() => { if (!cancelado) setCarregando(false) })
    return () => { cancelado = true }
  }, [paciente.id, podeLer])

  useEffect(() => {
    if (!menuAberto) return
    function fora(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuAberto(false)
    }
    function esc(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuAberto(false)
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [menuAberto])

  if (!podeLer) return null

  const nomeDentista = (d: DocumentoEmitido) =>
    d.header?.dentista?.nome || professionals.find((p) => p.id === d.professional_id)?.name || '—'

  return (
    <section className="mb-8">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-tinta">Documentos emitidos</h2>
        {tiposEmitir.length > 0 && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuAberto((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuAberto}
              className="flex items-center gap-1.5 px-3 h-9 bg-petroleo text-white text-xs font-medium rounded-lg hover:bg-petroleo-escuro transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" /> Emitir documento <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {menuAberto && (
              <div role="menu" className="absolute right-0 mt-1 w-64 bg-white border border-linha rounded-lg shadow-lg py-1 z-20">
                {tiposEmitir.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuAberto(false); setTipoAberto(t) }}
                    className="w-full text-left px-3 py-2 text-sm text-tinta hover:bg-porcelana transition-colors"
                  >
                    {ROTULO_TIPO[t]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {carregando ? (
        <div className="flex justify-center py-6">
          <div className="w-5 h-5 border-2 border-petroleo border-t-transparent rounded-full animate-spin" />
        </div>
      ) : erro ? (
        <p className="text-sm text-red-600">Não foi possível carregar os documentos emitidos.</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-tinta-3">Nenhum documento emitido ainda.</p>
      ) : (
        <ul className="bg-white border border-linha rounded-xl divide-y divide-linha">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-tinta truncate">{ROTULO_TIPO[d.kind] ?? d.title}</p>
                <p className="text-xs text-tinta-3 truncate">
                  {dataSp(d.created_at)} · {nomeDentista(d)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReimprimindo(d)}
                className="flex items-center gap-1 px-3 h-8 border border-linha bg-white text-tinta-2 text-xs font-medium rounded-lg hover:bg-porcelana transition-colors"
              >
                <Printer className="w-3.5 h-3.5" /> Reimprimir
              </button>
            </li>
          ))}
        </ul>
      )}

      {tipoAberto && (
        <ModalEmitirDocumento
          tipo={tipoAberto}
          paciente={paciente}
          consultas={consultas}
          professionals={profissionais}
          clinicId={clinicId}
          onClose={() => setTipoAberto(null)}
          onEmitido={(doc) => { setDocs((prev) => [doc, ...prev]); setErro(false) }}
        />
      )}
      {reimprimindo && <JanelaImpressao doc={reimprimindo} onClose={() => setReimprimindo(null)} />}
    </section>
  )
}
