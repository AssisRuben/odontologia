// Verificações de RLS (policies por módulo e nível, spec §8). Importado por run.mjs.
// Tudo roda como `authenticated` com request.jwt.claim.sub (ajudante como()).

let confere, esperaErro, novoLogin, convidar, como, um, valor

// Níveis dos cargos prontos (iguais a seed_clinic_roles) e do cargo "só estoque leitura".
const DENTISTA = { agenda: 'write', pacientes: 'write', prontuario: 'write', orcamentos: 'write', financeiro: 'none', convenios: 'read', mensagens: 'read', agente_ia: 'none', protese: 'write', estoque: 'write', relatorios: 'none', configuracoes: 'none' }
const RECEP = { agenda: 'write', pacientes: 'write', prontuario: 'none', orcamentos: 'write', financeiro: 'write', convenios: 'write', mensagens: 'write', agente_ia: 'write', protese: 'write', estoque: 'write', relatorios: 'none', configuracoes: 'none' }
const ESTOQ = { estoque: 'read' }
const DONO = 'dono'

// Leitura esperada por tabela (cópia independente da regra do brief, com as ampliações
// anotadas no SQL). U = qualquer vínculo ativo.
const U = 'U'
const LEITURA = {
  clinics: U, professionals: U, insurance_plans: U,
  patients: ['pacientes', 'agenda', 'orcamentos', 'financeiro', 'convenios', 'mensagens', 'protese', 'prontuario'],
  appointments: ['agenda', 'pacientes', 'prontuario'],
  anamneses: ['prontuario'], evolutions: ['prontuario'],
  treatments: ['prontuario', 'orcamentos', 'financeiro', 'convenios'],
  treatment_teeth: ['prontuario', 'orcamentos'],
  documents: ['pacientes'],
  budgets: ['orcamentos', 'prontuario', 'financeiro'], budget_items: ['orcamentos', 'prontuario', 'financeiro'],
  payments: ['financeiro'], expenses: ['financeiro'], health_receipts: ['financeiro'],
  insurance_plan_procedures: ['convenios', 'configuracoes', 'prontuario', 'orcamentos'],
  insurance_guides: ['convenios'],
  messages: ['mensagens', 'agenda', 'financeiro'], conversations: ['mensagens'],
  message_settings: ['mensagens', 'pacientes'],
  prosthetics: ['protese'], inventory_items: ['estoque'], inventory_movements: ['estoque'],
}
// Como contar as linhas da clínica (filhas pelo pai).
const DA_CLINICA = {
  clinics: 'id = $1',
  treatment_teeth: 'treatment_id IN (SELECT id FROM treatments WHERE clinic_id = $1)',
  budget_items: 'budget_id IN (SELECT id FROM budgets WHERE clinic_id = $1)',
}
const podeLer = (perm, t) => perm === DONO || LEITURA[t] === U || LEITURA[t].some((m) => ['read', 'write'].includes(perm[m]))

