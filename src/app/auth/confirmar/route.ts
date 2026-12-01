import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { confirmarCadastro } from '@/lib/assinatura/cadastro';

export const dynamic = 'force-dynamic';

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
  const erro = () => NextResponse.redirect(new URL('/login?erro=link', req.url));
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
  return NextResponse.redirect(new URL('/agenda', req.url));
}
