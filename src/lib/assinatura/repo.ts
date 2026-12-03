import type { SupabaseClient } from '@supabase/supabase-js';
import { getAsaasAssinatura, type AsaasAssinaturaClient } from '@/lib/assinatura/asaas';
import type { ClinicaCobranca, CobrancaDeps } from '@/lib/assinatura/cobranca';
import type { EventoDeps } from '@/lib/assinatura/eventos';
import { STATUS_PAGOS, type FormaPagamento } from '@/lib/assinatura/regras';
import { registrarAuditoria } from '@/lib/plataforma/admin';
import { registrarEvento } from '@/lib/plataforma/eventos';
import type { Situacao } from '@/lib/plataforma/situacao';

function falha(contexto: string, error: { message: string } | null): void {
  if (error) throw new Error(`${contexto}: ${error.message}`);
}

const COLUNAS_CLINICA =
  'id, name, phone, status, trial_ends_at, cancel_at, grace_days, manual_suspension, signup_pending, billing_document, ' +
  'billing_email, billing_method, asaas_customer_id, asaas_subscription_id, plans(id, name, price_cents)';

type LinhaPlano = { id: string; name: string; price_cents: number };

function clinicaDaLinha(d: Record<string, unknown>): ClinicaCobranca {
  // o embed do PostgREST vem como objeto (FK para um) — aceita lista por segurança
  const bruto = d.plans as LinhaPlano | LinhaPlano[] | null;
  const p = Array.isArray(bruto) ? (bruto[0] ?? null) : bruto;
  return {
    id: d.id as string,
    nome: d.name as string,
    telefone: (d.phone as string | null) ?? null,
    status: d.status as Situacao,
    trialEndsAt: (d.trial_ends_at as string | null) ?? null,
    cancelAt: (d.cancel_at as string | null) ?? null,
    graceDays: (d.grace_days as number | null) ?? 10,
    manualSuspension: d.manual_suspension === true,
    signupPending: d.signup_pending === true,
    documento: (d.billing_document as string | null) ?? null,
    emailCobranca: (d.billing_email as string | null) ?? null,
    forma: (d.billing_method as FormaPagamento | null) ?? null,
    clienteId: (d.asaas_customer_id as string | null) ?? null,
    assinaturaId: (d.asaas_subscription_id as string | null) ?? null,
    plano: p ? { id: p.id, nome: p.name, precoCentavos: p.price_cents } : null,
  };
}

const SETE_DIAS_MS = 7 * 86_400_000;