async function semear(db, c) {
  const id = async (sql, p) => valor(db, sql, p)
  const pat = await id(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Teste') RETURNING id`, [c])
  const prof = await id('SELECT id FROM professionals WHERE clinic_id = $1 LIMIT 1', [c])
  await db.query(`INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time) VALUES ($1, $2, $3, now(), now() + interval '1 hour')`, [c, pat, prof])
  await db.query('INSERT INTO anamneses (clinic_id, patient_id) VALUES ($1, $2)', [c, pat])
  await db.query('INSERT INTO evolutions (clinic_id, patient_id) VALUES ($1, $2)', [c, pat])
  const tr = await id(`INSERT INTO treatments (clinic_id, patient_id, procedure) VALUES ($1, $2, 'Restauração') RETURNING id`, [c, pat])
  await db.query('INSERT INTO treatment_teeth (treatment_id, tooth_number) VALUES ($1, 11)', [tr])
  await db.query(`INSERT INTO documents (clinic_id, patient_id, name, file_url) VALUES ($1, $2, 'doc', 'x/y.pdf')`, [c, pat])
  const bu = await id('INSERT INTO budgets (clinic_id, patient_id) VALUES ($1, $2) RETURNING id', [c, pat])
  await db.query(`INSERT INTO budget_items (budget_id, procedure) VALUES ($1, 'Limpeza')`, [bu])
  const pay = await id('INSERT INTO payments (clinic_id, patient_id, amount) VALUES ($1, $2, 100) RETURNING id', [c, pat])
  await db.query(`INSERT INTO expenses (clinic_id, description, amount) VALUES ($1, 'Aluguel', 50)`, [c])
  await db.query('INSERT INTO health_receipts (payment_id, clinic_id) VALUES ($1, $2)', [pay, c])
  const plan = await id(`INSERT INTO insurance_plans (clinic_id, name) VALUES ($1, 'Plano Teste') RETURNING id`, [c])
  await db.query(`INSERT INTO insurance_plan_procedures (clinic_id, insurance_plan_id, code, name, value) VALUES ($1, $2, '81000065', 'Consulta', 50)`, [c, plan])
  await db.query(`INSERT INTO insurance_guides (clinic_id, patient_id, insurance_plan_id, status) VALUES ($1, $2, $3, 'aguardando')`, [c, pat, plan])
  await db.query(`INSERT INTO messages (clinic_id, type, direction, phone, body, status) VALUES ($1, 'manual', 'out', '5500000000000', 'oi', 'sent')`, [c])
  await db.query(`INSERT INTO conversations (clinic_id, phone) VALUES ($1, '5500000000000')`, [c])
  await db.query('INSERT INTO prosthetics (clinic_id, patient_id) VALUES ($1, $2)', [c, pat])
  const item = await id(`INSERT INTO inventory_items (clinic_id, name) VALUES ($1, 'Luva') RETURNING id`, [c])
  await db.query(`INSERT INTO inventory_movements (item_id, clinic_id, type, quantity) VALUES ($1, $2, 'in', 1)`, [item, c])
  await db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('anneOdonto', $1), ('expense-receipts', $2)`, [`${c}/${pat}/a.pdf`, `${c}/x/r.pdf`])
  return { pat, prof, tr, bu, pay, plan, item }
}

async function vincular(db, clinic, email, cargo, { active = true, permissoes } = {}) {
  const uid = await convidar(db, email)
  if (permissoes) {
    await db.query(`INSERT INTO clinic_roles (clinic_id, name, permissions) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [clinic, cargo, JSON.stringify(permissoes)])
  }
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name, active) SELECT $1, $2, id, $3, $4 FROM clinic_roles WHERE clinic_id = $1 AND name = $3`, [clinic, uid, cargo, active])
  return uid
}

const NAO_RLS = 'row-level security'

// Roda o conjunto de verificações num banco já com o schema e as funções novas.
export async function verificarRls(db, rotulo, h) {
  ;({ confere, esperaErro, novoLogin, convidar, como, um, valor } = h)
  const donoA = await novoLogin(db, `dono-a-${rotulo}@exemplo.test`, { name: 'Dono A', clinic_name: 'Clínica A' })
  const donoB = await novoLogin(db, `dono-b-${rotulo}@exemplo.test`, { name: 'Dono B', clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoB])
  const a = await semear(db, clA)
  const b = await semear(db, clB)
  const dent = await vincular(db, clA, `dent-${rotulo}@exemplo.test`, 'Dentista')
  const recep = await vincular(db, clA, `recep-${rotulo}@exemplo.test`, 'Recepcionista')
  const inativo = await vincular(db, clA, `inativo-${rotulo}@exemplo.test`, 'Recepcionista', { active: false })
  const estoq = await vincular(db, clA, `estoq-${rotulo}@exemplo.test`, 'Só estoque', { permissoes: ESTOQ })

  // Matriz de leitura: cada usuário vê todas as linhas da clínica A da tabela (se o cargo
  // lê algum módulo dela) ou nenhuma; nunca vê linha da clínica B.
  const pessoas = [['Dono A', donoA, DONO], ['Dentista', dent, DENTISTA], ['Recepcionista', recep, RECEP], ['Só estoque', estoq, ESTOQ], ['Inativo', inativo, null]]
  for (const [nome, uid, perm] of pessoas) {
    const erros = []
    for (const t of Object.keys(LEITURA)) {
      const filtro = DA_CLINICA[t] ?? 'clinic_id = $1'
      const nA = await valor(db, `SELECT count(*)::int FROM ${t} WHERE ${filtro}`, [clA])
      if (!(nA > 0)) erros.push(`${t}: sem linha semeada`)
      const esperado = perm && podeLer(perm, t) ? nA : 0
      const visto = await como(db, uid, () => valor(db, `SELECT count(*)::int FROM ${t}`))
      if (visto !== esperado) erros.push(`${t}: viu ${visto}, esperado ${esperado}`)
    }
    confere(`[${rotulo}] ${nome}: leitura de ${Object.keys(LEITURA).length} tabelas conforme o cargo, nada da clínica B`, erros.length === 0, erros)
  }

  // Casos citados no despacho, explícitos.
  confere(`[${rotulo}] Recepcionista não lê anamneses nem evoluções`,
    (await como(db, recep, () => valor(db, 'SELECT (SELECT count(*) FROM anamneses) + (SELECT count(*) FROM evolutions) AS n'))) == 0)
  await como(db, recep, () => esperaErro(`[${rotulo}] Recepcionista não insere anamnese`, db.query('INSERT INTO anamneses (clinic_id, patient_id) VALUES ($1, $2)', [clA, a.pat]), NAO_RLS))
  await como(db, recep, () => esperaErro(`[${rotulo}] Recepcionista não insere evolução`, db.query('INSERT INTO evolutions (clinic_id, patient_id) VALUES ($1, $2)', [clA, a.pat]), NAO_RLS))
  confere(`[${rotulo}] Recepcionista não altera anamnese (0 linhas)`,
    (await como(db, recep, () => db.query('UPDATE anamneses SET clinic_id = clinic_id'))).affectedRows === 0)

  await como(db, recep, async () => {
    await db.query('INSERT INTO payments (clinic_id, patient_id, amount) VALUES ($1, $2, 10)', [clA, a.pat])
    const r = await db.query('UPDATE payments SET amount = $2 WHERE id = $1', [a.pay, 101])
    confere(`[${rotulo}] Recepcionista lê, insere e altera lançamentos`, r.affectedRows === 1 && (await valor(db, 'SELECT count(*)::int FROM payments')) === 2)
  }).catch((e) => confere(`[${rotulo}] Recepcionista lê, insere e altera lançamentos`, false, e.message))
  await como(db, recep, () => esperaErro(`[${rotulo}] Recepcionista não insere lançamento na clínica B`, db.query('INSERT INTO payments (clinic_id, patient_id, amount) VALUES ($1, $2, 10)', [clB, b.pat]), NAO_RLS))

  confere(`[${rotulo}] Dentista não lê lançamentos`, (await como(db, dent, () => valor(db, 'SELECT count(*)::int FROM payments'))) === 0)
  confere(`[${rotulo}] Dentista não altera lançamento (0 linhas)`, (await como(db, dent, () => db.query(`UPDATE payments SET amount = 1`))).affectedRows === 0)
  await como(db, dent, () => esperaErro(`[${rotulo}] Dentista não insere lançamento`, db.query('INSERT INTO payments (clinic_id, patient_id, amount) VALUES ($1, $2, 10)', [clA, a.pat]), NAO_RLS))
  confere(`[${rotulo}] Dentista lê guias de convênio`, (await como(db, dent, () => valor(db, 'SELECT count(*)::int FROM insurance_guides'))) === 1)
  await como(db, dent, () => esperaErro(`[${rotulo}] Dentista (convenios leitura) não insere na tabela do convênio`,
    db.query(`INSERT INTO insurance_plan_procedures (clinic_id, insurance_plan_id, code, name, value) VALUES ($1, $2, '81000073', 'Outra', 1)`, [clA, a.plan]), NAO_RLS))
  await como(db, dent, () => esperaErro(`[${rotulo}] Dentista não cria guia (só servidor)`,
    db.query(`INSERT INTO insurance_guides (clinic_id, patient_id, insurance_plan_id, status) VALUES ($1, $2, $3, 'aguardando')`, [clA, a.pat, a.plan]), NAO_RLS))
  await como(db, dent, async () => {
    await db.query('INSERT INTO evolutions (clinic_id, patient_id) VALUES ($1, $2)', [clA, a.pat])
    await db.query('INSERT INTO treatment_teeth (treatment_id, tooth_number) VALUES ($1, 12)', [a.tr])
    confere(`[${rotulo}] Dentista escreve prontuário (evolução e dente do tratamento)`, true)
  }).catch((e) => confere(`[${rotulo}] Dentista escreve prontuário (evolução e dente do tratamento)`, false, e.message))
  await como(db, dent, () => esperaErro(`[${rotulo}] Dentista não põe dente em tratamento da clínica B`, db.query('INSERT INTO treatment_teeth (treatment_id, tooth_number) VALUES ($1, 12)', [b.tr]), NAO_RLS))
  confere(`[${rotulo}] Dentista não altera a clínica (configuracoes none)`, (await como(db, dent, () => db.query(`UPDATE clinics SET phone = '1'`))).affectedRows === 0)
  confere(`[${rotulo}] Dentista não altera profissionais`, (await como(db, dent, () => db.query(`UPDATE professionals SET cro = '1'`))).affectedRows === 0)

  // Dono
  confere(`[${rotulo}] Dono altera só a própria clínica`, (await como(db, donoA, () => db.query(`UPDATE clinics SET phone = '1'`))).affectedRows === 1)
  await como(db, donoA, () => esperaErro(`[${rotulo}] Dono não insere paciente na clínica B`, db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'X')`, [clB]), NAO_RLS))
  await como(db, donoA, () => esperaErro(`[${rotulo}] ninguém insere em messages (sem policy de INSERT)`,
    db.query(`INSERT INTO messages (clinic_id, type, direction, phone, body, status) VALUES ($1, 'manual', 'out', '5500000000000', 'oi', 'queued')`, [clA]), NAO_RLS))
  confere(`[${rotulo}] ninguém altera messages (0 linhas)`, (await como(db, donoA, () => db.query(`UPDATE messages SET body = 'x'`))).affectedRows === 0)
  await como(db, donoA, () => esperaErro(`[${rotulo}] ninguém cria fiscal_invoices`, db.query(`INSERT INTO fiscal_invoices (clinic_id) VALUES ($1)`, [clA]), NAO_RLS))
  await como(db, donoA, () => esperaErro(`[${rotulo}] movimento de estoque com produto de outra clínica é recusado`,
    db.query(`INSERT INTO inventory_movements (item_id, clinic_id, type, quantity) VALUES ($1, $2, 'in', 1)`, [b.item, clA]), NAO_RLS))

  // Cargo só com estoque leitura
  confere(`[${rotulo}] Só estoque: lê inventory_items`, (await como(db, estoq, () => valor(db, 'SELECT count(*)::int FROM inventory_items'))) === 1)
  await como(db, estoq, () => esperaErro(`[${rotulo}] Só estoque: não insere inventory_items`, db.query(`INSERT INTO inventory_items (clinic_id, name) VALUES ($1, 'Máscara')`, [clA]), NAO_RLS))
  confere(`[${rotulo}] Só estoque: não altera inventory_items`, (await como(db, estoq, () => db.query(`UPDATE inventory_items SET name = 'x'`))).affectedRows === 0)

  // budget_events: contato do próprio usuário passa; outro tipo não.
  await como(db, recep, async () => {
    await db.query(`INSERT INTO budget_events (budget_id, clinic_id, type, created_by) VALUES ($1, $2, 'contact', $3)`, [a.bu, clA, recep])
    confere(`[${rotulo}] Recepcionista registra contato do orçamento`, true)
  }).catch((e) => confere(`[${rotulo}] Recepcionista registra contato do orçamento`, false, e.message))
  await como(db, recep, () => esperaErro(`[${rotulo}] budget_events: tipo diferente de contato é recusado`,
    db.query(`INSERT INTO budget_events (budget_id, clinic_id, type, created_by) VALUES ($1, $2, 'sent', $3)`, [a.bu, clA, recep]), NAO_RLS))
  await como(db, dent, async () => {
    await db.query(`INSERT INTO budget_events (budget_id, clinic_id, type, created_by) VALUES ($1, $2, 'contact', $3)`, [a.bu, clA, dent])
  }).then(() => confere(`[${rotulo}] Dentista (orcamentos write) registra contato`, true))
    .catch((e) => confere(`[${rotulo}] Dentista (orcamentos write) registra contato`, false, e.message))

  // Storage
  const st = (uid, bucket) => como(db, uid, () => db.query('SELECT name FROM storage.objects WHERE bucket_id = $1', [bucket]).then((r) => r.rows.map((x) => x.name)))
  const soA = (nomes) => nomes.length === 1 && nomes[0].startsWith(`${clA}/`)
  confere(`[${rotulo}] Dono A vê só os documentos da pasta A`, soA(await st(donoA, 'anneOdonto')))
  confere(`[${rotulo}] Dono A vê só os comprovantes da pasta A`, soA(await st(donoA, 'expense-receipts')))
  confere(`[${rotulo}] Recepcionista vê documentos e comprovantes de A`, soA(await st(recep, 'anneOdonto')) && soA(await st(recep, 'expense-receipts')))
  confere(`[${rotulo}] Dentista vê documentos, não comprovantes`, soA(await st(dent, 'anneOdonto')) && (await st(dent, 'expense-receipts')).length === 0)
  confere(`[${rotulo}] Só estoque e Inativo não veem arquivos`, (await st(estoq, 'anneOdonto')).length === 0 && (await st(inativo, 'anneOdonto')).length === 0)
  await como(db, donoA, () => esperaErro(`[${rotulo}] Dono A não envia arquivo para a pasta da clínica B`,
    db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('anneOdonto', $1)`, [`${clB}/p/x.pdf`]), NAO_RLS))
  await como(db, dent, () => esperaErro(`[${rotulo}] Dentista não envia comprovante de despesa`,
    db.query(`INSERT INTO storage.objects (bucket_id, name) VALUES ('expense-receipts', $1)`, [`${clA}/x/y.pdf`]), NAO_RLS))
  confere(`[${rotulo}] Dono A não apaga arquivo da clínica B`, (await como(db, donoA, () => db.query(`DELETE FROM storage.objects WHERE name LIKE $1`, [`${clB}/%`]))).affectedRows === 0)

  // Só as policies novas nas tabelas da clínica; nenhuma antiga em storage.
  const nomes = await db.query(`SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = ANY($1)`, [Object.keys(LEITURA).concat(['budget_events', 'inventory_lots', 'cash_balances'])])
  const fora = nomes.rows.filter((r) => !new RegExp(`^${r.tablename}_(ler|inserir|alterar|apagar)$`).test(r.policyname))
  confere(`[${rotulo}] tabelas da clínica só têm policies <tabela>_ler/_inserir/_alterar/_apagar`, fora.length === 0, fora)
  const st2 = await db.query(`SELECT policyname FROM pg_policies WHERE schemaname = 'storage' ORDER BY 1`)
  confere(`[${rotulo}] storage.objects só com as 6 policies novas`,
    JSON.stringify(st2.rows.map((r) => r.policyname)) === JSON.stringify(['anneOdonto_apagar', 'anneOdonto_inserir', 'anneOdonto_ler', 'expense_receipts_apagar', 'expense_receipts_inserir', 'expense_receipts_ler']), st2.rows)
  confere(`[${rotulo}] Inativo: user_clinic_ids vazio`, (await como(db, inativo, () => valor(db, 'SELECT count(*)::int FROM public.user_clinic_ids()'))) === 0)
  void um
}
