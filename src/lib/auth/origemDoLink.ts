export type OrigemDoLink = 'code' | 'token' | 'erro' | 'nenhum'

/** O que o link do e-mail trouxe na URL: erro vence; depois code (query) e token (hash). */
export function origemDoLink(search: string, hash: string): OrigemDoLink {
  const q = new URLSearchParams(search.replace(/^\?/, ''))
  const h = new URLSearchParams(hash.replace(/^#/, ''))
  if (q.get('error') || q.get('error_description') || h.get('error') || h.get('error_description')) return 'erro'
  if (q.get('code')) return 'code'
  if (h.get('access_token') && h.get('refresh_token')) return 'token'
  return 'nenhum'
}
