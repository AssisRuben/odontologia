'use client'

import type { Cabecalho } from '@/lib/documentos/tipos'
import { exibirTelefone } from '@/lib/mascaras'

interface Props {
  titulo: string
  corpo: string
  cabecalho: Cabecalho
  vias: 1 | 2
}

// A folha impressa pode usar preto e cinza (fora dos tokens da interface).
const ESTILO = `
@page { size: A4; margin: 2cm; }
.folha-doc { width: 100%; max-width: 170mm; margin: 0 auto; }
@media print {
  .folha-doc { max-width: none; min-height: 250mm; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
  .folha-doc + .folha-doc { break-before: page; page-break-before: always; margin-top: 0 !important; }
}
`

/** Folha A4 do documento emitido: uma página por via. */
export default function FolhaDocumento({ titulo, corpo, cabecalho, vias }: Props) {
  const clinica = cabecalho?.clinica ?? { nome: '', endereco: null, telefone: null }
  const dentista = cabecalho?.dentista ?? { nome: '', cro: null }
  const local = cabecalho?.local ?? ''
  const ciente = cabecalho?.ciente ?? null
  const contato = [clinica.endereco?.trim(), exibirTelefone(clinica.telefone)].filter(Boolean).join(' · ')
  const paginas = vias === 2 ? ['1ª via', '2ª via'] : [null]

  return (
    <>
      <style>{ESTILO}</style>
      {paginas.map((via, i) => (
        <article
          key={i}
          className={`folha-doc flex flex-col bg-white text-black font-serif border border-neutral-200 shadow-sm px-10 py-12 ${i > 0 ? 'mt-6' : ''}`}
        >
          <header className="text-center border-b border-neutral-400 pb-4">
            <p className="text-lg font-bold uppercase tracking-wide">{clinica.nome}</p>
            {contato && <p className="text-sm text-neutral-600 mt-1">{contato}</p>}
          </header>

          <h1 className="text-center text-xl font-bold uppercase tracking-widest mt-10 mb-8">{titulo}</h1>

          <div className="text-base leading-relaxed whitespace-pre-wrap text-justify">{corpo}</div>

          {local && <p className="text-right mt-12">{local}</p>}

          <div className="mt-20 mx-auto w-72 text-center">
            <div className="border-t border-black pt-2">{dentista.nome}</div>
            {dentista.cro && <div className="text-sm">{dentista.cro}</div>}
          </div>

          {ciente && (
            <div className="mt-12 flex items-start gap-2">
              {/* "Ciente:" na altura do traço; o rótulo fica embaixo do traço */}
              <span className="leading-6">Ciente:</span>
              <div className="w-72 text-center">
                <div className="border-b border-black h-6" />
                <div className="text-sm pt-1">{ciente}</div>
              </div>
            </div>
          )}

          {via && <footer className="mt-auto pt-10 text-right text-xs text-neutral-500">{via}</footer>}
        </article>
      ))}
    </>
  )
}
