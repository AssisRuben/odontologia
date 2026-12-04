-- ============================================================
-- COMANDO DE VOZ "OK DENTAL"
-- Acrescenta: ai_connections.voice_commands (liga o recurso por clínica,
-- vem desligado), anamnesis_templates.is_default (modelo padrão de anamnese),
-- o uso 'comando' em ai_usage e a função book_voice_appointment (marca o
-- retorno falado sem conflito de horário). Tudo é acessado só pelo servidor
-- (service role).
-- Rode depois de supabase/2026-11-06-agente-agendamento.sql.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run. Pode rodar mais de uma vez.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

ALTER TABLE ai_connections     ADD COLUMN IF NOT EXISTS voice_commands BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE anamnesis_templates ADD COLUMN IF NOT EXISTS is_default    BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE ai_usage DROP CONSTRAINT IF EXISTS ai_usage_kind_check;
ALTER TABLE ai_usage ADD CONSTRAINT ai_usage_kind_check CHECK (kind IN ('transcricao','evolucao','anamnese','agente','transcricao_whatsapp','comando'));

-- ── Marcar retorno por voz, sem conflito (service role) ──
-- Serializa as gravações do mesmo profissional. Erros:
--   HORARIO_OCUPADO   → já existe consulta ativa no intervalo
--   CONSULTA_INVALIDA → profissional, paciente ou intervalo inválidos

CREATE OR REPLACE FUNCTION public.book_voice_appointment(
  p_clinic_id UUID, p_patient_id UUID, p_professional_id UUID,
  p_start TIMESTAMPTZ, p_end TIMESTAMPTZ, p_notes TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_professional_id::text));

  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start
     OR NOT EXISTS (SELECT 1 FROM professionals WHERE id = p_professional_id AND clinic_id = p_clinic_id)
     OR NOT EXISTS (SELECT 1 FROM patients WHERE id = p_patient_id AND clinic_id = p_clinic_id)
  THEN
    RAISE EXCEPTION 'CONSULTA_INVALIDA';
  END IF;

  IF EXISTS (
    SELECT 1 FROM appointments
    WHERE clinic_id = p_clinic_id
      AND professional_id = p_professional_id
      AND status NOT IN ('cancelled','no_show')
      AND start_time < p_end AND end_time > p_start
  ) THEN
    RAISE EXCEPTION 'HORARIO_OCUPADO';
  END IF;

  INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time, status, procedure, notes, source)
  VALUES (p_clinic_id, p_patient_id, p_professional_id, p_start, p_end, 'scheduled', NULL, p_notes, 'voz')
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.book_voice_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_voice_appointment(UUID, UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO service_role;
