'use client'

import { createPortal } from 'react-dom'
import { Printer, X } from 'lucide-react'
import type { DocumentoEmitido } from '@/lib/documentos/repo'
import FolhaDocumento from './FolhaDocumento'

interface Props {
  doc: Pick<DocumentoEmitido, 'title' | 'body' | 'header' | 'copies'>
  onClose: () => void
}

/** Janela com a folha e os botões Imprimir e Fechar (depois de emitir e no Reimprimir). */
export default function JanelaImpressao({ doc, onClose }: Props) {
  // Portal no body: na impressão só a folha fica visível (o resto da página é ocultado).
  return createPortal(
    <div className="impressao-root fixed inset-0 z-50 flex items-center justify-center">
      <style>{`@media print {
        body > *:not(.impressao-root) { display: none !important; }
        .impressao-root { position: static !important; display: block !important; }
        .impressao-fundo, .no-print { display: none !important; }
        .impressao-caixa { max-width: none !important; max-height: none !important; overflow: visible !important; box-shadow: none !important; margin: 0 !important; border-radius: 0 !important; background: none !important; }
        .impressao-folhas { padding: 0 !important; background: none !important; overflow: visible !important; }
        .impressao-caixa { display: block !important; }
      }`}</style>
      <div className="impressao-fundo absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="impressao-caixa relative bg-white rounded-xl shadow-xl w-full max-w-3xl mx-4 max-h-[92vh] flex flex-col">
        <div className="no-print flex items-center justify-between p-5 border-b border-linha">
          <h2 className="text-base font-semibold text-tinta">{doc.title}</h2>
          <button onClick={onClose} className="p-1 rounded text-tinta-4 hover:text-tinta-2" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="impressao-folhas flex-1 overflow-y-auto bg-porcelana p-5">
          <FolhaDocumento titulo={doc.title} corpo={doc.body} cabecalho={doc.header} vias={doc.copies} />
        </div>

        <div className="no-print flex justify-end gap-3 p-5 border-t border-linha">
          <button type="button" onClick={onClose}
            className="h-10 px-4 rounded-lg border border-linha text-sm font-medium text-tinta-3 hover:bg-porcelana">
            Fechar
          </button>
          <button type="button" onClick={() => window.print()}
            className="flex items-center gap-1.5 h-10 px-4 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro">
            <Printer className="w-4 h-4" /> Imprimir
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
