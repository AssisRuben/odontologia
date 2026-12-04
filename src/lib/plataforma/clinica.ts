/**
 * Colunas de `clinics` que o usuário (papel authenticated) pode alterar. Viram o
 * `GRANT UPDATE (...) ON clinics` de supabase/2026-12-01-planos-admin.sql e schema.sql.
 * Deve ser exatamente o que o código grava em clinics (há um teste que varre src/**):
 * - name, cnpj, phone, address, budget_validity_days: configuracoes/clinica/page.tsx
 * - messaging_config: configuracoes/mensagens/page.tsx
 * - card_rates: configuracoes/taxas/page.tsx
 * - auto_close_since: configuracoes/clinica/page.tsx (GRANT em 2026-12-03-fluxo-atendimento.sql)
 * Gravações do servidor com o cliente admin (service role) ficam de fora de propósito:
 * o service role não depende deste GRANT, e liberar a coluna para authenticated deixaria
 * pular a validação do servidor (ex.: agent_config, gravada só por api/agente/config).
 * Colunas de plano, situação e cobrança nunca entram aqui.
 */
export const COLUNAS_CLINICA_EDITAVEIS: readonly string[] = [
  'name',
  'cnpj',
  'phone',
  'address',
  'budget_validity_days',
  'messaging_config',
  'card_rates',
  'auto_close_since',
];
