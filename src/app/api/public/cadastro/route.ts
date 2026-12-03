import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { cadastrar, createCadastroDeps, validarCadastro } from '@/lib/assinatura/cadastro';
import { clientIp } from '@/lib/orcamentos/publico';
import { publicJson, INTERNAL_ERROR } from '@/lib/orcamentos/publicoHttp';

export const dynamic = 'force-dynamic';

/** Cadastro self-service: cria o login (e-mail de confirmação) e a clínica pendente. */
export async function POST(req: Request) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const v = validarCadastro(raw);
  if (!v.ok) return publicJson({ error: v.error }, 422);

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const appUrl = process.env.APP_URL;
    if (!url || !anonKey || !appUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e APP_URL precisam estar definidas');
    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const deps = createCadastroDeps(createAdminClient(), anon, appUrl);
    const ip = clientIp(req.headers.get('x-forwarded-for')) ?? 'desconhecido';
    const r = await cadastrar(deps, v.input, ip, new Date());
    return publicJson(r.body, r.status);
  } catch (e) {
    console.error('[public/cadastro] falha:', (e as Error).message);
    return publicJson({ error: INTERNAL_ERROR }, 500);
  }
}
