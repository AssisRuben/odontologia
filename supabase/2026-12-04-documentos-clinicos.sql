-- ============================================================
-- DOCUMENTOS CLÍNICOS EMITIDOS
-- Acrescenta a tabela issued_documents (atestados, declarações e receituário emitidos,
-- com o texto e o cabeçalho gravados), a função pode_emitir_em_nome, o gatilho que
-- confere paciente, consulta e profissional, e as policies (só ler e inserir: documento
-- emitido não é editado nem apagado). Como a tabela aponta para patients, o
-- excluir_paciente já passa a tratá-la como histórico, sem mudar a função.
-- Rode depois das etapas de cargos (2026-11-29, 2026-12-01, 2026-12-02) e da exclusão de
-- paciente (2026-12-03).
-- Idempotente: pode rodar mais de uma vez.
-- Rode primeiro na homologação e depois na produção.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

BEGIN;

-- ── Documentos clínicos emitidos ────────────────────────────
-- Cada documento emitido (atestado, declaração, receituário) fica gravado com o texto e o
-- cabeçalho do momento da emissão; a reimpressão usa o que foi gravado. Sem policy de
-- UPDATE e de DELETE: documento emitido não é editado nem apagado. Atestados e receituário
-- seguem o módulo prontuario; declarações seguem o módulo pacientes.

CREATE TABLE IF NOT EXISTS issued_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES professionals(id) ON DELETE SET NULL,
  appointment_id  UUID REFERENCES appointments(id) ON DELETE SET NULL,
  kind            TEXT NOT NULL
                  CHECK (kind IN ('atestado_afastamento','atestado_periodo','declaracao_comparecimento','declaracao_acompanhante','receituario')),
  title           TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 100),
  body            TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 20000),
  header          JSONB NOT NULL CONSTRAINT issued_documents_header_objeto CHECK (jsonb_typeof(header) = 'object'),
  copies          SMALLINT NOT NULL DEFAULT 1,
  created_by      UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (copies IN (1,2)),
  CHECK (copies = 1 OR kind = 'receituario')
);

CREATE INDEX IF NOT EXISTS issued_documents_paciente_idx
  ON issued_documents (clinic_id, patient_id, created_at DESC);

ALTER TABLE issued_documents ENABLE ROW LEVEL SECURITY;

-- Pode emitir em nome de p_prof? Falso se p_prof não é profissional da clínica.
-- Sessão de suporte da clínica: sim. Senão, pelo vínculo ativo de quem chama: Dono ou
-- vínculo sem profissional ligado emitem por qualquer profissional; vínculo com
-- profissional ligado só emite em nome dele. Sem vínculo ativo: falso.
CREATE OR REPLACE FUNCTION public.pode_emitir_em_nome(p_clinic UUID, p_prof UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM professionals WHERE id = p_prof AND clinic_id = p_clinic) THEN
    RETURN FALSE;
  END IF;
  IF public.sessao_suporte() = p_clinic THEN
    RETURN TRUE;
  END IF;
  RETURN EXISTS (
    SELECT 1
      FROM clinic_users cu
      JOIN clinic_roles r ON r.id = cu.role_id
     WHERE cu.user_id = auth.uid() AND cu.clinic_id = p_clinic AND cu.active
       AND (r.is_owner OR cu.professional_id IS NULL OR cu.professional_id = p_prof)
  );
END;
$fn$;
REVOKE ALL ON FUNCTION public.pode_emitir_em_nome(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pode_emitir_em_nome(uuid, uuid) TO authenticated;

-- Confere os vínculos antes de gravar e carimba quem emitiu.
-- SECURITY DEFINER: precisa enxergar pacientes e consultas de outra clínica para recusá-los.
CREATE OR REPLACE FUNCTION public.issued_documents_valida()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM patients WHERE id = NEW.patient_id AND clinic_id = NEW.clinic_id) THEN
    RAISE EXCEPTION 'paciente_de_outra_clinica';
  END IF;
  IF NEW.appointment_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM appointments
                      WHERE id = NEW.appointment_id AND clinic_id = NEW.clinic_id AND patient_id = NEW.patient_id) THEN
    RAISE EXCEPTION 'consulta_invalida';
  END IF;
  IF NEW.professional_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM professionals WHERE id = NEW.professional_id AND clinic_id = NEW.clinic_id) THEN
    RAISE EXCEPTION 'profissional_de_outra_clinica';
  END IF;
  NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  RETURN NEW;
END;
$fn$;
-- Só o gatilho usa.
REVOKE ALL ON FUNCTION public.issued_documents_valida() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS issued_documents_valida_trg ON issued_documents;
CREATE TRIGGER issued_documents_valida_trg
  BEFORE INSERT ON issued_documents
  FOR EACH ROW EXECUTE FUNCTION public.issued_documents_valida();

DROP POLICY IF EXISTS "issued_documents_ler" ON issued_documents;
DROP POLICY IF EXISTS "issued_documents_inserir" ON issued_documents;
CREATE POLICY "issued_documents_ler" ON issued_documents FOR SELECT TO authenticated
  USING (
    (kind IN ('declaracao_comparecimento','declaracao_acompanhante')
      AND clinic_id IN (SELECT public.clinicas_leitura(ARRAY['pacientes'])))
    OR (kind IN ('atestado_afastamento','atestado_periodo','receituario')
      AND clinic_id IN (SELECT public.clinicas_leitura(ARRAY['prontuario'])))
  );
CREATE POLICY "issued_documents_inserir" ON issued_documents FOR INSERT TO authenticated
  WITH CHECK (
    (
      (kind IN ('declaracao_comparecimento','declaracao_acompanhante')
        AND clinic_id IN (SELECT public.clinicas_escrita(ARRAY['pacientes'])))
      OR (kind IN ('atestado_afastamento','atestado_periodo','receituario')
        AND clinic_id IN (SELECT public.clinicas_escrita(ARRAY['prontuario'])))
    )
    AND professional_id IS NOT NULL
    AND public.pode_emitir_em_nome(clinic_id, professional_id)
  );

COMMIT;
