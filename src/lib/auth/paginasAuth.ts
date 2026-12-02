/** Páginas abertas a quem não tem login (quem já tem login é mandado para a agenda). */
const PAGINAS_AUTH = ['/login', '/register', '/cadastro'];

export function ehPaginaAuth(pathname: string): boolean {
  return PAGINAS_AUTH.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** `/register` virou `/cadastro`; o plano escolhido (`?plano=`) segue junto. */
export function destinoDoRegister(plano: string | string[] | undefined): string {
  const p = Array.isArray(plano) ? plano[0] : plano;
  return '/cadastro' + (p ? `?plano=${encodeURIComponent(p)}` : '');
}
