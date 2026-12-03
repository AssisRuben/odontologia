import { NextResponse } from 'next/server';
import { rodarCron } from '@/lib/assinatura/eventos';
import { createCobrancaDeps, createEventoDeps } from '@/lib/assinatura/repo';
import { authorized } from '@/lib/auth/cronAuth';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Cobrança das assinaturas, reconciliação com o Asaas e limpeza de cadastros; devolve só contagens. */
export async function POST(request: Request) {
  if (!authorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const resumo = await rodarCron({ ...createCobrancaDeps(admin), ...createEventoDeps(admin) }, new Date());
    return NextResponse.json(resumo);
  } catch (e) {
    console.error('[cron/assinaturas] falhou:', (e as Error).message);
    return NextResponse.json({ error: 'Erro interno. Tente novamente.' }, { status: 500 });
  }
}
