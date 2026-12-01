/**
 * Rotas que passam pelo proxy sem login e sem redirecionar quem já tem sessão:
 * link do orçamento (paciente), cron/webhooks (se autenticam sozinhos) e a página
 * de definir senha (quem chega do e-mail de convite) e /auth/confirmar (link de confirmação do e-mail do cadastro).
 */
export function rotaSemLogin(pathname: string): boolean {
  return (
    pathname === '/definir-senha' ||
    pathname.startsWith('/orcamento/') ||
    pathname === '/auth/confirmar' ||
    pathname.startsWith('/api/public/') ||
    pathname.startsWith('/api/cron/') ||
    pathname.startsWith('/api/webhooks/')
  )
}
