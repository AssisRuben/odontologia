import { NextResponse } from 'next/server';
import { processarWebhook, tokenValido } from '@/lib/assinatura/eventos';
import { createCobrancaDeps, createEventoDeps } from '@/lib/assinatura/repo';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Webhook da assinatura do Sistema Dental (conta Asaas própria, separada da das clínicas). Regras em `processarWebhook`. */
export async function POST(request: Request) {
  const token = request.headers.get('asaas-access-token');
  // token antes do corpo: chamada sem o token certo não faz nem o parse do JSON
  if (!tokenValido(token)) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = undefined;
  }
  try {
    const admin = createAdminClient();
    const r = await processarWebhook(token, body, { ...createCobrancaDeps(admin), ...createEventoDeps(admin) }, new Date());
    if (r.status === 401) return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    if (r.status === 500) return NextResponse.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 });
    return NextResponse.json({ result: r.result });
  } catch (e) {
    console.error('[webhooks/assinatura] falha:', (e as Error).message);
    return NextResponse.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 });
  }
}
