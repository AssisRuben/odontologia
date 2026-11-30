// Testes de banco (PGlite) do SQL de cargos e usuários: cadastro, migração, meu_acesso,
// último Dono e RLS por módulo e nível (spec §8). Fora do `npm test` (é mais lento).
//
// Como rodar, da raiz do repositório:
//   npm run test:rls
// Variáveis opcionais:
//   OLD_REF=968f508   commit com o schema.sql ANTIGO (o de produção antes desta etapa), lido com git.
//                     Padrão: 968f508. Com OLD_REF vazio, ou sem git/commit, os cenários do banco
//                     antigo são pulados (avisados na saída) e o resto roda.
//
// O que faz: cada cenário cria um banco novo em memória, carrega stubs.sql (auth, storage,
// papéis e privilégios padrão do Supabase) + um schema.sql e roda as verificações.
// Sai com código 1 se alguma falhar. Para acrescentar verificações, crie um novo
// `await cenario('nome', async () => { ... })` usando os ajudantes abaixo.

import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(AQUI, '..', '..', '..')
const OLD_REF = process.env.OLD_REF ?? '968f508'

const ler = (f) => readFileSync(f, 'utf8')
export const STUBS = ler(path.join(AQUI, 'stubs.sql'))
export const SCHEMA_NOVO = ler(path.join(REPO, 'supabase/schema.sql'))
export const MIGRACAO = ler(path.join(REPO, 'supabase/2026-11-29-cargos-usuarios.sql'))
function schemaAntigo() {
  if (!OLD_REF) return null
  try {
    return execFileSync('git', ['-C', REPO, 'show', `${OLD_REF}:supabase/schema.sql`], {
      encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return null
  }
}
export const SCHEMA_ANTIGO = schemaAntigo()

// ── Ajudantes ────────────────────────────────────────────────
let falhas = 0
let ok = 0
export function confere(nome, cond, detalhe) {
  if (cond) { ok++; console.log(`    ok  ${nome}`) }
  else { falhas++; console.log(`  FALHA ${nome}${detalhe !== undefined ? ' -> ' + JSON.stringify(detalhe) : ''}`) }
}

export async function cenario(nome, fn, { precisaAntigo = false } = {}) {
  console.log(`\n# ${nome}`)
  if (precisaAntigo && SCHEMA_ANTIGO === null) {
    console.log(`  PULADO: sem o schema antigo (OLD_REF=${OLD_REF || 'vazio'})`)
    return
  }
  try { await fn() } catch (e) { falhas++; console.log(`  FALHA (exceção) ${e.message}`) }
}

export async function novoBanco(schema) {
  const db = new PGlite()
  await db.exec(STUBS)
  await db.exec(schema)
  return db
}

// Roda um script inteiro (como o SQL Editor); devolve as mensagens NOTICE.
export async function rodar(db, sql) {
  const avisos = []
  try {
    await db.exec(sql, { onNotice: (n) => avisos.push(n.message) })
  } catch (e) {
    await db.exec('ROLLBACK').catch(() => {})
    e.avisos = avisos
    throw e
  }
  return avisos
}

// Espera erro com a mensagem contendo `trecho`.
export async function esperaErro(nome, promessa, trecho) {
  try { await promessa; confere(nome, false, 'não deu erro') }
  catch (e) { confere(nome, String(e.message).includes(trecho), e.message) }
}

// Cria um login como o signUp público (dispara o gatilho de cadastro). Devolve o id.
// confirmado = e-mail já confirmado (email_confirmed_at preenchido).
export async function novoLogin(db, email, meta = {}, { confirmado = true } = {}) {
  const id = randomUUID()
  await db.query('INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES ($1, $2, $3, $4)',
    [id, email, JSON.stringify(meta), confirmado ? new Date().toISOString() : null])
  return id
}

// Convite do servidor (inviteUserByEmail com data { convite: 'true' }). Imita o GoTrue:
// INSERT com invited_at vazio e UPDATE de invited_at na mesma transação
// (supabase/auth internal/api/invite.go + mail.go); quem decide é o user_metadata.
export async function convidar(db, email, meta = {}) {
  const id = randomUUID()
  await db.transaction(async (tx) => {
    await tx.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)', [id, email, JSON.stringify({ ...meta, convite: 'true' })])
    await tx.query('UPDATE auth.users SET invited_at = now() WHERE id = $1', [id])
  })
  return id
}

// Executa fn com o papel authenticated e auth.uid() = uid, como o PostgREST faz.
export async function como(db, uid, fn) {
  await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid}', false); SELECT set_config('request.jwt.claim.role', 'authenticated', false); SET ROLE authenticated;`)
  try { return await fn() }
  finally { await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false); SELECT set_config('request.jwt.claim.role', '', false);`) }
}

export const um = async (db, sql, params = []) => (await db.query(sql, params)).rows[0]
export const valor = async (db, sql, params = []) => {
  const r = await um(db, sql, params)
  return r ? Object.values(r)[0] : undefined
}

// ── Cenários ─────────────────────────────────────────────────

await cenario('Banco novo (schema.sql atual): cadastro, migração 2x, meu_acesso, convite, último Dono', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  const dono = await novoLogin(db, 'dono@exemplo.test', { name: 'Ana Teste', clinic_name: 'Clínica Teste' })

  const cl = await um(db, `SELECT c.id, c.name FROM clinics c JOIN clinic_users cu ON cu.clinic_id = c.id WHERE cu.user_id = $1`, [dono])
  confere('cadastro cria a clínica e o vínculo', cl?.name === 'Clínica Teste', cl)
  confere('cadastro cria os 3 cargos prontos', (await valor(db, 'SELECT count(*)::int FROM clinic_roles WHERE clinic_id = $1', [cl.id])) === 3)
  const vin = await um(db, `SELECT cu.name, r.is_owner, p.user_id = cu.user_id AS mesmo_prof FROM clinic_users cu JOIN clinic_roles r ON r.id = cu.role_id JOIN professionals p ON p.id = cu.professional_id WHERE cu.user_id = $1`, [dono])
  confere('vínculo é Dono, ligado ao profissional criado, com o nome', vin?.is_owner === true && vin?.mesmo_prof === true && vin?.name === 'Ana Teste', vin)

  for (const vez of [1, 2]) {
    const avisos = await rodar(db, MIGRACAO)
    confere(`migração roda (${vez}a vez) e não cria vínculos novos`, avisos.some((a) => a.includes('0 vínculo')), avisos)
  }
  confere('migração não duplica cargos', (await valor(db, 'SELECT count(*)::int FROM clinic_roles')) === 3)

  const acesso = await como(db, dono, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('meu_acesso() do Dono: is_owner true', acesso?.is_owner === true, acesso)
  confere('meu_acesso() traz clínica, cargo e profissional', acesso?.clinic_name === 'Clínica Teste' && acesso?.role_name === 'Dono' && acesso?.professional_name === 'Ana Teste' && acesso?.active === true, acesso)
  confere('meu_acesso() do Dono: write em todos os 12 módulos', Object.keys(acesso?.permissoes ?? {}).length === 12 && Object.values(acesso.permissoes).every((n) => n === 'write'), acesso?.permissoes)
  confere('user_clinic_ids() do Dono = sua clínica', (await como(db, dono, () => valor(db, 'SELECT array_agg(x)::text FROM public.user_clinic_ids() x'))) === `{${cl.id}}`)

  // Convidado
  const conv = await convidar(db, 'convidado@exemplo.test', { name: 'Bia Convidada' })
  confere('convidado não ganha clínica', (await valor(db, 'SELECT count(*)::int FROM clinics')) === 1)
  confere('convidado não ganha profissional nem vínculo', (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [conv])) === 0 && (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [conv])) === 0)
  confere('meu_acesso() do convidado sem vínculo = null', (await como(db, conv, () => valor(db, 'SELECT public.meu_acesso() AS a'))) === null)

  // Convidado vira Recepcionista (o servidor faria isso)
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name, invited_at) SELECT $1, $2, id, 'Bia Convidada', now() FROM clinic_roles WHERE clinic_id = $1 AND name = 'Recepcionista'`, [cl.id, conv])
  const ac2 = await como(db, conv, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('Recepcionista: prontuario none, financeiro write, convenios write', ac2?.is_owner === false && ac2.permissoes.prontuario === 'none' && ac2.permissoes.financeiro === 'write' && ac2.permissoes.convenios === 'write', ac2)
  const leit = await como(db, conv, () => valor(db, `SELECT count(*)::int FROM public.clinicas_leitura(ARRAY['prontuario'])`))
  const leit2 = await como(db, conv, () => valor(db, `SELECT count(*)::int FROM public.clinicas_leitura(ARRAY['prontuario','agenda'])`))
  const esc = await como(db, conv, () => valor(db, `SELECT count(*)::int FROM public.clinicas_escrita(ARRAY['relatorios'])`))
  confere('clinicas_leitura/escrita respeitam o cargo', leit === 0 && leit2 === 1 && esc === 0, { leit, leit2, esc })
  confere('nivel_efetivo de módulo desconhecido = none', (await como(db, conv, () => valor(db, `SELECT public.nivel_efetivo($1, 'xyz')`, [cl.id]))) === 'none')

  // Inativo
  await db.query('UPDATE clinic_users SET active = false WHERE user_id = $1', [conv])
  const ac3 = await como(db, conv, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('inativo: meu_acesso() active false e tudo none', ac3?.active === false && Object.values(ac3.permissoes).every((n) => n === 'none'), ac3)
  confere('inativo: user_clinic_ids() vazio', (await como(db, conv, () => valor(db, 'SELECT count(*)::int FROM public.user_clinic_ids()'))) === 0)

  // Último Dono
  await esperaErro('não desativa o único Dono', db.query('UPDATE clinic_users SET active = false WHERE user_id = $1', [dono]), 'ULTIMO_DONO')
  await esperaErro('não troca o cargo do único Dono', db.query(`UPDATE clinic_users SET role_id = (SELECT id FROM clinic_roles WHERE clinic_id = $2 AND name = 'Dentista') WHERE user_id = $1`, [dono, cl.id]), 'ULTIMO_DONO')
  await esperaErro('não exclui o único Dono', db.query('DELETE FROM clinic_users WHERE user_id = $1', [dono]), 'ULTIMO_DONO')
  await db.query(`UPDATE clinic_users SET name = 'Ana T.' WHERE user_id = $1`, [dono])
  confere('editar o nome do Dono passa', (await valor(db, 'SELECT name FROM clinic_users WHERE user_id = $1', [dono])) === 'Ana T.')
  // Com um segundo Dono ativo, o primeiro pode sair.
  await db.query(`UPDATE clinic_users SET active = true, role_id = (SELECT id FROM clinic_roles WHERE clinic_id = $2 AND is_owner) WHERE user_id = $1`, [conv, cl.id])
  await db.query('UPDATE clinic_users SET active = false WHERE user_id = $1', [dono])
  confere('com outro Dono ativo, desativar passa', (await valor(db, 'SELECT active FROM clinic_users WHERE user_id = $1', [dono])) === false)

  // Cargo de outra clínica é recusado
  const outro = await novoLogin(db, 'outro@exemplo.test', { clinic_name: 'Outra Clínica' })
  const conv2 = await convidar(db, 'convidado2@exemplo.test')
  await esperaErro('cargo de outra clínica é recusado', db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id) SELECT $1, $2, id FROM clinic_roles WHERE clinic_id = (SELECT clinic_id FROM clinic_users WHERE user_id = $3) AND name = 'Dentista'`, [cl.id, conv2, outro]), 'clinic_users_role_same_clinic')

  // Permissões das tabelas e funções
  await como(db, dono, () => esperaErro('authenticated não lê clinic_users', db.query('SELECT * FROM clinic_users'), 'permission denied'))
  await como(db, dono, () => esperaErro('authenticated não lê clinic_roles', db.query('SELECT * FROM clinic_roles'), 'permission denied'))
  await como(db, dono, () => esperaErro('authenticated não chama auth_user_id_by_email', db.query(`SELECT public.auth_user_id_by_email('dono@exemplo.test')`), 'permission denied'))
  await como(db, dono, () => esperaErro('authenticated não chama seed_clinic_roles', db.query('SELECT public.seed_clinic_roles($1)', [cl.id]), 'permission denied'))
  confere('auth_user_id_by_email ignora maiúsculas', (await valor(db, `SELECT public.auth_user_id_by_email('DONO@Exemplo.test')`)) === dono)

  // Rodada 2: convite = 'true' no user_metadata decide; e-mail não confirmado não é achado.
  const nClin = await valor(db, 'SELECT count(*)::int FROM clinics')
  const meta = await novoLogin(db, 'so-metadata@exemplo.test', { convite: 'true', clinic_name: 'Não Deve Existir' }, { confirmado: false })
  confere('signUp com {convite:"true"} (sem invited_at) não cria clínica, profissional nem vínculo',
    (await valor(db, 'SELECT count(*)::int FROM clinics')) === nClin &&
    (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [meta])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [meta])) === 0)
  confere('pré-cadastro não confirmado com convite: auth_user_id_by_email = NULL', (await valor(db, `SELECT public.auth_user_id_by_email('so-metadata@exemplo.test')`)) === null)
  const semMeta = await novoLogin(db, 'sem-metadata@exemplo.test')
  confere('login sem metadata cria clínica + Dono (nome = e-mail, clínica "Minha Clínica")',
    (await valor(db, 'SELECT count(*)::int FROM clinics')) === nClin + 1 &&
    (await como(db, semMeta, () => valor(db, 'SELECT public.meu_acesso() AS a')))?.clinic_name === 'Minha Clínica' &&
    (await valor(db, 'SELECT name FROM clinic_users WHERE user_id = $1', [semMeta])) === 'sem-metadata@exemplo.test')
  confere('convite (como o GoTrue) não cria clínica nem vínculo',
    (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [conv2])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [conv2])) === 0)
  const naoConf = await novoLogin(db, 'nao-confirmado@exemplo.test', {}, { confirmado: false })
  confere('auth_user_id_by_email = NULL para e-mail não confirmado', (await valor(db, `SELECT public.auth_user_id_by_email('nao-confirmado@exemplo.test')`)) === null)
  await db.query('UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1', [naoConf])
  confere('auth_user_id_by_email acha depois de confirmar', (await valor(db, `SELECT public.auth_user_id_by_email('nao-confirmado@exemplo.test')`)) === naoConf)
  confere('auth_user_by_email_any acha pré-cadastro não confirmado (confirmed false)', JSON.stringify(await um(db, `SELECT * FROM public.auth_user_by_email_any('SO-METADATA@exemplo.test')`)) === JSON.stringify({ id: meta, confirmed: false }))
  confere('auth_user_by_email_any acha confirmado (confirmed true)', JSON.stringify(await um(db, `SELECT * FROM public.auth_user_by_email_any('nao-confirmado@exemplo.test')`)) === JSON.stringify({ id: naoConf, confirmed: true }))
  confere('auth_user_by_email_any sem login = nenhuma linha', (await um(db, `SELECT * FROM public.auth_user_by_email_any('ninguem@exemplo.test')`)) === undefined)
  await como(db, dono, () => esperaErro('authenticated não chama auth_user_by_email_any', db.query(`SELECT * FROM public.auth_user_by_email_any('dono@exemplo.test')`), 'permission denied'))
  await esperaErro('anon não chama auth_user_by_email_any', (async () => { await db.exec('SET ROLE anon'); try { await db.query(`SELECT * FROM public.auth_user_by_email_any('x@exemplo.test')`) } finally { await db.exec('RESET ROLE') } })(), 'permission denied')

  // Excluir a clínica inteira não esbarra na trava
  await db.query('DELETE FROM clinics WHERE id = (SELECT clinic_id FROM clinic_users WHERE user_id = $1)', [outro])
  confere('excluir a clínica apaga cargos e vínculos (sem ULTIMO_DONO)', (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [outro])) === 0)
})

await cenario('Banco antigo (schema de produção hoje): migração 2x cria os Donos', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const a = await novoLogin(db, 'a@exemplo.test', { name: 'Dra. A', clinic_name: 'Clínica A' })
  const b = await novoLogin(db, 'b@exemplo.test', { name: 'Dr. B', clinic_name: 'Clínica B' })
  // Clínica A tem outro profissional sem login, mais novo; e um profissional mais novo do mesmo login.
  const clA = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [a])
  await db.query(`INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Sem Login')`, [clA])
  await db.query(`INSERT INTO professionals (clinic_id, user_id, name, created_at) VALUES ($1, $2, 'Dra. A (duplicada)', now() + interval '1 day')`, [clA, a])
  confere('antes: user_clinic_ids antigo enxerga a clínica', (await como(db, a, () => valor(db, 'SELECT count(*)::int FROM public.user_clinic_ids()'))) >= 1)

  const av1 = await rodar(db, MIGRACAO)
  confere('1a vez: 2 vínculos criados', av1.some((m) => m.includes(' 2 vínculo')), av1)
  const av2 = await rodar(db, MIGRACAO)
  confere('2a vez: 0 vínculos criados', av2.some((m) => m.includes(' 0 vínculo')), av2)
  confere('migração cria auth_user_by_email_any', (await um(db, `SELECT * FROM public.auth_user_by_email_any('a@exemplo.test')`))?.id === a)
  await como(db, a, () => esperaErro('migração: authenticated não chama auth_user_by_email_any', db.query(`SELECT * FROM public.auth_user_by_email_any('a@exemplo.test')`), 'permission denied'))
  confere('cargos: 3 por clínica', (await valor(db, 'SELECT count(*)::int FROM clinic_roles')) === 6)
  const vA = await um(db, 'SELECT p.name FROM clinic_users cu JOIN professionals p ON p.id = cu.professional_id WHERE cu.user_id = $1', [a])
  confere('vínculo usa o profissional mais antigo do login', vA?.name === 'Dra. A', vA)
  for (const [u, n] of [[a, 'Clínica A'], [b, 'Clínica B']]) {
    const ac = await como(db, u, () => valor(db, 'SELECT public.meu_acesso() AS a'))
    confere(`meu_acesso() de ${n}: Dono`, ac?.is_owner === true && ac?.clinic_name === n, ac)
  }
  confere('user_clinic_ids novo enxerga a clínica', (await como(db, a, () => valor(db, 'SELECT array_agg(x)::text FROM public.user_clinic_ids() x'))) === `{${clA}}`)

  // Depois da migração, cadastro novo já usa o gatilho novo; convite não cria clínica.
  const c = await novoLogin(db, 'c@exemplo.test', { clinic_name: 'Clínica C' })
  confere('cadastro depois da migração cria Dono', (await como(db, c, () => valor(db, 'SELECT public.meu_acesso() AS a')))?.is_owner === true)
  const antes = await valor(db, 'SELECT count(*)::int FROM clinics')
  await convidar(db, 'conv@exemplo.test')
  confere('convite (como o GoTrue) não cria clínica', (await valor(db, 'SELECT count(*)::int FROM clinics')) === antes)
  await novoLogin(db, 'conv-meta@exemplo.test', { convite: 'true' })
  confere('signUp com {convite:"true"} não cria clínica', (await valor(db, 'SELECT count(*)::int FROM clinics')) === antes)
  const tg = await um(db, `SELECT tgconstraint <> 0 AS constraint_trigger, tgdeferrable FROM pg_trigger WHERE tgname = 'on_auth_user_created'`)
  confere('on_auth_user_created é AFTER INSERT comum (não constraint, não adiado)', tg?.constraint_trigger === false && tg?.tgdeferrable === false, tg)

  // Fix 1: nova execução não transforma login antigo sem vínculo em Dono.
  // X: login cuja clínica própria some e que fica como profissional da Clínica A (que já tem Dono).
  const x = await novoLogin(db, 'x@exemplo.test')
  await db.query('DELETE FROM clinics WHERE id = (SELECT clinic_id FROM clinic_users WHERE user_id = $1)', [x])
  await db.query(`INSERT INTO professionals (clinic_id, user_id, name) VALUES ($1, $2, 'X Antigo')`, [clA, x])
  // B: removido de clinic_users (outro Dono assume), mas professionals.user_id ainda aponta para ele.
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [b])
  const dono2 = await convidar(db, 'dono2@exemplo.test')
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id) SELECT $1, $2, id FROM clinic_roles WHERE clinic_id = $1 AND is_owner`, [clB, dono2])
  await db.query('DELETE FROM clinic_users WHERE user_id = $1', [b])
  confere('B ainda é professionals.user_id', (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [b])) === 1)
  const av3 = await rodar(db, MIGRACAO)
  confere('3a execução: 0 vínculos criados', av3.some((m) => m.includes(' 0 vínculo')), av3)
  confere('X (login antigo em clínica que já tem Dono) não virou Dono', (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [x])) === 0)
  confere('B removido não voltou (meu_acesso null)', (await como(db, b, () => valor(db, 'SELECT public.meu_acesso() AS a'))) === null)
  confere('Clínica A continua com 1 Dono, Clínica B com 1 Dono (dono2)',
    (await valor(db, 'SELECT count(*)::int FROM clinic_users cu JOIN clinic_roles r ON r.id = cu.role_id AND r.is_owner WHERE cu.clinic_id = $1', [clA])) === 1 &&
    (await valor(db, 'SELECT user_id::text FROM clinic_users WHERE clinic_id = $1', [clB])) === dono2)
}, { precisaAntigo: true })

await cenario('Banco antigo: pré-verificação para quando uma clínica tem dois logins sem vínculo', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const a = await novoLogin(db, 'a@exemplo.test', { clinic_name: 'Clínica A' })
  const b = await novoLogin(db, 'b@exemplo.test', { clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [a])
  // B passa a ser só da clínica A (a clínica própria dele some).
  await db.query('DELETE FROM clinics WHERE id = (SELECT clinic_id FROM professionals WHERE user_id = $1)', [b])
  await db.query(`INSERT INTO professionals (clinic_id, user_id, name) VALUES ($1, $2, 'Dr. B')`, [clA, b])
  try {
    await rodar(db, MIGRACAO)
    confere('migração para com erro', false, 'não deu erro')
  } catch (e) {
    confere('migração para com erro, lista a clínica e explica o caminho',
      e.message.includes(`Clínicas (clinic_id) com mais de um login: [${clA}]`) &&
      e.message.includes('Logins (user_id) em mais de uma clínica: []') &&
      e.message.includes('UPDATE professionals SET user_id = NULL') &&
      e.message.includes('Configurações → Usuários'), e.message)
  }
  confere('nada mudou: clinic_users não existe', (await valor(db, `SELECT to_regclass('public.clinic_users')::text`)) === null)
  const corpo = await valor(db, `SELECT prosrc FROM pg_proc WHERE proname = 'user_clinic_ids'`)
  confere('nada mudou: user_clinic_ids ainda é a antiga', corpo.includes('FROM professionals'), corpo)
  const hnu = await valor(db, `SELECT prosrc FROM pg_proc WHERE proname = 'handle_new_user'`)
  confere('nada mudou: handle_new_user ainda é a antiga', !hnu.includes('convite'))
  // Seguindo a instrução da mensagem: B deixa de ser login de profissional; só A vira Dono.
  await db.query('UPDATE professionals SET user_id = NULL WHERE user_id = $1', [b])
  const av = await rodar(db, MIGRACAO)
  confere('seguindo a instrução, a migração passa com 1 vínculo', av.some((m) => m.includes(' 1 vínculo')), av)
  confere('B fica sem acesso até ser convidado', (await como(db, b, () => valor(db, 'SELECT public.meu_acesso() AS a'))) === null)
}, { precisaAntigo: true })

await cenario('Banco antigo: pré-verificação para quando um login está em duas clínicas', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const a = await novoLogin(db, 'a@exemplo.test', { clinic_name: 'Clínica A' })
  await novoLogin(db, 'b@exemplo.test', { clinic_name: 'Clínica B' })
  const clB = await valor(db, `SELECT id FROM clinics WHERE name = 'Clínica B'`)
  await db.query(`INSERT INTO professionals (clinic_id, user_id, name) VALUES ($1, $2, 'Dra. A')`, [clB, a])
  await esperaErro('migração para com erro e lista login e clínica', rodar(db, MIGRACAO),
    `Logins (user_id) em mais de uma clínica: [${a}]. Clínicas (clinic_id) com mais de um login: [${clB}]`)
  confere('nada mudou: clinic_roles não existe', (await valor(db, `SELECT to_regclass('public.clinic_roles')::text`)) === null)
  // Seguindo a instrução: A deixa de ser login do profissional da Clínica B.
  await db.query('UPDATE professionals SET user_id = NULL WHERE clinic_id = $1 AND user_id = $2', [clB, a])
  const av = await rodar(db, MIGRACAO)
  confere('depois de corrigir, migração passa', av.some((m) => m.includes(' 2 vínculo')), av)
}, { precisaAntigo: true })

// ── RLS por módulo e nível (verificações em rls.mjs) ─────────
const { verificarRls } = await import('./rls.mjs')
const H = { confere, esperaErro, novoLogin, convidar, como, um, valor }

await cenario('RLS: banco novo (schema.sql atual)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await verificarRls(db, 'novo', H)
})

await cenario('RLS: banco novo + arquivo da migração 2x', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, MIGRACAO)
  await rodar(db, MIGRACAO)
  await verificarRls(db, 'novo+mig', H)
})

await cenario('RLS: banco antigo (OLD_REF) + migração 2x', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const antigo = await novoLogin(db, 'antigo@exemplo.test', { clinic_name: 'Clínica Antiga' })
  const cAnt = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [antigo])
  await db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'P')`, [cAnt])
  const n0 = await valor(db, `SELECT count(*)::int FROM pg_policies WHERE policyname LIKE 'clinic_member%' OR policyname LIKE 'health_receipts_%' OR policyname LIKE 'anneOdonto_%' OR policyname LIKE 'expense_receipts_%'`)
  confere('antes: existem as policies antigas', n0 > 20, n0)
  const av1 = await rodar(db, MIGRACAO)
  await rodar(db, MIGRACAO)
  confere('migração não avisa de outras policies de storage', !av1.some((m) => m.includes('outras policies')), av1)
  confere('depois: nenhuma policy clinic_member* nem health_receipts_select/insert/delete nem storage antiga',
    (await valor(db, `SELECT count(*)::int FROM pg_policies WHERE policyname LIKE 'clinic_member%' OR policyname IN ('health_receipts_select','health_receipts_insert','health_receipts_delete','anneOdonto_select','anneOdonto_insert','anneOdonto_delete','expense_receipts_select','expense_receipts_insert','expense_receipts_delete')`)) === 0)
  confere('tuss_procedures e glosa_reasons mantêm a leitura geral',
    (await valor(db, `SELECT count(*)::int FROM pg_policies WHERE tablename IN ('tuss_procedures','glosa_reasons') AND policyname = 'authenticated_select'`)) === 2)
  confere('login antigo migrado (Dono) lê o paciente que já existia', (await como(db, antigo, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 1)
  await verificarRls(db, 'antigo+mig', H)
}, { precisaAntigo: true })

await cenario('Storage: policy extra de painel citando o bucket gera aviso e fica', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await db.exec(`CREATE POLICY "painel_antiga" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'anneOdonto')`)
  const av = await rodar(db, MIGRACAO)
  confere('aviso cita a policy extra', av.some((m) => m.includes('painel_antiga')), av)
  confere('policy extra não é apagada', (await valor(db, `SELECT count(*)::int FROM pg_policies WHERE policyname = 'painel_antiga'`)) === 1)
})

console.log(`\n${ok} ok, ${falhas} falha(s)${SCHEMA_ANTIGO === null ? ' (cenários do banco antigo pulados)' : ''}`)
process.exit(falhas ? 1 : 0)
