-- ============================================================
-- FLUXO DE ATENDIMENTO (chegada, atendimento, saída)
-- Acrescenta: os horários da consulta (chegou, começou, terminou, saiu) em appointments,
-- o gatilho que carimba chegada e início quando o status muda, a opção da clínica de
-- fechar o dia automaticamente (clinics.auto_close_since) e a função que faz o fechamento,
-- rodada de hora em hora pelo pg_cron (ver supabase/agendamentos.sql).
-- Rode depois de supabase/2026-12-03-excluir-paciente.sql.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run. Pode rodar mais de uma vez.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

-- ── Horários da consulta e opção de fechar o dia ────────────
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ;

-- Nulo = opção desligada; preenchido = desde quando a clínica ligou o fechamento.
ALTER TABLE clinics ADD COLUMN IF NOT EXISTS auto_close_since TIMESTAMPTZ;
-- A tela de Configurações da clínica grava esta coluna (o GRANT por coluna é aditivo).
GRANT UPDATE (auto_close_since) ON clinics TO authenticated;

-- ── Carimbo de chegada e início (só se ainda vazios) ────────
CREATE OR REPLACE FUNCTION public.appointments_stamp_times()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.status = 'waiting' AND NEW.arrived_at IS NULL THEN
    NEW.arrived_at := now();
  END IF;
  IF NEW.status = 'in_progress' AND NEW.started_at IS NULL THEN
    NEW.started_at := now();
  END IF;
  -- Fim e saída: o app manda o momento, mas vale o relógio do servidor (o do
  -- computador de quem clica pode estar errado). Só quando passam de vazio a preenchido.
  IF NEW.finished_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.finished_at IS NULL) THEN
    NEW.finished_at := now();
  END IF;
  IF NEW.checked_out_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.checked_out_at IS NULL) THEN
    NEW.checked_out_at := now();
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS appointments_stamp_times ON appointments;
CREATE TRIGGER appointments_stamp_times
  BEFORE INSERT OR UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION public.appointments_stamp_times();

-- ── Fechamento do dia ───────────────────────────────────────
-- Para cada clínica com a opção ligada, consultas de dias anteriores (no fuso da clínica)
-- e posteriores ao momento em que ligou: quem não veio vira falta; quem ficou
-- aguardando/em atendimento vira concluída.
CREATE OR REPLACE FUNCTION public.fechar_dia_atendimentos()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  c       RECORD;
  v_tz    TEXT;
  v_hoje  DATE;
BEGIN
  FOR c IN SELECT id, messaging_config, auto_close_since FROM clinics WHERE auto_close_since IS NOT NULL LOOP
    -- Uma clínica com problema não pode travar o fechamento das outras.
    BEGIN
      v_tz := COALESCE(NULLIF(c.messaging_config->>'timezone', ''), 'America/Sao_Paulo');
      IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN
        v_tz := 'America/Sao_Paulo';
      END IF;
      v_hoje := (now() AT TIME ZONE v_tz)::date;

      UPDATE appointments SET status = 'no_show'
       WHERE clinic_id = c.id AND status IN ('scheduled','confirmed')
         AND start_time >= c.auto_close_since
         AND (start_time AT TIME ZONE v_tz)::date < v_hoje;

      UPDATE appointments SET status = 'completed', finished_at = COALESCE(finished_at, now())
       WHERE clinic_id = c.id AND status IN ('waiting','in_progress')
         AND start_time >= c.auto_close_since
         AND (start_time AT TIME ZONE v_tz)::date < v_hoje;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'fechar_dia_atendimentos: clínica % ignorada: %', c.id, SQLERRM;
    END;
  END LOOP;
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.fechar_dia_atendimentos() FROM PUBLIC, anon, authenticated;

-- ── Ligar o fechamento: o servidor carimba "agora" ──────────
-- Quem liga (ou muda) a opção não escolhe a data: assim não dá para marcar o passado
-- e transformar o histórico em faltas.
CREATE OR REPLACE FUNCTION public.clinics_stamp_auto_close()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.auto_close_since IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.auto_close_since IS DISTINCT FROM NEW.auto_close_since) THEN
    NEW.auto_close_since := now();
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS clinics_stamp_auto_close ON clinics;
CREATE TRIGGER clinics_stamp_auto_close
  BEFORE INSERT OR UPDATE ON clinics
  FOR EACH ROW EXECUTE FUNCTION public.clinics_stamp_auto_close();

-- Pagamentos ligados a uma consulta (bloco Pagamento da saída).
CREATE INDEX IF NOT EXISTS payments_appointment_idx ON payments (appointment_id) WHERE appointment_id IS NOT NULL;
