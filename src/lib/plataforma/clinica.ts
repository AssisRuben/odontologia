/**
 * Colunas de `clinics` que o usuário (papel authenticated) pode alterar. Viram o
 * `GRANT UPDATE (...) ON clinics` de supabase/2026-12-01-planos-admin.sql e schema.sql.
 * Deve ser exatamente o que o código grava em clinics (há um teste que varre src/**):
 * - name, cnpj, phone, address, budget_validity_days: configuracoes/clinica/page.tsx
 * - messaging_config: configuracoes/mensagens/page.tsx
 * - card_rates: configuracoes/taxas/page.tsx
 * - agent_config: api/agente/config/route.ts (servidor)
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
  'agent_config',
];
