import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { exigirAcesso, type Exigencia } from '@/lib/acesso/rota'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  buildConnectionResponse, connect, disconnect, updateSettings, type SettingsPatch,
} from '@/lib/payments/connection'
import { getProviderForClinic } from '@/lib/payments'
import { createSupabaseConnectionDeps, getPublicConnection } from '@/lib/payments/repo'

export const dynamic = 'force-dynamic'

const INTERNAL = { error: 'Erro interno. Tente novamente.' }
/** Ler a conexão: Financeiro (banners, cobranças) ou Configurações. Mudar a chave/ajustes: só Configurações. */
const LER: Exigencia = { modulo: ['financeiro', 'configuracoes'], nivel: 'read' }
const ESCREVER: Exigencia = { modulo: 'configuracoes', nivel: 'write' }

const SETTINGS_KEYS = [
  'fine_percent', 'interest_percent_month', 'nfse_auto', 'nfse_description', 'nfse_service_code', 'nfse_iss_rate',
] as const

async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const j = await req.json()
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

async function handle(
  label: string,
  exige: Exigencia,
  run: (clinicId: string, admin: ReturnType<typeof createAdminClient>) => Promise<{ status: number; body: unknown }>,
) {
  let current
  try {
    const guard = await exigirAcesso(exige)
    if (!guard.ok) return guard.response
    current = guard.acesso
  } catch (e) {
    console.error(`[payments/connection ${label}] falha ao identificar a clínica:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
  try {
    const r = await run(current.clinicId, createAdminClient())
    return NextResponse.json(r.body, { status: r.status })
  } catch (e) {
    console.error(`[payments/connection ${label}] falha:`, (e as Error).message)
    return NextResponse.json(INTERNAL, { status: 500 })
  }
}

export async function GET() {
  return handle('GET', LER, async (clinicId, admin) => {
    const row = await getPublicConnection(admin, clinicId)
    let fiscal: { configured: boolean; missing: string[] } | null = null
    if (row && row.status === 'connected') {
      try {
        const conn = await getProviderForClinic(admin, clinicId)
        fiscal = conn ? await conn.provider.getFiscalStatus() : null
      } catch {
        fiscal = null
      }
    }
    return { status: 200, body: buildConnectionResponse(row, fiscal) }
  })
}

export async function POST(req: NextRequest) {
  const json = await readJson(req)
  return handle('POST', ESCREVER, async (clinicId, admin) => {
    const r = await connect(
      { clinicId, apiKey: json.apiKey as string, environment: json.environment as 'sandbox' | 'production' },
      createSupabaseConnectionDeps(admin),
    )
    return r.ok
      ? { status: 200, body: { ok: true, accountName: r.accountName } }
      : { status: r.status, body: { error: r.error } }
  })
}

export async function PATCH(req: NextRequest) {
  const json = await readJson(req)
  const patch: Record<string, unknown> = {}
  for (const k of SETTINGS_KEYS) if (k in json) patch[k] = json[k]
  return handle('PATCH', ESCREVER, async (clinicId, admin) => {
    const r = await updateSettings(clinicId, patch as SettingsPatch, createSupabaseConnectionDeps(admin))
    return r.ok ? { status: 200, body: { ok: true } } : { status: r.status, body: { error: r.error } }
  })
}

export async function DELETE() {
  return handle('DELETE', ESCREVER, async (clinicId, admin) => {
    await disconnect(clinicId, createSupabaseConnectionDeps(admin))
    return { status: 200, body: { ok: true } }
  })
}