/** Banco (service role) do webhook e do cron da assinatura. */
export function createEventoDeps(admin: SupabaseClient): EventoDeps {
  const ids = (data: unknown) => ((data ?? []) as { id: string }[]).map((r) => r.id);
  return {
    async clinicaPorAssinatura(assinaturaId) {
      const { data, error } = await admin.from('clinics').select('id').eq('asaas_subscription_id', assinaturaId).maybeSingle();
      falha('clinicaPorAssinatura', error);
      return (data as { id: string } | null)?.id ?? null;
    },

    async registrarEvento(e) {
      const { data, error } = await admin.from('subscription_events')
        .insert({ asaas_event_id: e.asaasEventId, clinic_id: e.clinicId, event: e.evento, payload: e.payload })
        .select('id').single();
      // 23505 = asaas_event_id já existe: evento repetido
      if (error?.code === '23505') return null;
      falha('registrarEvento', error);
      return { id: (data as { id: string }).id };
    },

    async removerEvento(id) {
      const { error } = await admin.from('subscription_events').delete().eq('id', id);
      falha('removerEvento', error);
    },

    async marcarProcessado(id) {
      const { error } = await admin.from('subscription_events').update({ processed_at: new Date().toISOString() }).eq('id', id);
      falha('marcarProcessado', error);
    },

    async clinicasComAssinatura() {
      const { data, error } = await admin.from('clinics').select('id').not('asaas_subscription_id', 'is', null).neq('status', 'cancelada');
      falha('clinicasComAssinatura', error);
      return ids(data);
    },

    async pendentesDeCobranca() {
      const { data, error } = await admin.from('clinics').select('id')
        .eq('signup_pending', false).is('asaas_subscription_id', null).eq('status', 'em_teste')
        .not('billing_method', 'is', null).is('cancel_at', null);
      falha('pendentesDeCobranca', error);
      return ids(data);
    },

    async canceladasVencidas(hoje) {
      const { data, error } = await admin.from('clinics').select('id')
        .is('asaas_subscription_id', null).neq('status', 'cancelada').lt('cancel_at', hoje);
      falha('canceladasVencidas', error);
      return ids(data);
    },

    async cadastrosVencidos(agora) {
      const limite = new Date(agora.getTime() - SETE_DIAS_MS).toISOString();
      const { data, error } = await admin.from('clinics').select('id').eq('signup_pending', true).lt('created_at', limite);
      falha('cadastrosVencidos', error);
      const saida: { clinicId: string; userIds: string[] }[] = [];
      for (const clinicId of ids(data)) {
        const { data: usuarios, error: e2 } = await admin.from('clinic_users').select('user_id').eq('clinic_id', clinicId);
        falha('cadastrosVencidos.usuarios', e2);
        saida.push({ clinicId, userIds: ((usuarios ?? []) as { user_id: string }[]).map((u) => u.user_id) });
      }
      return saida;
    },

    async apagarCadastro(c) {
      // e-mail confirmado fora de /auth/confirmar (outro link, Admin do Supabase): a clínica está em uso, não apaga
      for (const userId of c.userIds) {
        const { data: u, error: eu } = await admin.auth.admin.getUserById(userId);
        falha('apagarCadastro.usuario', eu);
        if (u?.user?.email_confirmed_at) {
          const { data: lib, error: el } = await admin.from('clinics').update({ signup_pending: false })
            .eq('id', c.clinicId).eq('signup_pending', true).select('id');
          falha('apagarCadastro.confirmado', el);
          if (!(lib ?? []).length) return 'nada';
          console.info(`[cron/assinaturas] cadastro ${c.clinicId} com e-mail já confirmado: signup_pending tirado, não apagado.`);
          return 'confirmado';
        }
      }
      // só apaga se ainda não foi confirmado: uma confirmação no meio do caminho vale
      const { data, error } = await admin.from('clinics').delete().eq('id', c.clinicId).eq('signup_pending', true).select('id');
      falha('apagarCadastro', error);
      if (!(data ?? []).length) return 'nada';
      for (const userId of c.userIds) {
        const { error: e2 } = await admin.auth.admin.deleteUser(userId);
        if (e2) console.error('[cron/assinaturas] falha ao apagar o login do cadastro vencido:', e2.message);
      }
      return 'apagado';
    },

    async limparTentativas(agora) {
      const limite = new Date(agora.getTime() - 86_400_000).toISOString();
      const { error } = await admin.from('signup_attempts').delete().lt('created_at', limite);
      falha('limparTentativas', error);
    },
  };
}

