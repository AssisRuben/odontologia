import type { NextConfig } from "next";

const publicHeaders = [
  { key: 'Cache-Control', value: 'no-store' },
  { key: 'X-Robots-Tag', value: 'noindex' },
]

const nextConfig: NextConfig = {
  // Gera .next/standalone (servidor mínimo + node_modules necessários) para a imagem Docker do Coolify.
  output: 'standalone',

  // O manual de ajuda é lido do disco em tempo de execução (src/lib/ajuda/manual.ts);
  // sem isto os capítulos não entram no pacote standalone.
  outputFileTracingIncludes: {
    '/ajuda': ['src/content/ajuda/**/*'],
  },

  // Só no `npm run dev`: deixa o celular abrir o app pelo túnel do Cloudflare
  // (sem isso o Next bloqueia os arquivos de desenvolvimento e a página não funciona).
  allowedDevOrigins: ['*.trycloudflare.com'],

  // Só no `npm run dev`: esconde o botão "N" do Next, que tapava o "Expandir menu" (canto esquerdo)
  // e os "..." da última linha das tabelas (canto direito). Erros continuam aparecendo.
  devIndicators: false,

  // O proxy guarda o corpo da requisição em memória (padrão 10 MB, truncando o excedente).
  // A transcrição aceita áudio de até 25 MB, então o limite sobe para 26 MB.
  experimental: {
    proxyClientMaxBodySize: '26mb',
  },

  // Página e API públicas do orçamento e o cadastro: nunca em cache nem indexados.
  // /api/public/planos fica de fora do no-store: a rota manda o próprio Cache-Control (5 min) —
  // o Next só copia os cabeçalhos da rota que a config não definiu.
  async headers() {
    return [
      { source: '/orcamento/:path*', headers: publicHeaders },
      { source: '/api/public/orcamento/:path*', headers: publicHeaders },
      { source: '/api/public/cadastro', headers: publicHeaders },
      { source: '/api/public/planos', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ]
  },
};

export default nextConfig;
