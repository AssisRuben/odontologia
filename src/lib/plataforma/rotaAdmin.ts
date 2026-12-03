/** Puro (sem imports de servidor) para poder rodar no proxy. */
export function decidirAdmin(pathname: string, ehAdmin: boolean): 'seguir' | { redirect: string } {
  const paginaAdmin = pathname === '/admin' || pathname.startsWith('/admin/')
  if (paginaAdmin && !ehAdmin) return { redirect: '/agenda' }
  return 'seguir'
}
