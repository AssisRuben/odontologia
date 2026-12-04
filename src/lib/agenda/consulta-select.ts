/** Select padrão de consulta com paciente (e convênio) e profissional. */
export const SELECT_CONSULTA = '*, patient:patients(*, insurance_plan:insurance_plans(*)), professional:professionals(*)'
