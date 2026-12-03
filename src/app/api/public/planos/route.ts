import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { INTERNAL_ERROR } from '@/lib/orcamentos/publicoHttp';

export const dynamic = 'force-dynamic';

const CABECALHOS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' } as const;

type LinhaPlano = {
  id: string; name: string; description: string | null; price_cents: number;
  max_professionals: number | null; trial_days: number; modules: string[];
};

/** Planos públicos e ativos, para a página de cadastro e o site (CORS aberto, cache de 5 min). */
export async function GET() {
  try {
    const { data, error } = await createAdminClient().from('plans')
      .select('id, name, description, price_cents, max_professionals, trial_days, modules')
      .eq('public', true).eq('active', true)
      .order('sort_order', { ascending: true }).order('name', { ascending: true });
    if (error) throw new Error(error.message);
    const planos = ((data ?? []) as LinhaPlano[]).map((p) => ({
      id: p.id,
      nome: p.name,
      descricao: p.description,
      precoCentavos: p.price_cents,
      maxProfissionais: p.max_professionals,
      diasTeste: p.trial_days,
      modulos: p.modules,
    }));
    return NextResponse.json({ planos }, { headers: CABECALHOS });
  } catch (e) {
    console.error('[public/planos] falha:', (e as Error).message);
    return NextResponse.json({ error: INTERNAL_ERROR }, { status: 500, headers: { 'Cache-Control': 'no-store' } });
  }
}
