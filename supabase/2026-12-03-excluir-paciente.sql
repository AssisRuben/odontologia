-- ============================================================
-- EXCLUIR PACIENTE SEM HISTÓRICO
-- Acrescenta a função excluir_paciente, usada pelo botão "Excluir paciente" da
-- janela Editar paciente (cadastro duplicado por engano). Só apaga paciente sem
-- nenhum registro ligado e só para quem escreve em Pacientes.
-- Rode depois de supabase/2026-12-02-cadastro-cobranca.sql.
--
-- Como aplicar: Supabase Dashboard > SQL Editor > New query >
-- cole este arquivo inteiro > Run. Pode rodar mais de uma vez.
-- (Bancos novos criados com supabase/schema.sql já vêm assim.)
-- ============================================================

-- ── Excluir paciente sem histórico ──────────────────────────
-- Apaga o paciente só se nenhuma tabela tiver registro ligado a ele (lista lida do
-- catálogo, então tabelas novas também contam). Ignora a RLS de quem chama: a
-- recepcionista não vê evoluções, mas elas impedem a exclusão do mesmo jeito.
-- Respostas: {ok:true} | {ok:false, motivo:'nao_encontrado'|'sem_permissao'}
--          | {ok:false, motivo:'tem_historico', tabelas:[...]}.
-- FOR UPDATE trava o paciente: uma consulta criada ao mesmo tempo espera e falha.

CREATE OR REPLACE FUNCTION public.excluir_paciente(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v_clinic  UUID;
  v_fk      RECORD;
  v_existe  BOOLEAN;
  v_tabelas TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT clinic_id INTO v_clinic FROM patients
   WHERE id = p_id AND clinic_id IN (SELECT public.user_clinic_ids())
   FOR UPDATE;
  IF v_clinic IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  END IF;
  IF public.nivel_efetivo(v_clinic, 'pacientes') IS DISTINCT FROM 'write' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'sem_permissao');
  END IF;

  FOR v_fk IN
    SELECT n.nspname AS esquema, t.relname AS tabela, a.attname AS coluna
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
     WHERE c.contype = 'f' AND c.confrelid = 'public.patients'::regclass
       AND cardinality(c.conkey) = 1
     ORDER BY t.relname, a.attname
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I WHERE %I = $1)', v_fk.esquema, v_fk.tabela, v_fk.coluna)
      INTO v_existe USING p_id;
    IF v_existe AND NOT (v_fk.tabela::TEXT = ANY (v_tabelas)) THEN
      v_tabelas := v_tabelas || v_fk.tabela::TEXT;
    END IF;
  END LOOP;

  IF cardinality(v_tabelas) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tem_historico', 'tabelas', to_jsonb(v_tabelas));
  END IF;
  DELETE FROM patients WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$fn$;
REVOKE ALL ON FUNCTION public.excluir_paciente(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_paciente(uuid) TO authenticated;
