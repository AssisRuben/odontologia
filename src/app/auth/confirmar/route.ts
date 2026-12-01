import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { confirmarCadastro } from '@/lib/assinatura/cadastro';

export const dynamic = 'force-dynamic';

/**
 * Redirect pela URL pública (APP_URL): numa rota, req.url traz o host em que o servidor escuta (ex.: 0.0.0.0:3000).
 * Sem APP_URL (só no desenvolvimento), cai no host do pedido.
 */
function destino(caminho: string, req: Request): URL {
  const base = process.env.APP_URL?.replace(/\/+$/, '');
  if (!base) console.error('[auth/confirmar] APP_URL não definida: redirect pelo host do pedido');
  return new URL(caminho, base ? `${base}/` : req.url);
}

const TIPOS = ['email', 'signup'] as const;
type Tipo = (typeof TIPOS)[number];

/**
 * Link do e-mail de confirmação: valida o token com o cliente de cookies (a sessão vai no redirect), libera a clínica
 * pendente e liga a cobrança (falha só no log), e entra em /agenda. Token inválido/expirado → /login?erro=link.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  const erro = () => NextResponse.redirect(destino('/login?erro=link', req));
  if (!tokenHash || !TIPOS.includes(type as Tipo)) return erro();

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as Tipo });
    if (error || !data.user) return erro();
    const nome = typeof data.user.user_metadata?.name === 'string' ? data.user.user_metadata.name : null;
    await confirmarCadastro(createAdminClient(), data.user.id, nome, new Date());
  } catch (e) {
    console.error('[auth/confirmar] falha:', (e as Error).message);
    return erro();
  }
  return NextResponse.redirect(destino('/agenda', req));
}