/** Banco (service role) e Asaas da cobrança da assinatura da clínica. */
export function createCobrancaDeps(
  admin: SupabaseClient,
  asaas: () => AsaasAssinaturaClient = getAsaasAssinatura,
): CobrancaDeps {
  return {
    asaas,

    async carregar(clinicId) {
      const { data, error } = await admin.from('clinics').select(COLUNAS_CLINICA).eq('id', clinicId).maybeSingle();
      falha('carregar', error);
      return data ? clinicaDaLinha(data as unknown as Record<string, unknown>) : null;
    },

    async salvarClienteSeVazio(clinicId, clienteId) {
      const { data, error } = await admin.from('clinics').update({ asaas_customer_id: clienteId })
        .eq('id', clinicId).is('asaas_customer_id', null).select('id');
      falha('salvarClienteSeVazio', error);
      return (data ?? []).length > 0;
    },

    async salvarAssinaturaSeVazia(clinicId, assinaturaId) {
      const { data, error } = await admin.from('clinics').update({ asaas_subscription_id: assinaturaId })
        .eq('id', clinicId).is('asaas_subscription_id', null).select('id');
      falha('salvarAssinaturaSeVazia', error);
      return (data ?? []).length > 0;
    },

    async salvar(clinicId, colunas) {
      const { error } = await admin.from('clinics').update(colunas).eq('id', clinicId);
      falha('salvar', error);
    },

    async salvarSituacaoSeIgual(clinicId, de, para) {
      const q = admin.from('clinics').update(para)
        .eq('id', clinicId).eq('status', de.status).eq('manual_suspension', false);
      const filtrada = de.assinaturaId ? q.eq('asaas_subscription_id', de.assinaturaId) : q.is('asaas_subscription_id', null);
      const { data, error } = await filtrada.select('id');
      falha('salvarSituacaoSeIgual', error);
      return (data ?? []).length > 0;
    },

    async salvarCobrancas(clinicId, cobrancas, assinaturaId) {
      if (!cobrancas.length) return;
      const agoraIso = new Date().toISOString();
      const rows = cobrancas.map((c) => ({
        clinic_id: clinicId,
        asaas_payment_id: c.asaasId,
        asaas_subscription_id: assinaturaId,
        due_date: c.vencimento,
        value_cents: c.valorCentavos,
        status: c.status,
        invoice_url: c.link,
        paid_at: c.pagaEm,
        deleted: c.excluida,
        updated_at: agoraIso,
      }));
      const { error } = await admin.from('subscription_payments').upsert(rows, { onConflict: 'clinic_id,asaas_payment_id' });
      falha('salvarCobrancas', error);
    },

    async marcarAusentesExcluidas(clinicId, assinaturaId, idsVivos) {
      let q = admin.from('subscription_payments').update({ deleted: true, updated_at: new Date().toISOString() })
        .eq('clinic_id', clinicId).eq('asaas_subscription_id', assinaturaId).eq('deleted', false)
        .not('status', 'in', `(${STATUS_PAGOS.join(',')})`);
      if (idsVivos.length) {
        // lista do PostgREST: cada id entre aspas (com \ e " escapados)
        const lista = idsVivos.map((id) => `"${id.replace(/["\\]/g, (ch) => `\\${ch}`)}"`).join(',');
        q = q.not('asaas_payment_id', 'in', `(${lista})`);
      }
      const { error } = await q;
      falha('marcarAusentesExcluidas', error);
    },

    async cobrancas(clinicId, assinaturaId) {
      let q = admin.from('subscription_payments')
        .select('asaas_payment_id, due_date, value_cents, status, invoice_url, paid_at, deleted').eq('clinic_id', clinicId);
      if (assinaturaId) q = q.eq('asaas_subscription_id', assinaturaId);
      const { data, error } = await q;
      falha('cobrancas', error);
      return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
        asaasId: r.asaas_payment_id as string,
        vencimento: r.due_date as string,
        valorCentavos: r.value_cents as number,
        status: r.status as string,
        link: (r.invoice_url as string | null) ?? null,
        pagaEm: (r.paid_at as string | null) ?? null,
        excluida: r.deleted === true,
      }));
    },

    async evento(clinicId, tipo, quem, detalhe) {
      await registrarEvento(admin, { clinicId, tipo, quemUserId: quem.adminUserId, quemNome: quem.nome, detalhe });
    },

    async auditoria(quem, clinicId, acao, detalhe) {
      if (!quem.adminUserId) return;
      await registrarAuditoria(admin, { adminUserId: quem.adminUserId, clinicId, acao, detalhes: detalhe });
    },
  };
}
