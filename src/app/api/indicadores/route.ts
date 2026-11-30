import type { NextRequest } from 'next/server'
import { withClinic } from '@/lib/ia/rotas'
import { pode } from '@/lib/acesso/permissoes'
import { isUuid } from '@/lib/ia/uuid'
import { mesValido } from '@/lib/comissoes/periodo'
import { montarPainel } from '@/lib/indicadores/painel'
import { mesesJanela } from '@/lib/indicadores/periodo'
import { entradaPainel } from '@/lib/indicadores/repo'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  return withClinic('indicadores GET', { modulo: 'relatorios', nivel: 'read' }, async ({ clinicId, admin, acesso }) => {
    const params = new URL(req.url).searchParams
    const mes = params.get('mes')
    if (!mesValido(mes)) return { status: 422, body: { error: 'Mês inválido' } }
    const dentista = params.get('dentista')
    if (dentista !== null && !isUuid(dentista)) return { status: 422, body: { error: 'Identificador inválido' } }

    if (dentista !== null) {
      const { data, error } = await admin
        .from('professionals')
        .select('id')
        .eq('clinic_id', clinicId)
        .eq('id', dentista)
        .limit(1)
      if (error) throw new Error(error.message)
      if (!data?.length) return { status: 404, body: { error: 'Profissional não encontrado' } }
    }

    const agora = new Date()
    const entrada = await entradaPainel(admin, clinicId, mesesJanela(mes), dentista, agora)
    const painel = montarPainel(entrada, mes, agora, dentista)
    if (pode(acesso.permissoes, 'financeiro', 'read')) return { status: 200, body: painel }
    // Sem financeiro: o bloco financeiro não sai na resposta.
    const semFinanceiro: Partial<typeof painel> = { ...painel }
    delete semFinanceiro.financeiro
    return { status: 200, body: semFinanceiro }
  })
}
