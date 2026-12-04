'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useClinicStore } from '@/store/clinicStore'
import { marcaPagamento } from '@/lib/atendimento/saidaRegras'
import type { Payment } from '@/types'

export type MarcaPagamento = 'pago' | 'a_receber'

const LOTE_IDS = 200
const VAZIO = new Map<string, MarcaPagamento>()

/**
 * Marca de pagamento ('pago' | 'a_receber') por consulta. Só busca com `ativo` (quem pode ver o Financeiro);
 * refaz a busca quando mudam os ids, o dia ou `reloadKey`. Falha na busca = sem marcas (a marca é opcional).
 */
export function usePagamentosDasConsultas(
  ids: string[],
  ativo: boolean,
  hojeYmd: string,
  reloadKey = 0,
): Map<string, MarcaPagamento> {
  const clinicId = useClinicStore((s) => s.clinicId)
  const chaveIds = ids.join(',')
  const [resultado, setResultado] = useState<Map<string, MarcaPagamento>>(VAZIO)

  useEffect(() => {
    if (!ativo || !clinicId || !chaveIds) return
    let vivo = true
    const lista = chaveIds.split(',')
    void (async () => {
      const supabase = createClient()
      const pagamentos: Payment[] = []
      try {
        for (let i = 0; i < lista.length; i += LOTE_IDS) {
          const { data, error } = await supabase
            .from('payments')
            .select('*')
            .eq('clinic_id', clinicId)
            .in('appointment_id', lista.slice(i, i + LOTE_IDS))
          if (error) throw new Error(error.message)
          pagamentos.push(...((data ?? []) as Payment[]))
        }
      } catch (e) {
        console.error('[agenda] erro ao carregar pagamentos das consultas:', e)
        if (vivo) setResultado(VAZIO)
        return
      }
      if (!vivo) return
      const porConsulta = new Map<string, Payment[]>()
      for (const p of pagamentos) {
        if (!p.appointment_id) continue
        porConsulta.set(p.appointment_id, [...(porConsulta.get(p.appointment_id) ?? []), p])
      }
      const marcas = new Map<string, MarcaPagamento>()
      for (const [id, linked] of porConsulta) {
        const marca = marcaPagamento(linked, hojeYmd)
        if (marca) marcas.set(id, marca)
      }
      setResultado(marcas)
    })()
    return () => { vivo = false }
  }, [ativo, clinicId, chaveIds, hojeYmd, reloadKey])

  // Enquanto recarrega, mantém as marcas anteriores (sem piscar).
  return ativo ? resultado : VAZIO
}
