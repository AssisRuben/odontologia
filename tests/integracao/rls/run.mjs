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
export const PLANOS = ler(path.join(REPO, 'supabase/2026-12-01-planos-admin.sql'))
export const CADASTRO = ler(path.join(REPO, 'supabase/2026-12-02-cadastro-cobranca.sql'))
export const FLUXO = ler(path.join(REPO, 'supabase/2026-12-03-fluxo-atendimento.sql'))
export const EXCLUIR = ler(path.join(REPO, 'supabase/2026-12-03-excluir-paciente.sql'))
export const DOCS = ler(path.join(REPO, 'supabase/2026-12-04-documentos-clinicos.sql'))
export const ETIQUETAS = ler(path.join(REPO, 'supabase/2026-12-04-etiquetas-consulta.sql'))
export const PORTAL = ler(path.join(REPO, 'supabase/2026-12-04-portal-paciente.sql'))
// Colunas de clinics que o usuário pode alterar (lidas do código, sem importar TS).
export const COLUNAS_EDITAVEIS = (() => {
  const txt = ler(path.join(REPO, 'src/lib/plataforma/clinica.ts'))
  const m = txt.match(/COLUNAS_CLINICA_EDITAVEIS[^=]*=\s*\[([^\]]*)\]/)
  return m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : []
})()
// Colunas liberadas só pelo SQL de 2026-12-03-fluxo-atendimento.sql (bancos que não o rodaram não têm).
export const COLUNAS_SEM_FLUXO = COLUNAS_EDITAVEIS.filter((c) => c !== 'auto_close_since')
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

await cenario('Banco novo (schema.sql atual + etapa 2 por cima, gatilho da etapa 2): cadastro, migração 2x, meu_acesso, convite, último Dono', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  // O cadastro pelo gatilho é da etapa 2 (a etapa 3 o desligou): estes cenários
  // rodam o arquivo da etapa 2 por cima para ter o gatilho que cria a clínica.
  await rodar(db, PLANOS)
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
  await rodar(db, PLANOS)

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
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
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

// ── Planos e situação (etapa 2) ───────────────────────────────
const HOJE_SP = `(now() AT TIME ZONE 'America/Sao_Paulo')::date`
const OPCIONAIS = ['convenios', 'mensagens', 'agente_ia', 'protese', 'estoque']
const MODULOS_TODOS = ['agenda', 'pacientes', 'prontuario', 'orcamentos', 'financeiro', 'convenios', 'mensagens', 'agente_ia', 'protese', 'estoque', 'relatorios', 'configuracoes']
const COLUNAS_NOVAS = ['plan_id', 'status', 'trial_ends_at', 'manual_suspension', 'grace_days', 'cancelled_at', 'delete_after', 'billing_document', 'billing_email', 'billing_method', 'asaas_customer_id', 'asaas_subscription_id']
const NAO_RLS = 'row-level security'

const novoPlano = (db, nome, campos = {}) => valor(db,
  `INSERT INTO plans (name, modules, public, active, sort_order, trial_days, max_professionals)
   VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
  [nome, campos.modules ?? [], campos.public ?? false, campos.active ?? true, campos.sort_order ?? 0, campos.trial_days ?? 14, campos.max_professionals ?? null])

await cenario('Planos e situação (banco novo + arquivo da etapa 2)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, PLANOS)

  // Cadastro sem plano público: em teste, sem plano, 14 dias.
  const dono = await novoLogin(db, 'dona.planos@exemplo.test', { name: 'Dona Planos', clinic_name: 'Clínica Planos' })
  const cl = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [dono])
  const c0 = await um(db, `SELECT status, plan_id, trial_ends_at = ${HOJE_SP} + 14 AS quatorze FROM clinics WHERE id = $1`, [cl])
  confere('sem plano público: cadastro nasce em_teste, sem plano, teste de 14 dias', c0?.status === 'em_teste' && c0.plan_id === null && c0.quatorze === true, c0)
  const ac0 = await como(db, dono, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('meu_acesso: status, somente_leitura false, plano null, todos os módulos em ordem',
    ac0?.status === 'em_teste' && ac0.somente_leitura === false && ac0.plano === null &&
    JSON.stringify(ac0.modulos_plano) === JSON.stringify(MODULOS_TODOS) && /^\d{4}-\d{2}-\d{2}$/.test(ac0.trial_ends_at), ac0)
  confere('Fundadora existe e não é pública', (await um(db, `SELECT public FROM plans WHERE name = 'Fundadora'`))?.public === false)

  // Cadastro com plano público: o ativo de menor sort_order.
  await novoPlano(db, 'Oculto', { public: false, sort_order: -5 })
  await novoPlano(db, 'Inativo', { public: true, active: false, sort_order: -2 })
  const basico = await novoPlano(db, 'Básico', { public: true, sort_order: 1, trial_days: 7, modules: ['convenios'] })
  await novoPlano(db, 'Completo', { public: true, sort_order: 2, modules: OPCIONAIS })
  const outro = await novoLogin(db, 'outro.planos@exemplo.test', { clinic_name: 'Outra Planos' })
  const c1 = await um(db, `SELECT c.status, c.plan_id, c.trial_ends_at = ${HOJE_SP} + 7 AS sete FROM clinics c JOIN clinic_users cu ON cu.clinic_id = c.id WHERE cu.user_id = $1`, [outro])
  confere('com plano público: nasce no Básico (público, ativo, menor ordem) com os dias dele', c1?.status === 'em_teste' && c1.plan_id === basico && c1.sete === true, c1)
  await esperaErro('nome de plano repetido (maiúsculas) é recusado', novoPlano(db, 'BÁSICO'), 'plans_name_uidx')

  // Plano sem estoque.
  const semEstoque = await novoPlano(db, 'Sem Estoque', { modules: ['convenios', 'mensagens', 'agente_ia', 'protese', 'modulo_inventado'] })
  const comEstoque = await novoPlano(db, 'Só Estoque', { modules: ['estoque'] })
  await db.query(`INSERT INTO inventory_items (clinic_id, name) VALUES ($1, 'Luva')`, [cl])
  await db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Planos')`, [cl])
  await db.query('UPDATE clinics SET plan_id = $2, status = $3 WHERE id = $1', [cl, semEstoque, 'ativa'])
  const dent = await convidar(db, 'dentista.planos@exemplo.test')
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name) SELECT $1, $2, id, 'Dentista' FROM clinic_roles WHERE clinic_id = $1 AND name = 'Dentista'`, [cl, dent])

  const ac1 = await como(db, dono, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('Dono, plano sem estoque: estoque none, agenda e convenios write, plano no meu_acesso',
    ac1?.permissoes.estoque === 'none' && ac1.permissoes.agenda === 'write' && ac1.permissoes.convenios === 'write' &&
    ac1.plano?.id === semEstoque && ac1.plano?.name === 'Sem Estoque', ac1)
  confere('modulos_plano: sem estoque e sem chave desconhecida', JSON.stringify(ac1?.modulos_plano) === JSON.stringify(MODULOS_TODOS.filter((m) => m !== 'estoque')), ac1?.modulos_plano)
  confere('Dono, plano sem estoque: não lê inventory_items', (await como(db, dono, () => valor(db, 'SELECT count(*)::int FROM inventory_items'))) === 0)
  const acD = await como(db, dent, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('Dentista com estoque write no cargo, plano sem estoque: none', acD?.permissoes.estoque === 'none' && acD.permissoes.prontuario === 'write', acD?.permissoes)

  await db.query('UPDATE clinics SET plan_id = $2 WHERE id = $1', [cl, comEstoque])
  confere('plano trocado para um com estoque: Dono volta a ler sem mexer em cargos', (await como(db, dono, () => valor(db, 'SELECT count(*)::int FROM inventory_items'))) === 1)
  const acD2 = await como(db, dent, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('Dentista: estoque write de volta; mensagens (fora do plano) none; essenciais seguem o cargo',
    acD2?.permissoes.estoque === 'write' && acD2.permissoes.mensagens === 'none' && acD2.permissoes.agenda === 'write' && acD2.permissoes.financeiro === 'none', acD2?.permissoes)

  // Situação.
  await db.query(`UPDATE clinics SET plan_id = NULL, status = 'suspensa' WHERE id = $1`, [cl])
  confere('suspensa: Dono lê patients', (await como(db, dono, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 1)
  await como(db, dono, () => esperaErro('suspensa: Dono não insere paciente', db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Novo')`, [cl]), NAO_RLS))
  confere('suspensa: Dono não altera paciente (0 linhas)', (await como(db, dono, () => db.query(`UPDATE patients SET name = 'X'`))).affectedRows === 0)
  const ac2 = await como(db, dono, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('suspensa: meu_acesso somente_leitura true e Dono só read', ac2?.somente_leitura === true && ac2.status === 'suspensa' && Object.values(ac2.permissoes).every((n) => n === 'read'), ac2)
  const acD3 = await como(db, dent, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('suspensa: Dentista read onde escrevia, none onde não tinha', acD3?.permissoes.prontuario === 'read' && acD3.permissoes.financeiro === 'none', acD3?.permissoes)

  const escreve = async () => {
    try {
      await como(db, dono, () => db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Teste Escrita')`, [cl]))
      return true
    } catch (e) {
      if (!String(e.message).includes(NAO_RLS)) throw e
      return false
    }
  }
  const somenteLeitura = async () => (await como(db, dono, () => valor(db, 'SELECT public.meu_acesso() AS a')))?.somente_leitura
  for (const [st, trial, rotulo, bloqueia] of [
    ['cancelada', 'NULL', 'nulo', true],
    ['atrasada', 'NULL', 'nulo', false],
    ['ativa', `${HOJE_SP} - 1`, 'ontem', false],
    ['em_teste', `${HOJE_SP} - 1`, 'ontem', true],
    ['em_teste', HOJE_SP, 'hoje', false],
    ['em_teste', 'NULL', 'nulo', false],
  ]) {
    await db.query(`UPDATE clinics SET status = $2, trial_ends_at = ${trial} WHERE id = $1`, [cl, st])
    const nome = `${st} com teste até ${rotulo}`
    confere(`${nome}: ${bloqueia ? 'somente leitura' : 'escreve'}`, (await somenteLeitura()) === bloqueia && (await escreve()) === !bloqueia)
    confere(`${nome}: clinica_bloqueada = ${bloqueia}`, (await como(db, dono, () => valor(db, 'SELECT public.clinica_bloqueada($1)', [cl]))) === bloqueia)
  }
  confere('clinica_bloqueada de clínica inexistente = false', (await valor(db, 'SELECT public.clinica_bloqueada(gen_random_uuid())')) === false)

  // Colunas de clinics.
  await db.query(`UPDATE clinics SET status = 'ativa', trial_ends_at = NULL WHERE id = $1`, [cl])
  confere('lista de colunas editáveis lida do código', COLUNAS_EDITAVEIS.length >= 5, COLUNAS_EDITAVEIS)
  const priv = (await db.query(`SELECT column_name FROM information_schema.column_privileges WHERE table_name = 'clinics' AND grantee = 'authenticated' AND privilege_type = 'UPDATE' ORDER BY 1`)).rows.map((r) => r.column_name).filter((c) => c !== 'auto_close_since')
  confere('authenticated tem UPDATE exatamente nas colunas editáveis', JSON.stringify(priv) === JSON.stringify([...COLUNAS_SEM_FLUXO].sort()), priv)
  for (const col of COLUNAS_SEM_FLUXO) {
    const r = await como(db, dono, () => db.query(`UPDATE clinics SET ${col} = ${col} WHERE id = $1`, [cl])).catch((e) => ({ erro: e.message }))
    confere(`Dono altera clinics.${col}`, r.affectedRows === 1, r)
  }
  for (const col of [...COLUNAS_NOVAS, 'agent_config']) {
    await como(db, dono, () => esperaErro(`Dono não altera clinics.${col}`, db.query(`UPDATE clinics SET ${col} = ${col} WHERE id = $1`, [cl]), 'permission denied'))
  }
  confere('Dentista (configuracoes none) segue sem alterar a clínica', (await como(db, dent, () => db.query(`UPDATE clinics SET phone = '1'`))).affectedRows === 0)

  // plans: leitura para authenticated; escrita só pelo servidor.
  confere('authenticated lê plans', (await como(db, dono, () => valor(db, 'SELECT count(*)::int FROM plans'))) >= 6)
  await como(db, dono, () => esperaErro('authenticated não insere em plans', db.query(`INSERT INTO plans (name) VALUES ('Pirata')`), 'permission denied'))
  await como(db, dono, () => esperaErro('authenticated não altera plans', db.query(`UPDATE plans SET price_cents = 1`), 'permission denied'))
  await como(db, dono, () => esperaErro('authenticated não apaga plans', db.query('DELETE FROM plans'), 'permission denied'))
  await esperaErro('anon não lê plans', (async () => { await db.exec('SET ROLE anon'); try { await db.query('SELECT * FROM plans') } finally { await db.exec('RESET ROLE') } })(), 'permission denied')

  // Limite de profissionais.
  const dois = await novoPlano(db, 'Até Dois', { max_professionals: 2 })
  await db.query('UPDATE clinics SET plan_id = $2 WHERE id = $1', [cl, dois])
  confere('clínica começa com 1 profissional', (await valor(db, 'SELECT count(*)::int FROM professionals WHERE clinic_id = $1', [cl])) === 1)
  await como(db, dono, () => db.query(`INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Segundo')`, [cl]))
  try {
    await como(db, dono, () => db.query(`INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Terceiro')`, [cl]))
    confere('terceiro profissional com limite 2 é recusado', false, 'passou')
  } catch (e) {
    confere('terceiro profissional com limite 2 é recusado (LIMITE_PROFISSIONAIS, dica com o número)', e.message.includes('LIMITE_PROFISSIONAIS') && String(e.hint).includes('até 2 dentistas'), { msg: e.message, hint: e.hint })
  }
  await db.query('UPDATE clinics SET plan_id = NULL WHERE id = $1', [cl])
  await db.query(`INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Terceiro')`, [cl])
  confere('sem limite: terceiro profissional passa', (await valor(db, 'SELECT count(*)::int FROM professionals WHERE clinic_id = $1', [cl])) === 3)

  // Despesas recorrentes.
  await db.query(`INSERT INTO expense_recurrences (clinic_id, description, amount, day_of_month, start_month) VALUES ($1, 'Aluguel', 100, 5, date_trunc('month', ${HOJE_SP})::date)`, [cl])
  await db.query(`UPDATE clinics SET status = 'suspensa' WHERE id = $1`, [cl])
  confere('suspensa: generate_recurring_expenses não gera', (await valor(db, 'SELECT public.generate_recurring_expenses($1)', [cl])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM expenses WHERE clinic_id = $1', [cl])) === 0)
  await db.query(`UPDATE clinics SET status = 'ativa' WHERE id = $1`, [cl])
  confere('ativa: generate_recurring_expenses gera os meses', (await valor(db, 'SELECT public.generate_recurring_expenses($1)', [cl])) === 6)
})

// ── Suporte e Admin da plataforma (etapa 2) ───────────────────
const TABELAS_PLATAFORMA = ['platform_admins', 'support_sessions', 'admin_audit_log', 'clinic_events']

async function verificarSuporte(db) {
  // Admin: login sem clínica (admin_plataforma = 'true'), cadastrado em platform_admins pelo servidor.
  const nClin0 = await valor(db, 'SELECT count(*)::int FROM clinics')
  const admin = await novoLogin(db, 'admin.plataforma@exemplo.test', { name: 'Admin Plataforma', clinic_name: 'Não Deve Existir', admin_plataforma: 'true' })
  confere('login com admin_plataforma = true não ganha clínica, profissional nem vínculo',
    (await valor(db, 'SELECT count(*)::int FROM clinics')) === nClin0 &&
    (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [admin])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [admin])) === 0)
  confere('login com admin_plataforma não grava clinic_events', (await valor(db, 'SELECT count(*)::int FROM clinic_events WHERE quem_user_id = $1', [admin])) === 0)
  await db.query(`INSERT INTO platform_admins (user_id, name) VALUES ($1, 'Admin Plataforma')`, [admin])

  // Clínicas A e B (cadastros normais).
  const donoA = await novoLogin(db, 'dono.a.suporte@exemplo.test', { name: 'Dono A', clinic_name: 'Clínica A Suporte' })
  const donoB = await novoLogin(db, 'dono.b.suporte@exemplo.test', { name: 'Dono B', clinic_name: 'Clínica B Suporte' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoB])
  await db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente A')`, [clA])
  await db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente B')`, [clB])

  // Cadastro grava o evento 'cadastro'.
  const ev = (await db.query(`SELECT tipo, quem_user_id, quem_nome, detalhe FROM clinic_events WHERE clinic_id = $1`, [clB])).rows
  confere('cadastro grava um clinic_events cadastro (quem = login, nome, detalhe {})',
    ev.length === 1 && ev[0].tipo === 'cadastro' && ev[0].quem_user_id === donoB && ev[0].quem_nome === 'Dono B' && JSON.stringify(ev[0].detalhe) === '{}', ev)

  // Sem sessão: admin não lê nada.
  confere('admin sem sessão: sem clínica e meu_acesso null',
    (await como(db, admin, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 0 &&
    (await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a'))) === null)
  confere('sessao_suporte() sem sessão = null', (await como(db, admin, () => valor(db, 'SELECT public.sessao_suporte()'))) === null)

  // Sessão ativa em B.
  const sess = await valor(db, 'INSERT INTO support_sessions (admin_user_id, clinic_id) VALUES ($1, $2) RETURNING id', [admin, clB])
  const exp = await um(db, `SELECT expires_at, expires_at - started_at = interval '2 hours' AS duas FROM support_sessions WHERE id = $1`, [sess])
  confere('sessão de suporte dura 2 h por padrão', exp?.duas === true, exp)
  confere('sessao_suporte() = clínica B', (await como(db, admin, () => valor(db, 'SELECT public.sessao_suporte()'))) === clB)
  const nomes = (await como(db, admin, () => db.query('SELECT name FROM patients ORDER BY name'))).rows.map((r) => r.name)
  confere('admin em suporte lê patients de B (só de B)', JSON.stringify(nomes) === JSON.stringify(['Paciente B']), nomes)
  await como(db, admin, () => db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente do Suporte')`, [clB]))
  confere('admin em suporte escreve em B', (await valor(db, `SELECT count(*)::int FROM patients WHERE clinic_id = $1 AND name = 'Paciente do Suporte'`, [clB])) === 1)
  await como(db, admin, () => esperaErro('admin em suporte não escreve em A', db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Invasor')`, [clA]), NAO_RLS))
  const acS = await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('meu_acesso em suporte: clínica B, Suporte, is_owner, ativo, sem profissional, suporte.expires_at',
    acS?.clinic_id === clB && acS.clinic_name === 'Clínica B Suporte' && acS.role_name === 'Suporte' && acS.is_owner === true &&
    acS.active === true && acS.professional_id === null && acS.suporte !== null && typeof acS.suporte?.expires_at === 'string' &&
    Object.values(acS.permissoes).every((n) => n === 'write') && acS.status === 'em_teste' && acS.somente_leitura === false &&
    'plano' in acS && Array.isArray(acS.modulos_plano), acS)
  confere('user_clinic_ids() em suporte = só B', (await como(db, admin, () => valor(db, 'SELECT array_agg(x)::text FROM public.user_clinic_ids() x'))) === `{${clB}}`)
  confere('Dono B sem sessão: meu_acesso.suporte = null (chave presente)', await como(db, donoB, async () => {
    const a = await valor(db, 'SELECT public.meu_acesso() AS a')
    return a && 'suporte' in a && a.suporte === null && a.role_name === 'Dono'
  }))

  // Plano: módulo fora do plano é none também em suporte.
  const soConv = await novoPlano(db, 'Só Convênios Suporte', { modules: ['convenios'] })
  await db.query(`INSERT INTO inventory_items (clinic_id, name) VALUES ($1, 'Luva B')`, [clB])
  await db.query('UPDATE clinics SET plan_id = $2 WHERE id = $1', [clB, soConv])
  confere('suporte segue o plano: estoque fora do plano = none, não lê inventory_items',
    (await como(db, admin, () => valor(db, `SELECT public.nivel_efetivo($1, 'estoque')`, [clB]))) === 'none' &&
    (await como(db, admin, () => valor(db, 'SELECT count(*)::int FROM inventory_items'))) === 0)
  await db.query('UPDATE clinics SET plan_id = NULL WHERE id = $1', [clB])

  // B suspensa: lê e não escreve.
  await db.query(`UPDATE clinics SET status = 'suspensa' WHERE id = $1`, [clB])
  confere('B suspensa: admin em suporte lê', (await como(db, admin, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 2)
  await como(db, admin, () => esperaErro('B suspensa: admin em suporte não insere', db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Bloqueado')`, [clB]), NAO_RLS))
  confere('B suspensa: admin em suporte não altera (0 linhas)', (await como(db, admin, () => db.query(`UPDATE patients SET name = 'X'`))).affectedRows === 0)
  const acSusp = await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('B suspensa: meu_acesso em suporte somente_leitura, tudo read', acSusp?.somente_leitura === true && Object.values(acSusp.permissoes).every((n) => n === 'read'), acSusp)
  await db.query(`UPDATE clinics SET status = 'ativa' WHERE id = $1`, [clB])

  // Sessão encerrada ou vencida: nada de B.
  await db.query('UPDATE support_sessions SET ended_at = now() WHERE id = $1', [sess])
  confere('sessão encerrada (ended_at): admin não lê B', (await como(db, admin, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 0 &&
    (await como(db, admin, () => valor(db, 'SELECT public.sessao_suporte()'))) === null &&
    (await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a'))) === null)
  await db.query(`INSERT INTO support_sessions (admin_user_id, clinic_id, started_at, expires_at) VALUES ($1, $2, now() - interval '3 hours', now() - interval '1 hour')`, [admin, clB])
  confere('sessão vencida (expires_at no passado): admin não lê B', (await como(db, admin, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 0 &&
    (await como(db, admin, () => valor(db, `SELECT public.nivel_efetivo($1, 'pacientes')`, [clB]))) === 'none')

  // Admin que também é Dono de A.
  const ownerA = await valor(db, `SELECT id FROM clinic_roles WHERE clinic_id = $1 AND is_owner`, [clA])
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name) VALUES ($1, $2, $3, 'Admin Plataforma')`, [clA, admin, ownerA])
  confere('admin Dono de A sem sessão lê A', (await como(db, admin, () => valor(db, 'SELECT array_agg(name)::text FROM patients'))) === '{"Paciente A"}')
  await db.query('INSERT INTO support_sessions (admin_user_id, clinic_id) VALUES ($1, $2)', [admin, clB])
  const nomes2 = (await como(db, admin, () => db.query('SELECT name FROM patients ORDER BY name'))).rows.map((r) => r.name)
  confere('admin Dono de A com sessão em B não lê A (só B)', !nomes2.includes('Paciente A') && nomes2.includes('Paciente B'), nomes2)
  confere('admin Dono de A com sessão em B: nivel_efetivo em A = none', (await como(db, admin, () => valor(db, `SELECT public.nivel_efetivo($1, 'pacientes')`, [clA]))) === 'none')
  await como(db, admin, () => esperaErro('admin Dono de A com sessão em B não escreve em A', db.query(`INSERT INTO patients (clinic_id, name) VALUES ($1, 'Pela A')`, [clA]), NAO_RLS))
  confere('meu_acesso com sessão em B mostra B (Suporte), não A', (await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a')))?.clinic_id === clB)
  // Duas sessões abertas: vale a mais recente.
  await db.query(`INSERT INTO support_sessions (admin_user_id, clinic_id, started_at) VALUES ($1, $2, now() - interval '10 minutes')`, [admin, clA])
  confere('duas sessões abertas: sessao_suporte() = a mais recente', (await como(db, admin, () => valor(db, 'SELECT public.sessao_suporte()'))) === clB)
  await db.query('UPDATE support_sessions SET ended_at = now() WHERE admin_user_id = $1', [admin])
  confere('sem sessão volta a A', (await como(db, admin, () => valor(db, 'SELECT array_agg(name)::text FROM patients'))) === '{"Paciente A"}' &&
    (await como(db, admin, () => valor(db, 'SELECT public.meu_acesso() AS a')))?.clinic_id === clA)
  // Fora de platform_admins, uma sessão aberta não vale.
  await db.query('INSERT INTO support_sessions (admin_user_id, clinic_id) VALUES ($1, $2)', [donoA, clB])
  confere('sessão de quem não está em platform_admins não vale', (await como(db, donoA, () => valor(db, 'SELECT public.sessao_suporte()'))) === null &&
    (await como(db, donoA, () => valor(db, 'SELECT array_agg(name)::text FROM patients'))) === '{"Paciente A"}')

  // Tabelas da plataforma: só o servidor.
  for (const t of TABELAS_PLATAFORMA) {
    await como(db, donoA, () => esperaErro(`usuário comum não lê ${t}`, db.query(`SELECT * FROM ${t}`), 'permission denied'))
    await como(db, admin, () => esperaErro(`admin (pelo navegador) também não lê ${t}`, db.query(`SELECT * FROM ${t}`), 'permission denied'))
    await esperaErro(`anon não lê ${t}`, (async () => { await db.exec('SET ROLE anon'); try { await db.query(`SELECT * FROM ${t}`) } finally { await db.exec('RESET ROLE') } })(), 'permission denied')
    const rls = await um(db, `SELECT c.relrowsecurity AS rls, (SELECT count(*)::int FROM pg_policies p WHERE p.tablename = c.relname) AS n FROM pg_class c WHERE c.relname = $1 AND c.relnamespace = 'public'::regnamespace`, [t])
    confere(`${t}: RLS ligada e sem policy`, rls?.rls === true && rls.n === 0, rls)
  }
  await como(db, donoA, () => esperaErro('usuário comum não insere em support_sessions', db.query('INSERT INTO support_sessions (admin_user_id, clinic_id) VALUES ($1, $2)', [donoA, clB]), 'permission denied'))
  confere('sou_admin_plataforma() falso para usuário comum', (await como(db, donoA, () => valor(db, 'SELECT public.sou_admin_plataforma()'))) === false)
  confere('sou_admin_plataforma() verdadeiro para o admin', (await como(db, admin, () => valor(db, 'SELECT public.sou_admin_plataforma()'))) === true)
  await esperaErro('anon não chama sou_admin_plataforma', (async () => { await db.exec('SET ROLE anon'); try { await db.query('SELECT public.sou_admin_plataforma()') } finally { await db.exec('RESET ROLE') } })(), 'permission denied')

  // Excluir a clínica apaga sessões e eventos dela.
  await db.query('DELETE FROM clinics WHERE id = $1', [clB])
  confere('excluir a clínica apaga sessões e eventos dela',
    (await valor(db, 'SELECT count(*)::int FROM support_sessions WHERE clinic_id = $1', [clB])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_events WHERE clinic_id = $1', [clB])) === 0)
}

await cenario('Suporte e admin (banco novo + arquivo da etapa 2)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, PLANOS)
  await verificarSuporte(db)
})

await cenario('Suporte e admin (banco novo + cargos 2x + etapa 2 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, MIGRACAO)
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
  await verificarSuporte(db)
})

await cenario('Suporte e admin (banco antigo + cargos + etapa 2 2x)', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
  await verificarSuporte(db)
}, { precisaAntigo: true })

await cenario('Banco antigo (OLD_REF) + cargos + planos 2x: clínicas existentes viram Fundadora ativa', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  await novoLogin(db, 'a.planos@exemplo.test', { clinic_name: 'Clínica A' })
  await novoLogin(db, 'b.planos@exemplo.test', { clinic_name: 'Clínica B' })
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  const fund = await um(db, `SELECT id, public, active, price_cents, max_professionals, trial_days, modules FROM plans WHERE name = 'Fundadora'`)
  confere('Fundadora criada com os valores combinados',
    fund?.public === false && fund.active === true && fund.price_cents === 0 && fund.max_professionals === null && fund.trial_days === 0 &&
    JSON.stringify(fund.modules) === JSON.stringify(OPCIONAIS), fund)
  const cls = (await db.query('SELECT id, status, plan_id, trial_ends_at FROM clinics ORDER BY id')).rows
  confere('clínicas existentes: ativa + Fundadora', cls.length === 2 && cls.every((c) => c.status === 'ativa' && c.plan_id === fund.id && c.trial_ends_at === null), cls)
  const priv = (await db.query(`SELECT column_name FROM information_schema.column_privileges WHERE table_name = 'clinics' AND grantee = 'authenticated' AND privilege_type = 'UPDATE' ORDER BY 1`)).rows.map((r) => r.column_name).filter((c) => c !== 'auto_close_since')
  confere('migração: authenticated tem UPDATE só nas colunas editáveis', JSON.stringify(priv) === JSON.stringify([...COLUNAS_SEM_FLUXO].sort()), priv)
  const donoA = await valor(db, `SELECT id FROM auth.users WHERE email = 'a.planos@exemplo.test'`)
  await como(db, donoA, () => esperaErro('migração: Dono não altera clinics.status', db.query(`UPDATE clinics SET status = 'ativa'`), 'permission denied'))
  confere('migração: Dono altera clinics.phone', (await como(db, donoA, () => db.query(`UPDATE clinics SET phone = '1'`))).affectedRows === 1)

  // Situação mudada depois (Admin) não volta na segunda execução.
  await db.query(`UPDATE clinics SET status = 'suspensa' WHERE id = $1`, [cls[0].id])
  const antes = JSON.stringify((await db.query('SELECT * FROM clinics ORDER BY id')).rows)
  const planosAntes = JSON.stringify((await db.query('SELECT * FROM plans ORDER BY id')).rows)
  await rodar(db, PLANOS)
  confere('segunda execução não muda clínicas', JSON.stringify((await db.query('SELECT * FROM clinics ORDER BY id')).rows) === antes)
  confere('segunda execução não muda planos (uma Fundadora só)', JSON.stringify((await db.query('SELECT * FROM plans ORDER BY id')).rows) === planosAntes &&
    (await valor(db, `SELECT count(*)::int FROM plans WHERE lower(name) = 'fundadora'`)) === 1)

  const c = await novoLogin(db, 'c.planos@exemplo.test', { clinic_name: 'Clínica C' })
  const cc = await um(db, `SELECT c.status, c.plan_id, c.trial_ends_at = ${HOJE_SP} + 14 AS quatorze FROM clinics c JOIN clinic_users cu ON cu.clinic_id = c.id WHERE cu.user_id = $1`, [c])
  confere('cadastro depois da migração nasce em_teste (Fundadora não é pública)', cc?.status === 'em_teste' && cc.plan_id === null && cc.quatorze === true, cc)
  await rodar(db, PLANOS)
  confere('terceira execução não pega a clínica nova', (await um(db, 'SELECT c.status FROM clinics c JOIN clinic_users cu ON cu.clinic_id = c.id WHERE cu.user_id = $1', [c]))?.status === 'em_teste')
  const acC = await como(db, c, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('meu_acesso do cadastro novo traz situação', acC?.status === 'em_teste' && acC.somente_leitura === false && acC.plano === null, acC)
  const b = await valor(db, `SELECT cu.user_id FROM clinic_users cu JOIN clinics c ON c.id = cu.clinic_id WHERE c.name = 'Clínica B'`)
  const acB = await como(db, b, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('meu_acesso de clínica Fundadora: plano Fundadora e todos os módulos', acB?.plano?.name === 'Fundadora' && acB.modulos_plano.length === 12, acB)
}, { precisaAntigo: true })

// ── Cadastro e cobrança (etapa 3) ─────────────────────────────
// Desde a etapa 3 o gatilho não cria clínica: o cadastro é a rota /api/public/cadastro,
// que cria o login e chama criar_clinica_cadastro com a service role.
const CPF = '52998224725'
const TABELAS_COBRANCA = ['subscription_payments', 'subscription_events', 'signup_attempts']
const CHAMA_CADASTRO = 'SELECT public.criar_clinica_cadastro($1, $2, $3, $4, $5, $6, $7, $8, $9)'

async function comPapel(db, papel, fn) {
  await db.exec(`SET ROLE ${papel}`)
  try { return await fn() } finally { await db.exec('RESET ROLE') }
}

// Plano público e ativo para os cadastros sem plano escolhido (criado na primeira vez).
async function planoPublico(db) {
  return (await valor(db, `SELECT id FROM plans WHERE name = 'Público Cadastro'`)) ??
    novoPlano(db, 'Público Cadastro', { public: true, trial_days: 14, modules: OPCIONAIS })
}

// Como a rota de cadastro: login (com name/clinic_name, que o gatilho ignora) e depois
// criar_clinica_cadastro com a service role. Devolve { uid, clinic }.
async function cadastrar(db, email, campos = {}) {
  const nome = campos.nome ?? 'Dona Cadastro'
  const clinica = campos.clinica ?? 'Clínica Cadastro'
  const uid = await novoLogin(db, email, { name: nome, clinic_name: clinica })
  const plano = campos.plano ?? await planoPublico(db)
  const clinic = await comPapel(db, 'service_role', () => valor(db, CHAMA_CADASTRO,
    [uid, nome, email, clinica, 'documento' in campos ? campos.documento : CPF, campos.telefone ?? '11999990000',
      campos.endereco ?? 'Rua Inventada, 100', plano, campos.forma ?? 'pix_boleto']))
  return { uid, clinic }
}

// novoLogin para verificarRls depois da etapa 3: o Dono nasce pela função do cadastro.
async function novoLoginEtapa3(db, email, meta = {}) {
  const { uid } = await cadastrar(db, email, { nome: meta.name, clinica: meta.clinic_name })
  return uid
}

async function verificarCadastro(db) {
  // Login novo com name/clinic_name: o gatilho não cria nada.
  const nClin0 = await valor(db, 'SELECT count(*)::int FROM clinics')
  const solto = await novoLogin(db, 'solto.cadastro@exemplo.com', { name: 'Solto', clinic_name: 'Não Deve Existir' })
  confere('login novo (name/clinic_name) não cria clínica, profissional, vínculo nem evento',
    (await valor(db, 'SELECT count(*)::int FROM clinics')) === nClin0 &&
    (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [solto])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [solto])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM clinic_events WHERE quem_user_id = $1', [solto])) === 0)

  // Cadastro com plano público.
  const plano = await novoPlano(db, 'Plano Cadastro', { public: true, trial_days: 10, modules: ['convenios'] })
  const { uid: dona, clinic: cl } = await cadastrar(db, 'Dona.Cadastro@Exemplo.com', { nome: 'Dona Cadastro', clinica: 'Clínica Cadastro', plano, forma: 'cartao' })
  const c = await um(db, `SELECT name, status, signup_pending, plan_id, trial_ends_at = ${HOJE_SP} + 10 AS dez, billing_document, billing_email,
    billing_method, phone, address, cnpj, cancel_at FROM clinics WHERE id = $1`, [cl])
  confere('cadastro: em_teste, signup_pending, plano, teste = hoje SP + trial_days',
    c?.name === 'Clínica Cadastro' && c.status === 'em_teste' && c.signup_pending === true && c.plan_id === plano && c.dez === true && c.cancel_at === null, c)
  confere('cadastro: dados de cobrança, telefone e endereço; e-mail em minúsculas; CPF não vai para cnpj',
    c?.billing_document === CPF && c.billing_email === 'dona.cadastro@exemplo.com' && c.billing_method === 'cartao' &&
    c.phone === '11999990000' && c.address === 'Rua Inventada, 100' && c.cnpj === null, c)
  confere('cadastro: três cargos', (await valor(db, 'SELECT count(*)::int FROM clinic_roles WHERE clinic_id = $1', [cl])) === 3)
  const vin = await um(db, `SELECT cu.name, r.is_owner, p.user_id = cu.user_id AS mesmo_prof, p.name AS prof FROM clinic_users cu
    JOIN clinic_roles r ON r.id = cu.role_id JOIN professionals p ON p.id = cu.professional_id WHERE cu.user_id = $1 AND cu.clinic_id = $2`, [dona, cl])
  confere('cadastro: Dono ligado ao profissional criado, com o nome', vin?.is_owner === true && vin.mesmo_prof === true && vin.name === 'Dona Cadastro' && vin.prof === 'Dona Cadastro', vin)
  confere('cadastro: modelos de mensagem semeados', (await valor(db, 'SELECT count(*)::int FROM message_settings WHERE clinic_id = $1', [cl])) > 0)
  const ac = await como(db, dona, () => valor(db, 'SELECT public.meu_acesso() AS a'))
  confere('cadastro: meu_acesso do Dono, em teste, escreve', ac?.is_owner === true && ac.clinic_id === cl && ac.status === 'em_teste' && ac.somente_leitura === false, ac)
  const ev = (await db.query('SELECT tipo, quem_user_id, quem_nome, detalhe FROM clinic_events WHERE clinic_id = $1', [cl])).rows
  confere('cadastro: evento cadastro com plano, forma e semTeste false',
    ev.length === 1 && ev[0].tipo === 'cadastro' && ev[0].quem_user_id === dona && ev[0].quem_nome === 'Dona Cadastro' &&
    JSON.stringify(ev[0].detalhe) === JSON.stringify({ forma: 'cartao', plano: 'Plano Cadastro', semTeste: false }), ev)
  confere('cadastro: evento não leva o documento', !JSON.stringify(ev).includes(CPF))

  // Mesmo documento: sem teste.
  const { clinic: cl2 } = await cadastrar(db, 'segunda.cadastro@exemplo.com', { clinica: 'Segunda Cadastro', plano })
  confere('mesmo documento: teste até hoje SP (sem teste)', (await valor(db, `SELECT trial_ends_at = ${HOJE_SP} FROM clinics WHERE id = $1`, [cl2])) === true)
  const ev2 = await valor(db, `SELECT detalhe FROM clinic_events WHERE clinic_id = $1 AND tipo = 'cadastro'`, [cl2])
  confere('mesmo documento: evento com semTeste true', ev2?.semTeste === true && ev2.forma === 'pix_boleto', ev2)

  // CNPJ (14 dígitos) também vai para clinics.cnpj.
  const { clinic: cl3 } = await cadastrar(db, 'cnpj.cadastro@exemplo.com', { documento: '11222333000181', plano })
  const c3 = await um(db, `SELECT cnpj, billing_document, trial_ends_at = ${HOJE_SP} + 10 AS dez FROM clinics WHERE id = $1`, [cl3])
  confere('CNPJ novo: cnpj preenchido e teste completo', c3?.cnpj === '11222333000181' && c3.billing_document === '11222333000181' && c3.dez === true, c3)

  // Plano inválido e forma inválida: nada criado.
  const oculto = await novoPlano(db, 'Oculto Cadastro', { public: false })
  const inativo = await novoPlano(db, 'Inativo Cadastro', { public: true, active: false })
  for (const [rotulo, p, forma, erro, documento = CPF] of [
    ['plano-nao-publico', oculto, 'pix_boleto', 'PLANO_INVALIDO'],
    ['plano-inativo', inativo, 'pix_boleto', 'PLANO_INVALIDO'],
    ['plano-inexistente', '00000000-0000-4000-8000-000000000000', 'pix_boleto', 'PLANO_INVALIDO'],
    ['forma-invalida', plano, 'dinheiro', 'FORMA_INVALIDA'],
    ['documento-formatado', plano, 'pix_boleto', 'DOCUMENTO_INVALIDO', '529.982.247-25'],
    ['documento-vazio', plano, 'pix_boleto', 'DOCUMENTO_INVALIDO', ''],
    ['documento-nulo', plano, 'pix_boleto', 'DOCUMENTO_INVALIDO', null],
    ['documento-12-digitos', plano, 'pix_boleto', 'DOCUMENTO_INVALIDO', '529982247250'],
  ]) {
    const antes = await valor(db, 'SELECT count(*)::int FROM clinics')
    const email = `${rotulo}.cadastro@exemplo.com`
    await esperaErro(`${rotulo}: ${erro}`, cadastrar(db, email, { plano: p, forma, documento }), erro)
    const u = await valor(db, 'SELECT id FROM auth.users WHERE email = $1', [email])
    confere(`${rotulo}: nada criado`, (await valor(db, 'SELECT count(*)::int FROM clinics')) === antes &&
      (await valor(db, 'SELECT count(*)::int FROM clinic_users WHERE user_id = $1', [u])) === 0 &&
      (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [u])) === 0)
  }

  // Login que já tem vínculo: JA_CADASTRADO, nada criado.
  const args = [dona, 'X', 'x.cadastro@exemplo.com', 'X', CPF, null, null, plano, 'pix_boleto']
  const antesJa = await valor(db, 'SELECT count(*)::int FROM clinics')
  await esperaErro('login que já tem vínculo: JA_CADASTRADO', comPapel(db, 'service_role', () => db.query(CHAMA_CADASTRO, args)), 'JA_CADASTRADO')
  confere('login que já tem vínculo: nada criado', (await valor(db, 'SELECT count(*)::int FROM clinics')) === antesJa &&
    (await valor(db, 'SELECT count(*)::int FROM professionals WHERE user_id = $1', [dona])) === 1)

  // Quem executa criar_clinica_cadastro.
  await como(db, dona, () => esperaErro('authenticated não executa criar_clinica_cadastro', db.query(CHAMA_CADASTRO, args), 'permission denied'))
  await esperaErro('anon não executa criar_clinica_cadastro', comPapel(db, 'anon', () => db.query(CHAMA_CADASTRO, args)), 'permission denied')

  // Colunas novas de clinics: só o servidor.
  for (const col of ['signup_pending', 'cancel_at']) {
    await como(db, dona, () => esperaErro(`Dono não altera clinics.${col}`, db.query(`UPDATE clinics SET ${col} = ${col} WHERE id = $1`, [cl]), 'permission denied'))
  }
  confere('Dono segue alterando clinics.phone', (await como(db, dona, () => db.query(`UPDATE clinics SET phone = '1' WHERE id = $1`, [cl]))).affectedRows === 1)
  const priv = (await db.query(`SELECT column_name FROM information_schema.column_privileges WHERE table_name = 'clinics' AND grantee = 'authenticated' AND privilege_type = 'UPDATE' ORDER BY 1`)).rows.map((r) => r.column_name).filter((c) => c !== 'auto_close_since')
  confere('authenticated tem UPDATE exatamente nas colunas editáveis', JSON.stringify(priv) === JSON.stringify([...COLUNAS_SEM_FLUXO].sort()), priv)

  // Tabelas da cobrança: só o servidor.
  for (const t of TABELAS_COBRANCA) {
    await como(db, dona, () => esperaErro(`authenticated não lê ${t}`, db.query(`SELECT * FROM ${t}`), 'permission denied'))
    await como(db, dona, () => esperaErro(`authenticated não apaga ${t}`, db.query(`DELETE FROM ${t}`), 'permission denied'))
    await esperaErro(`anon não lê ${t}`, comPapel(db, 'anon', () => db.query(`SELECT * FROM ${t}`)), 'permission denied')
    const rls = await um(db, `SELECT c.relrowsecurity AS rls, (SELECT count(*)::int FROM pg_policies p WHERE p.tablename = c.relname) AS n FROM pg_class c WHERE c.relname = $1 AND c.relnamespace = 'public'::regnamespace`, [t])
    confere(`${t}: RLS ligada e sem policy`, rls?.rls === true && rls.n === 0, rls)
  }
  await como(db, dona, () => esperaErro('authenticated não insere em signup_attempts', db.query(`INSERT INTO signup_attempts (ip_hash, email) VALUES ('h', 'x.cadastro@exemplo.com')`), 'permission denied'))
  await como(db, dona, () => esperaErro('authenticated não insere em subscription_payments', db.query(`INSERT INTO subscription_payments (clinic_id, asaas_payment_id, due_date, value_cents, status) VALUES ($1, 'pay_x', ${HOJE_SP}, 1, 'RECEIVED')`, [cl]), 'permission denied'))
  await como(db, dona, () => esperaErro('authenticated não insere em subscription_events', db.query(`INSERT INTO subscription_events (asaas_event_id, event) VALUES ('evt_x', 'PAYMENT_RECEIVED')`), 'permission denied'))

  // Unicidades e exclusão da clínica.
  await db.query(`UPDATE clinics SET asaas_subscription_id = 'sub_teste_1' WHERE id = $1`, [cl])
  await esperaErro('assinatura do Asaas não se repete entre clínicas', db.query(`UPDATE clinics SET asaas_subscription_id = 'sub_teste_1' WHERE id = $1`, [cl2]), 'clinics_asaas_subscription_uidx')
  await db.query(`INSERT INTO subscription_payments (clinic_id, asaas_payment_id, due_date, value_cents, status) VALUES ($1, 'pay_1', ${HOJE_SP}, 9900, 'PENDING')`, [cl])
  await esperaErro('cobrança repetida na mesma clínica é recusada', db.query(`INSERT INTO subscription_payments (clinic_id, asaas_payment_id, due_date, value_cents, status) VALUES ($1, 'pay_1', ${HOJE_SP}, 9900, 'PENDING')`, [cl]), 'duplicate key')
  await db.query(`INSERT INTO subscription_events (asaas_event_id, clinic_id, event, payload) VALUES ('evt_1', $1, 'PAYMENT_CREATED', '{}')`, [cl])
  await esperaErro('evento do Asaas repetido é recusado', db.query(`INSERT INTO subscription_events (asaas_event_id, event, payload) VALUES ('evt_1', 'PAYMENT_CREATED', '{}')`), 'duplicate key')
  await db.query('DELETE FROM clinics WHERE id = $1', [cl])
  confere('excluir a clínica apaga as cobranças e mantém os eventos (sem clínica)',
    (await valor(db, 'SELECT count(*)::int FROM subscription_payments WHERE clinic_id = $1', [cl])) === 0 &&
    (await valor(db, `SELECT clinic_id IS NULL FROM subscription_events WHERE asaas_event_id = 'evt_1'`)) === true)
}

await cenario('Cadastro e cobrança (banco novo: schema.sql + arquivo da etapa 3 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, CADASTRO)
  await rodar(db, CADASTRO)
  await verificarCadastro(db)
})

await cenario('Cadastro e cobrança (banco novo + etapas 1, 2 e 3, cada uma 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, MIGRACAO)
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
  await rodar(db, CADASTRO)
  await rodar(db, CADASTRO)
  await verificarCadastro(db)
})

await cenario('Cadastro e cobrança (banco antigo + etapa 1 + etapa 2 + etapa 3 2x)', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  await novoLogin(db, 'antiga.cadastro@exemplo.com', { clinic_name: 'Clínica Antiga' })
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, CADASTRO)
  await rodar(db, CADASTRO)
  const ant = await um(db, `SELECT status, signup_pending, cancel_at FROM clinics WHERE name = 'Clínica Antiga'`)
  confere('clínica que já existia: ativa, signup_pending false, sem cancel_at', ant?.status === 'ativa' && ant.signup_pending === false && ant.cancel_at === null, ant)
  await verificarCadastro(db)
}, { precisaAntigo: true })

// ── RLS por módulo e nível (verificações em rls.mjs) ─────────
const { verificarRls } = await import('./rls.mjs')
const H = { confere, esperaErro, novoLogin, convidar, como, um, valor }
const H3 = { ...H, novoLogin: novoLoginEtapa3 }

await cenario('RLS: banco novo (schema.sql atual)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, PLANOS)
  await verificarRls(db, 'novo', H)
})

await cenario('Fechar o dia: depois da etapa 2, o arquivo da entrega (2x) devolve ao Dono o UPDATE de auto_close_since', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, PLANOS)
  const dono = await novoLogin(db, 'dona.fluxo@exemplo.test', { name: 'Dona Fluxo', clinic_name: 'Clínica Fluxo' })
  const cl = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [dono])
  const altera = (v) => como(db, dono, () => db.query(`UPDATE clinics SET auto_close_since = ${v} WHERE id = $1`, [cl])).catch((e) => ({ erro: e.message }))
  const antes = await altera('now()')
  confere('só com a etapa 2: Dono não altera auto_close_since', antes.erro !== undefined || antes.affectedRows === 0, antes)
  await rodar(db, FLUXO)
  await rodar(db, FLUXO)
  const liga = await altera('now()')
  confere('com o arquivo da entrega 2x: Dono liga o fechamento', liga.affectedRows === 1, liga)
  const desliga = await altera('NULL')
  confere('com o arquivo da entrega 2x: Dono desliga o fechamento', desliga.affectedRows === 1, desliga)
  await altera(`'2000-01-01'`)
  confere('data passada ao ligar: servidor carimba agora', await valor(db, `SELECT auto_close_since > now() - interval '1 minute' FROM clinics WHERE id = $1`, [cl]) === true)
  await db.query(`UPDATE clinics SET messaging_config = '{"timezone":"Lugar/Nenhum"}'::jsonb WHERE id = $1`, [cl])
  const exec = await db.query('SELECT public.fechar_dia_atendimentos()').then(() => 'ok').catch((e) => e.message)
  confere('fuso inválido não derruba o fechamento', exec === 'ok', exec)
})

await cenario('RLS: banco novo (schema.sql atual, Donos pelo cadastro da etapa 3)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await verificarRls(db, 'novo-etapa3', H3)
})

await cenario('RLS: banco novo + etapas 1, 2 e 3 (Donos pelo cadastro da etapa 3)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, CADASTRO)
  await verificarRls(db, 'mig-etapa3', H3)
})

await cenario('RLS: banco novo + arquivo da migração 2x', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, MIGRACAO)
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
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
  await rodar(db, PLANOS)
  await rodar(db, PLANOS)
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

await cenario('Excluir paciente sem histórico (banco novo + arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, EXCLUIR)
  await rodar(db, EXCLUIR)
  const donoA = await novoLoginEtapa3(db, 'exc-dono-a@exemplo.test', { name: 'Dono A', clinic_name: 'Clínica A' })
  const donoB = await novoLoginEtapa3(db, 'exc-dono-b@exemplo.test', { name: 'Dono B', clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const vinc = async (email, cargo, permissoes) => {
    const uid = await convidar(db, email)
    if (permissoes) await db.query(`INSERT INTO clinic_roles (clinic_id, name, permissions) VALUES ($1, $2, $3)`, [clA, cargo, JSON.stringify(permissoes)])
    await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name, active) SELECT $1, $2, id, $3, true FROM clinic_roles WHERE clinic_id = $1 AND name = $3`, [clA, uid, cargo])
    return uid
  }
  const recep = await vinc('exc-recep@exemplo.test', 'Recepcionista')
  const estoq = await vinc('exc-estoq@exemplo.test', 'Só estoque', { estoque: 'read' })
  const prof = await valor(db, 'SELECT id FROM professionals WHERE clinic_id = $1 LIMIT 1', [clA])
  const paciente = (nome) => valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, $2) RETURNING id`, [clA, nome])
  const excluir = (uid, id) => como(db, uid, () => valor(db, 'SELECT public.excluir_paciente($1)', [id]))
  const existe = async (id) => (await valor(db, 'SELECT count(*)::int FROM patients WHERE id = $1', [id])) === 1

  const vazio = await paciente('Vazio')
  const r1 = await excluir(recep, vazio)
  confere('Recepcionista exclui paciente sem nada registrado', r1?.ok === true && !(await existe(vazio)), r1)

  const comEvol = await paciente('Com evolução')
  await db.query('INSERT INTO evolutions (clinic_id, patient_id) VALUES ($1, $2)', [clA, comEvol])
  const r2 = await excluir(recep, comEvol)
  confere('evolução (que a Recepcionista não vê) impede a exclusão', r2?.ok === false && r2.motivo === 'tem_historico' && JSON.stringify(r2.tabelas) === '["evolutions"]' && await existe(comEvol), r2)

  const comConsulta = await paciente('Com consulta e pagamento')
  await db.query(`INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time) VALUES ($1, $2, $3, now(), now() + interval '1 hour')`, [clA, comConsulta, prof])
  await db.query('INSERT INTO payments (clinic_id, patient_id, amount) VALUES ($1, $2, 100)', [clA, comConsulta])
  const r3 = await excluir(donoA, comConsulta)
  confere('consulta e pagamento listados em ordem', r3?.motivo === 'tem_historico' && JSON.stringify(r3.tabelas) === '["appointments","payments"]' && await existe(comConsulta), r3)

  const comConversa = await paciente('Com conversa')
  await db.query(`INSERT INTO conversations (clinic_id, phone, patient_id) VALUES ($1, '5500000000001', $2)`, [clA, comConversa])
  const r4 = await excluir(donoA, comConversa)
  confere('conversa de WhatsApp (ligação que não apaga em cascata) também impede', r4?.motivo === 'tem_historico' && JSON.stringify(r4.tabelas) === '["conversations"]', r4)

  const outro = await paciente('Outro vazio')
  const r5 = await excluir(estoq, outro)
  confere('cargo sem escrita em Pacientes: sem_permissao', r5?.ok === false && r5.motivo === 'sem_permissao' && await existe(outro), r5)
  const r6 = await excluir(donoB, outro)
  confere('dono de outra clínica: nao_encontrado, nada apagado', r6?.ok === false && r6.motivo === 'nao_encontrado' && await existe(outro), r6)
  const importado = await paciente('Importado do Codental')
  await db.query(`INSERT INTO import_links (clinic_id, source, entity, source_id, target_id) VALUES ($1, 'codental', 'paciente', '123', $2)`, [clA, importado])
  const r8 = await excluir(donoA, importado)
  confere('paciente importado (vínculo de importação) não é excluído', r8?.motivo === 'tem_historico' && JSON.stringify(r8.tabelas) === '["import_links"]' && await existe(importado), r8)
  for (const [nome, uid] of [['Dono A', donoA], ['Recepcionista', recep]]) {
    const r = await como(db, uid, () => db.query('DELETE FROM patients WHERE id = $1', [comConsulta]))
    confere(`${nome} não apaga paciente direto na tabela (0 linhas)`, r.affectedRows === 0 && await existe(comConsulta), r.affectedRows)
  }
  const r7 = await excluir(donoA, '00000000-0000-0000-0000-000000000000')
  confere('paciente inexistente: nao_encontrado', r7?.motivo === 'nao_encontrado', r7)
  await db.exec('SET ROLE anon')
  await esperaErro('anon não executa', db.query('SELECT public.excluir_paciente($1)', [outro]), 'permission denied')
  await db.exec('RESET ROLE')
})

await cenario('Documentos emitidos (banco novo + arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, EXCLUIR)
  await rodar(db, DOCS)
  await rodar(db, DOCS)
  const donoA = await novoLoginEtapa3(db, 'doc-dono-a@exemplo.test', { name: 'Dono A', clinic_name: 'Clínica A' })
  const donoB = await novoLoginEtapa3(db, 'doc-dono-b@exemplo.test', { name: 'Dono B', clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoB])
  // O profissional do cadastro já está ligado ao Dono; P1 e P2 são novos.
  const p1 = await valor(db, `INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Primeiro') RETURNING id`, [clA])
  const p2 = await valor(db, `INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Segundo') RETURNING id`, [clA])
  const vinc = async (email, cargo, permissoes, profissional) => {
    const uid = await convidar(db, email)
    if (permissoes) await db.query(`INSERT INTO clinic_roles (clinic_id, name, permissions) VALUES ($1, $2, $3)`, [clA, cargo, JSON.stringify(permissoes)])
    await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, professional_id, name, active) SELECT $1, $2, id, $4, $3, true FROM clinic_roles WHERE clinic_id = $1 AND name = $3`, [clA, uid, cargo, profissional ?? null])
    return uid
  }
  const recep = await vinc('doc-recep@exemplo.test', 'Recepcionista')
  const dent = await vinc('doc-dent@exemplo.test', 'Dentista', undefined, p1)
  const pac = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente') RETURNING id`, [clA])
  const pac2 = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Outro') RETURNING id`, [clA])
  const pacB = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Da B') RETURNING id`, [clB])
  const cons = await valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time) VALUES ($1, $2, $3, now(), now() + interval '1 hour') RETURNING id`, [clA, pac2, p1])
  const emitir = (uid, o) => como(db, uid, () => db.query(
    `INSERT INTO issued_documents (clinic_id, patient_id, professional_id, appointment_id, kind, title, body, header, copies, created_by)
     VALUES ($1, $2, $3, $4, $5, 'Título', 'Texto', '{}', $6, $7)`,
    [clA, o.paciente ?? pac, o.prof, o.consulta ?? null, o.kind, o.copies ?? 1, o.createdBy ?? null]))
  const contar = (uid) => como(db, uid, () => valor(db, 'SELECT count(*)::int FROM issued_documents'))

  await emitir(dent, { kind: 'atestado_afastamento', prof: p1 })
  confere('Dentista emite atestado em nome do profissional ligado', (await valor(db, 'SELECT count(*)::int FROM issued_documents')) === 1)
  await esperaErro('Dentista não emite em nome de outro profissional', emitir(dent, { kind: 'atestado_afastamento', prof: p2 }), 'row-level security')
  await emitir(recep, { kind: 'declaracao_comparecimento', prof: p2 })
  confere('Recepcionista emite declaração em nome de qualquer profissional', (await valor(db, 'SELECT count(*)::int FROM issued_documents')) === 2)
  await esperaErro('Recepcionista não emite receituário', emitir(recep, { kind: 'receituario', prof: p2 }), 'row-level security')
  confere('Recepcionista lê só as declarações', (await contar(recep)) === 1)
  confere('Dentista lê todos', (await contar(dent)) === 2)

  await emitir(donoA, { kind: 'receituario', prof: p2, copies: 2 })
  confere('Dono emite receituário com 2 vias', (await valor(db, 'SELECT count(*)::int FROM issued_documents WHERE copies = 2')) === 1)
  await esperaErro('atestado com 2 vias é recusado', emitir(donoA, { kind: 'atestado_periodo', prof: p1, copies: 2 }), 'check')
  await esperaErro('paciente de outra clínica', emitir(donoA, { kind: 'receituario', prof: p1, paciente: pacB }), 'paciente_de_outra_clinica')
  await esperaErro('consulta de outro paciente', emitir(donoA, { kind: 'receituario', prof: p1, consulta: cons }), 'consulta_invalida')

  const upd = await como(db, donoA, () => db.query(`UPDATE issued_documents SET body = 'x'`))
  const del = await como(db, donoA, () => db.query('DELETE FROM issued_documents'))
  confere('Dono A não edita nem apaga (0 linhas)', upd.affectedRows === 0 && del.affectedRows === 0 && (await valor(db, 'SELECT count(*)::int FROM issued_documents')) === 3, [upd.affectedRows, del.affectedRows])
  confere('Dono B não lê documentos da clínica A', (await contar(donoB)) === 0)

  await emitir(dent, { kind: 'receituario', prof: p1, createdBy: donoB })
  confere('created_by é quem emitiu, mesmo enviando outro valor', (await valor(db, `SELECT created_by FROM issued_documents WHERE kind = 'receituario' AND professional_id = $1`, [p1])) === dent)

  // Vínculo inativo não emite; profissional de outra clínica é recusado; sessão de suporte emite na clínica da sessão.
  const pB = await valor(db, `INSERT INTO professionals (clinic_id, name) VALUES ($1, 'Da B') RETURNING id`, [clB])
  await esperaErro('profissional de outra clínica é recusado', emitir(donoA, { kind: 'atestado_afastamento', prof: pB }), 'profissional_de_outra_clinica')
  await db.query(`UPDATE clinic_users SET active = false WHERE user_id = $1`, [recep])
  await esperaErro('vínculo inativo não emite', emitir(recep, { kind: 'declaracao_comparecimento', prof: p2 }), 'row-level security')
  await esperaErro('header precisa ser objeto JSON', como(db, donoA, () => db.query(
    `INSERT INTO issued_documents (clinic_id, patient_id, professional_id, kind, title, body, header) VALUES ($1, $2, $3, 'receituario', 'T', 'x', '[]')`, [clA, pac, p1])), 'check')
  const adm = await novoLoginEtapa3(db, 'doc-admin@exemplo.test', { name: 'Admin', admin_plataforma: 'true' })
  await db.query(`INSERT INTO platform_admins (user_id, name) VALUES ($1, 'Admin')`, [adm])
  await db.query('INSERT INTO support_sessions (admin_user_id, clinic_id) VALUES ($1, $2)', [adm, clA])
  const antes = await valor(db, 'SELECT count(*)::int FROM issued_documents')
  await emitir(adm, { kind: 'receituario', prof: p2 })
  confere('Suporte emite em nome de qualquer profissional da clínica da sessão', (await valor(db, 'SELECT count(*)::int FROM issued_documents')) === antes + 1)
  await esperaErro('Suporte não emite em clínica fora da sessão', como(db, adm, () => db.query(
    `INSERT INTO issued_documents (clinic_id, patient_id, professional_id, kind, title, body, header) VALUES ($1, $2, $3, 'receituario', 'T', 'x', '{}')`, [clB, pacB, pB])), 'row-level security')

  const r = await como(db, donoA, () => valor(db, 'SELECT public.excluir_paciente($1)', [pac]))
  confere('excluir_paciente com documento: tem_historico com issued_documents', r?.motivo === 'tem_historico' && r.tabelas.includes('issued_documents'), r)
})

await cenario('Etiquetas (banco novo + arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, ETIQUETAS)
  const donoA = await novoLoginEtapa3(db, 'etq-dono-a@exemplo.test', { name: 'Dono A', clinic_name: 'Clínica A' })
  const donoB = await novoLoginEtapa3(db, 'etq-dono-b@exemplo.test', { name: 'Dono B', clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoB])
  const contaTags = (c) => valor(db, 'SELECT count(*)::int FROM appointment_tags WHERE clinic_id = $1', [c])
  const nomes = await valor(db, `SELECT string_agg(name || '/' || color, ',' ORDER BY name) FROM appointment_tags WHERE clinic_id = $1`, [clA])
  confere('clínica criada pelo cadastro tem as 7 padrões', await contaTags(clA) === 7 &&
    nomes === 'Cirurgia/vermelho,Encaixe/laranja,Ligar/roxo,Primeira consulta/azul,Prótese/ouro,Retorno/verde,Urgência/rosa', nomes)
  await rodar(db, ETIQUETAS)
  confere('rodar o arquivo de novo não duplica (count = 7)', await contaTags(clA) === 7 && await contaTags(clB) === 7)
  await db.query('DELETE FROM appointment_tags WHERE clinic_id = $1', [clB])
  await rodar(db, ETIQUETAS)
  confere('o arquivo semeia as padrões nas clínicas que já existem', await contaTags(clB) === 7 && await contaTags(clA) === 7)
  // Padrão que a clínica apagou não volta quando o arquivo roda de novo.
  await db.query(`DELETE FROM appointment_tags WHERE clinic_id = $1 AND name = 'Ligar'`, [clB])
  await rodar(db, ETIQUETAS)
  confere('rodar o arquivo de novo não recria padrão que a clínica apagou',
    await contaTags(clB) === 6 && (await valor(db, `SELECT count(*)::int FROM appointment_tags WHERE clinic_id = $1 AND name = 'Ligar'`, [clB])) === 0,
    await contaTags(clB))

  const vinc = async (email, cargo, permissoes) => {
    const uid = await convidar(db, email)
    if (permissoes) await db.query(`INSERT INTO clinic_roles (clinic_id, name, permissions) VALUES ($1, $2, $3)`, [clA, cargo, JSON.stringify(permissoes)])
    await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name, active) SELECT $1, $2, id, $3, true FROM clinic_roles WHERE clinic_id = $1 AND name = $3`, [clA, uid, cargo])
    return uid
  }
  const recep = await vinc('etq-recep@exemplo.test', 'Recepcionista')
  const config = await vinc('etq-config@exemplo.test', 'Só configurações', { configuracoes: 'write' })
  const estoq = await vinc('etq-estoq@exemplo.test', 'Só estoque', { estoque: 'read' })
  const prof = await valor(db, 'SELECT id FROM professionals WHERE clinic_id = $1 LIMIT 1', [clA])
  const pac = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Etiqueta') RETURNING id`, [clA])
  const consulta = (status = 'scheduled') => valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time, status)
    VALUES ($1, $2, $3, now(), now() + interval '1 hour', $4) RETURNING id`, [clA, pac, prof, status])
  const tagsDa = (id) => valor(db, 'SELECT tag_ids::text FROM appointments WHERE id = $1', [id])
  const marca = (uid, id, ids) => como(db, uid, () => db.query('UPDATE appointments SET tag_ids = $2::uuid[] WHERE id = $1', [id, ids]))
  const excluir = (uid, id) => como(db, uid, () => valor(db, 'SELECT public.excluir_etiqueta($1)', [id]))
  const contar = (uid, id) => como(db, uid, () => valor(db, 'SELECT public.contar_uso_etiqueta($1)', [id]))
  const c1 = await consulta()

  // Recepcionista: cria, renomeia e marca.
  const tRecep = await como(db, recep, () => valor(db, `INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, 'Avaliação', 'grafite') RETURNING id`, [clA]))
  const ren = await como(db, recep, () => db.query(`UPDATE appointment_tags SET name = 'Avaliação inicial' WHERE id = $1`, [tRecep]))
  const mar = await marca(recep, c1, [tRecep])
  confere('Recepcionista cria, renomeia e marca etiqueta numa consulta',
    !!tRecep && ren.affectedRows === 1 && mar.affectedRows === 1 && await tagsDa(c1) === `{${tRecep}}`, { ren: ren.affectedRows, mar: mar.affectedRows })

  // Cargo só configuracoes: gerencia etiquetas, mas não marca consulta.
  const tConfig = await como(db, config, () => valor(db, `INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, 'Sedação', 'azul') RETURNING id`, [clA]))
  const marConfig = await marca(config, c1, [tConfig])
  confere('cargo só configuracoes cria etiqueta, mas não altera tag_ids da consulta (0 linhas)',
    !!tConfig && marConfig.affectedRows === 0 && await tagsDa(c1) === `{${tRecep}}`, marConfig.affectedRows)

  // Cargo estoque: não vê e não exclui.
  const vistoEstoq = await como(db, estoq, () => valor(db, 'SELECT count(*)::int FROM appointment_tags'))
  const rEstoq = await excluir(estoq, tConfig)
  confere('cargo estoque não vê etiquetas e excluir_etiqueta → sem_permissao',
    vistoEstoq === 0 && rEstoq?.ok === false && rEstoq.motivo === 'sem_permissao', { vistoEstoq, rEstoq })

  // Dono de outra clínica.
  const vistoB = await como(db, donoB, () => valor(db, 'SELECT count(*)::int FROM appointment_tags WHERE clinic_id = $1', [clA]))
  const rB = await excluir(donoB, tConfig)
  const nB = await contar(donoB, tConfig)
  confere('dono B: não vê, excluir → nao_encontrado, contar → NULL',
    vistoB === 0 && rB?.ok === false && rB.motivo === 'nao_encontrado' && nB === null && await contaTags(clA) === 9, { vistoB, rB, nB })

  // Gatilho.
  const tagB = await valor(db, 'SELECT id FROM appointment_tags WHERE clinic_id = $1 LIMIT 1', [clB])
  await esperaErro('tag_ids com etiqueta da clínica B → etiqueta_de_outra_clinica', marca(donoA, c1, [tRecep, tagB]), 'etiqueta_de_outra_clinica')
  await esperaErro('mover para a clínica B a consulta com etiqueta da A → etiqueta_de_outra_clinica',
    db.query('UPDATE appointments SET clinic_id = $2 WHERE id = $1', [c1, clB]), 'etiqueta_de_outra_clinica')
  confere('a consulta continua na clínica A com a etiqueta', (await valor(db, 'SELECT clinic_id FROM appointments WHERE id = $1', [c1])) === clA && await tagsDa(c1) === `{${tRecep}}`)
  // Etiqueta não muda de clínica (nem pelo servidor).
  await esperaErro('mudar clinic_id de uma etiqueta → etiqueta_clinica_fixa',
    db.query('UPDATE appointment_tags SET clinic_id = $2 WHERE id = $1', [tRecep, clB]), 'etiqueta_clinica_fixa')
  const moveDono = await como(db, donoA, () => db.query('UPDATE appointment_tags SET clinic_id = $2 WHERE id = $1', [tRecep, clB])).catch((e) => ({ erro: e.message }))
  confere('Dono A não move etiqueta para a clínica B', moveDono.erro !== undefined || moveDono.affectedRows === 0, moveDono)
  confere('a etiqueta continua na clínica A', (await valor(db, 'SELECT clinic_id FROM appointment_tags WHERE id = $1', [tRecep])) === clA)
  const fantasma = randomUUID()
  const salvo = await marca(donoA, c1, [tRecep, fantasma, tRecep])
  confere('tag_ids com id inexistente e repetido → salva só a etiqueta válida, uma vez',
    salvo.affectedRows === 1 && await tagsDa(c1) === `{${tRecep}}`, await tagsDa(c1))
  await db.query(`INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, 'Extra 1', 'verde'), ($1, 'Extra 2', 'rosa')`, [clA])
  const onze = (await db.query('SELECT id FROM appointment_tags WHERE clinic_id = $1 ORDER BY name', [clA])).rows.map((r) => r.id)
  const dez = await marca(donoA, c1, onze.slice(0, 10))
  confere('10 etiquetas cabem, na ordem enviada', dez.affectedRows === 1 && await tagsDa(c1) === `{${onze.slice(0, 10).join(',')}}`)
  await esperaErro('11 etiquetas → etiquetas_demais', marca(donoA, c1, onze), 'etiquetas_demais')

  // Nome.
  await esperaErro(`nome '  cirurgia ' duplicado → erro de unicidade`,
    como(db, donoA, () => db.query(`INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, '  cirurgia ', 'azul')`, [clA])), 'appointment_tags_clinic_name_uidx')
  await esperaErro('nome com 31 caracteres → erro de CHECK',
    como(db, donoA, () => db.query(`INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, $2, 'azul')`, [clA, 'x'.repeat(31)])), 'appointment_tags_name_check')
  await esperaErro('cor fora da paleta → erro de CHECK',
    como(db, donoA, () => db.query(`INSERT INTO appointment_tags (clinic_id, name, color) VALUES ($1, 'Cor errada', '#ff0000')`, [clA])), 'appointment_tags_color_check')

  // Contar e excluir.
  const c2 = await consulta('cancelled')
  await marca(donoA, c1, [tConfig, tRecep])
  await marca(donoA, c2, [tConfig])
  const n = await contar(recep, tConfig)
  confere('contar_uso_etiqueta conta consulta cancelada também (2)', n === 2, n)
  const nEstoq = await contar(estoq, tConfig)
  confere('contar_uso_etiqueta: cargo sem leitura de agenda, pacientes, prontuário e configurações → NULL', nEstoq === null, nEstoq)
  const rOk = await excluir(donoA, tConfig)
  confere('excluir_etiqueta → {ok:true, consultas:2} e as consultas ficam sem o id',
    rOk?.ok === true && rOk.consultas === 2 && await tagsDa(c1) === `{${tRecep}}` && await tagsDa(c2) === '{}' &&
    (await valor(db, 'SELECT count(*)::int FROM appointment_tags WHERE id = $1', [tConfig])) === 0, rOk)
  const rCfg = await excluir(config, tRecep)
  confere('cargo só configuracoes exclui etiqueta', rCfg?.ok === true && rCfg.consultas === 1 && await tagsDa(c1) === '{}', rCfg)

  // Sem DELETE direto; anon fora.
  const alvo = await valor(db, 'SELECT id FROM appointment_tags WHERE clinic_id = $1 LIMIT 1', [clA])
  for (const [nome, uid] of [['Dono A', donoA], ['Recepcionista', recep]]) {
    const r = await como(db, uid, () => db.query('DELETE FROM appointment_tags WHERE id = $1', [alvo]))
    confere(`${nome}: DELETE direto em appointment_tags apaga 0 linhas`, r.affectedRows === 0, r.affectedRows)
  }
  await db.exec('SET ROLE anon')
  const anonLe = await db.query('SELECT count(*)::int AS n FROM appointment_tags').then((r) => r.rows[0].n).catch(() => 0)
  confere('anon não lê etiquetas', anonLe === 0, anonLe)
  await esperaErro('anon não executa excluir_etiqueta', db.query('SELECT public.excluir_etiqueta($1)', [alvo]), 'permission denied')
  await esperaErro('anon não executa contar_uso_etiqueta', db.query('SELECT public.contar_uso_etiqueta($1)', [alvo]), 'permission denied')
  await db.exec('RESET ROLE')
  await esperaErro('authenticated não executa seed_appointment_tags',
    como(db, donoA, () => db.query('SELECT public.seed_appointment_tags($1)', [clA])), 'permission denied')
})

await cenario('Conversão Codental (2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  await rodar(db, ETIQUETAS)
  const dono = await novoLoginEtapa3(db, 'conv-dono@exemplo.test', { name: 'Dona Conversão', clinic_name: 'Clínica Conversão' })
  const cl = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [dono])
  const prof = await valor(db, 'SELECT id FROM professionals WHERE clinic_id = $1 LIMIT 1', [cl])
  const pac = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Importado') RETURNING id`, [cl])
  const hoje = await valor(db, `SELECT ((now() AT TIME ZONE 'America/Sao_Paulo')::date)::text`)
  const tagId = (nome) => valor(db, 'SELECT id FROM appointment_tags WHERE clinic_id = $1 AND name = $2', [cl, nome])
  let minuto = 0
  // Consultas criadas em ordem (minutos antes de agora); `depois` cria dois dias depois de p_ate.
  // `importada` grava o vínculo da importação (import_links), como o importador faz com toda consulta.
  const consulta = async (notes, { depois = false, tags = [], importada = true } = {}) => {
    const id = await valor(db, `INSERT INTO appointments
        (clinic_id, patient_id, professional_id, start_time, end_time, notes, tag_ids, created_at)
      VALUES ($1, $2, $3, now(), now() + interval '1 hour', $4, $5::uuid[],
              CASE WHEN $6 THEN now() + interval '2 days' ELSE now() - make_interval(mins => $7) END) RETURNING id`,
      [cl, pac, prof, notes, tags, depois, 100 - ++minuto])
    if (importada) {
      await db.query(`INSERT INTO import_links (clinic_id, source, entity, source_id, target_id) VALUES ($1, 'codental', 'consulta', $2, $3)`,
        [cl, `c${minuto}`, id])
    }
    return id
  }
  const doze = Array.from({ length: 12 }, (_, i) => `N${String(i + 1).padStart(2, '0')}`)
  const longo = 'Nome comprido '.repeat(3).slice(0, 40)
  const retorno = await tagId('Retorno')
  const c1 = await consulta('Obs\nEtiquetas: Cirurgia, Ligar', { tags: [retorno] })
  const c2 = await consulta('Etiquetas: cirurgia')
  const c3 = await consulta('Etiquetas: A,, B ,')
  const c4 = await consulta('Etiquetas: ')
  const c5 = await consulta(`Etiquetas: ${doze.join(', ')}`)
  const c6 = await consulta(`Etiquetas: ${longo}`)
  const c7 = await consulta('Etiquetas: Posterior', { depois: true })
  const c8 = await consulta('Sem etiqueta nenhuma')
  // O importador grava "Etiquetas: …" por último; uma linha parecida no meio da observação não conta.
  const c9 = await consulta('Etiquetas: lixo\nObs\nEtiquetas: Real')
  const c10 = await consulta('Etiquetas: Meio\nObservação depois')
  // Consulta marcada na clínica (sem vínculo de importação), mesmo com a linha: fica intocada.
  const c11 = await consulta('Etiquetas: Manual', { importada: false })

  const notas = () => valor(db, `SELECT string_agg(coalesce(notes, '∅'), '|' ORDER BY id) FROM appointments WHERE clinic_id = $1`, [cl])
  const tagsTodas = () => valor(db, `SELECT string_agg(id || ':' || tag_ids::text, '|' ORDER BY id) FROM appointments WHERE clinic_id = $1`, [cl])
  const nomesDa = (id) => valor(db, `SELECT coalesce(string_agg(t.name, ',' ORDER BY u.o), '') FROM appointments a,
    unnest(a.tag_ids) WITH ORDINALITY AS u(id, o) JOIN appointment_tags t ON t.id = u.id WHERE a.id = $1`, [id])
  const converter = () => comPapel(db, 'service_role', () => valor(db, 'SELECT public.converter_etiquetas_codental($1, $2::date)', [cl, hoje]))
  const notasAntes = await notas()

  const r1 = await converter()
  confere('1ª execução: consultas alteradas 6, etiquetas criadas 14', r1?.consultas === 6 && r1.etiquetas_criadas === 14, r1)
  confere('só a última linha "Etiquetas: …" conta (a do começo não vira etiqueta)',
    await nomesDa(c9) === 'Real' && !(await tagId('lixo')), await nomesDa(c9))
  confere('linha "Etiquetas: …" que não é a última fica intocada', await nomesDa(c10) === '' && !(await tagId('Meio')), await nomesDa(c10))
  confere('consulta sem vínculo de importação fica intocada', await nomesDa(c11) === '' && !(await tagId('Manual')), await nomesDa(c11))
  const cirurgias = await valor(db, `SELECT count(*)::int FROM appointment_tags WHERE clinic_id = $1 AND lower(btrim(name)) = 'cirurgia'`, [cl])
  confere('"Cirurgia" padrão reaproveitada (sem nova "cirurgia"), junto das que já estavam',
    cirurgias === 1 && await nomesDa(c1) === 'Retorno,Cirurgia,Ligar' && await nomesDa(c2) === 'Cirurgia', { cirurgias, c1: await nomesDa(c1) })
  const corA = await valor(db, 'SELECT color FROM appointment_tags WHERE clinic_id = $1 AND name = $2', [cl, 'A'])
  const corB = await valor(db, 'SELECT color FROM appointment_tags WHERE clinic_id = $1 AND name = $2', [cl, 'B'])
  confere('"A,, B ," cria só A e B (cores: a livre, grafite, e depois a paleta do começo)',
    await nomesDa(c3) === 'A,B' && corA === 'grafite' && corB === 'vermelho', { c3: await nomesDa(c3), corA, corB })
  const vazias = await valor(db, `SELECT count(*)::int FROM appointment_tags WHERE clinic_id = $1 AND btrim(name) = ''`, [cl])
  confere('linha "Etiquetas: " vazia ignorada', await nomesDa(c4) === '' && vazias === 0, vazias)
  confere('nome de 40 caracteres cortado em 30 e listado em cortadas',
    await nomesDa(c6) === longo.slice(0, 30).trim() && JSON.stringify(r1.cortadas) === JSON.stringify([longo]), { c6: await nomesDa(c6), cortadas: r1.cortadas })
  confere('12 nomes → 10 em tag_ids, 2 em sobras (e a sobra não vira etiqueta)',
    await nomesDa(c5) === doze.slice(0, 10).join(',') &&
    JSON.stringify(r1.sobras) === JSON.stringify([{ consulta: c5, etiquetas: ['N11', 'N12'] }]) && !(await tagId('N11')), r1.sobras)
  confere('consulta criada depois de p_ate fica intocada', await nomesDa(c7) === '' && !(await tagId('Posterior')))
  confere('consulta sem a linha fica intocada', await nomesDa(c8) === '')
  confere('notes idênticas antes e depois', await notas() === notasAntes)

  const tagsAntes = await tagsTodas()
  const r2 = await converter()
  confere('2ª execução: mesmos tag_ids, etiquetas_criadas = 0, consultas = 0',
    await tagsTodas() === tagsAntes && r2?.etiquetas_criadas === 0 && r2.consultas === 0 && await notas() === notasAntes, r2)

  await esperaErro('authenticated não executa converter_etiquetas_codental',
    como(db, dono, () => db.query('SELECT public.converter_etiquetas_codental($1, $2::date)', [cl, hoje])), 'permission denied')
})

await cenario('Excluir paciente no banco sem cargos (produção hoje) e depois das etapas de cargos', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  await rodar(db, EXCLUIR)
  await rodar(db, EXCLUIR)
  const a = await novoLogin(db, 'exc-antigo-a@exemplo.test', { clinic_name: 'Clínica A' })
  const bUid = await novoLogin(db, 'exc-antigo-b@exemplo.test', { clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [a])
  const prof = await valor(db, 'SELECT id FROM professionals WHERE user_id = $1', [a])
  const paciente = (nome) => valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, $2) RETURNING id`, [clA, nome])
  const excluir = (uid, id) => como(db, uid, () => valor(db, 'SELECT public.excluir_paciente($1)', [id]))
  const existe = async (id) => (await valor(db, 'SELECT count(*)::int FROM patients WHERE id = $1', [id])) === 1

  const vazio = await paciente('Vazio')
  const r1 = await excluir(a, vazio)
  confere('sem cargos: membro da clínica exclui paciente vazio', r1?.ok === true && !(await existe(vazio)), r1)
  const comConsulta = await paciente('Com consulta')
  await db.query(`INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time) VALUES ($1, $2, $3, now(), now() + interval '1 hour')`, [clA, comConsulta, prof])
  const r2 = await excluir(a, comConsulta)
  confere('sem cargos: paciente com consulta é bloqueado', r2?.motivo === 'tem_historico' && JSON.stringify(r2.tabelas) === '["appointments"]' && await existe(comConsulta), r2)
  const r3 = await excluir(bUid, comConsulta)
  confere('sem cargos: outra clínica recebe nao_encontrado', r3?.motivo === 'nao_encontrado' && await existe(comConsulta), r3)
  const del = await como(db, a, () => db.query('DELETE FROM patients WHERE id = $1', [comConsulta]))
  confere('sem cargos: apagar direto na tabela não apaga (0 linhas)', del.affectedRows === 0 && await existe(comConsulta), del.affectedRows)
  await como(db, a, async () => {
    const id = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Novo') RETURNING id`, [clA])
    const up = await db.query(`UPDATE patients SET name = 'Novo 2' WHERE id = $1`, [id])
    const n = await valor(db, 'SELECT count(*)::int FROM patients')
    confere('sem cargos: membro continua lendo, cadastrando e alterando pacientes', up.affectedRows === 1 && n === 2, { up: up.affectedRows, n })
  })
  confere('sem cargos: outra clínica não lê os pacientes', (await como(db, bUid, () => valor(db, 'SELECT count(*)::int FROM patients'))) === 0)

  // Liberação futura: etapas de cargos por cima e o arquivo de exclusão de novo.
  await rodar(db, MIGRACAO)
  await rodar(db, PLANOS)
  await rodar(db, CADASTRO)
  await rodar(db, EXCLUIR)
  confere('depois das etapas + exclusão de novo: sem policy de apagar paciente',
    (await valor(db, `SELECT count(*)::int FROM pg_policies WHERE tablename = 'patients' AND cmd IN ('DELETE','ALL')`)) === 0)
  const vazio2 = await paciente('Vazio 2')
  const r4 = await excluir(a, vazio2)
  confere('depois das etapas: Dono migrado exclui paciente vazio', r4?.ok === true && !(await existe(vazio2)), r4)
}, { precisaAntigo: true })

await cenario('Etiquetas no banco da produção (antigo + cargos, planos, cadastro, fluxo e exclusão; arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const a = await novoLogin(db, 'etq-prod-a@exemplo.test', { clinic_name: 'Clínica A' })
  const b = await novoLogin(db, 'etq-prod-b@exemplo.test', { clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [a])
  const clB = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [b])
  const prof = await valor(db, 'SELECT id FROM professionals WHERE user_id = $1', [a])
  const pac = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Antigo') RETURNING id`, [clA])
  const apt = await valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time)
    VALUES ($1, $2, $3, now() + interval '1 day', now() + interval '1 day 1 hour') RETURNING id`, [clA, pac, prof])

  for (const sql of [MIGRACAO, PLANOS, CADASTRO, FLUXO, EXCLUIR, ETIQUETAS]) await rodar(db, sql)
  confere('consulta que já existia fica com tag_ids vazio', (await valor(db, 'SELECT tag_ids::text FROM appointments WHERE id = $1', [apt])) === '{}')
  await rodar(db, ETIQUETAS)

  for (const [nome, cl] of [['A', clA], ['B', clB]]) {
    const r = await um(db, `SELECT count(*)::int AS n, count(DISTINCT lower(name))::int AS nomes,
      string_agg(name, ',' ORDER BY name) AS lista FROM appointment_tags WHERE clinic_id = $1`, [cl])
    confere(`clínica ${nome} que já existia tem as 7 padrões, uma vez cada, depois de rodar 2x`,
      r.n === 7 && r.nomes === 7 && r.lista === 'Cirurgia,Encaixe,Ligar,Primeira consulta,Prótese,Retorno,Urgência', r)
  }

  const recep = await convidar(db, 'etq-prod-recep@exemplo.test')
  await db.query(`INSERT INTO clinic_users (clinic_id, user_id, role_id, name, active)
    SELECT $1, $2, id, 'Recepcionista', true FROM clinic_roles WHERE clinic_id = $1 AND name = 'Recepcionista'`, [clA, recep])
  const retorno = await valor(db, `SELECT id FROM appointment_tags WHERE clinic_id = $1 AND name = 'Retorno'`, [clA])
  const vistas = await como(db, recep, () => valor(db, 'SELECT count(*)::int FROM appointment_tags'))
  const r = await como(db, recep, () => db.query('UPDATE appointments SET tag_ids = $2::uuid[] WHERE id = $1', [apt, [retorno]]))
  confere('Recepcionista vê as etiquetas da clínica e marca a consulta antiga',
    vistas === 7 && r.affectedRows === 1 && (await valor(db, 'SELECT tag_ids::text FROM appointments WHERE id = $1', [apt])) === `{${retorno}}`,
    { vistas, linhas: r.affectedRows })
}, { precisaAntigo: true })

const TABELAS_PORTAL = ['patient_portal_links', 'portal_events']

await cenario('Portal do paciente (banco novo + arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_NOVO)
  // Plano de antes do portal: sem o módulo.
  const antigo = await valor(db, `INSERT INTO plans (name, modules) VALUES ('Antigo', '{estoque}') RETURNING id`)
  await rodar(db, PORTAL)
  await rodar(db, PORTAL)
  confere('todo plano que existia contém portal_paciente e sem repetir',
    (await valor(db, `SELECT count(*)::int FROM plans WHERE NOT ('portal_paciente' = ANY(modules))`)) === 0 &&
    (await valor(db, `SELECT count(*)::int FROM plans WHERE cardinality(array_positions(modules, 'portal_paciente')) > 1`)) === 0)
  const donoA = await novoLoginEtapa3(db, 'por-dono-a@exemplo.test', { name: 'Dono A', clinic_name: 'Clínica A' })
  const donoB = await novoLoginEtapa3(db, 'por-dono-b@exemplo.test', { name: 'Dono B', clinic_name: 'Clínica B' })
  const clA = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoA])
  const clB = await valor(db, 'SELECT clinic_id FROM clinic_users WHERE user_id = $1', [donoB])
  confere('clínica criada depois do portal nasce com {portal} na confirmação e no lembrete',
    (await valor(db, `SELECT count(*)::int FROM message_settings WHERE clinic_id = $1 AND type IN ('confirmation','reminder') AND template LIKE '%{portal}%'`, [clA])) === 2)
  const prof = await valor(db, 'SELECT id FROM professionals WHERE clinic_id = $1 LIMIT 1', [clA])
  const pacA = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente A') RETURNING id`, [clA])
  const pacB = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente B') RETURNING id`, [clB])

  // ── Sem acesso direto: nem authenticated nem anon ──
  const link0 = await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, pacA, 'tok-permissoes'])
  for (const papel of ['authenticated', 'anon']) {
    for (const tabela of TABELAS_PORTAL) {
      await db.exec(`SET ROLE ${papel}`)
      await esperaErro(`${papel} não lê ${tabela}`, db.query(`SELECT * FROM ${tabela}`), 'permission denied')
      await esperaErro(`${papel} não grava em ${tabela}`,
        tabela === 'portal_events'
          ? db.query(`INSERT INTO portal_events (clinic_id, patient_id, kind) VALUES ($1, $2, 'acesso_ok')`, [clA, pacA])
          : db.query(`UPDATE patient_portal_links SET session_version = 99`),
        'permission denied')
      await db.exec('RESET ROLE')
    }
    await db.exec(`SET ROLE ${papel}`)
    await esperaErro(`${papel} não executa portal_registrar_erro`, db.query('SELECT public.portal_registrar_erro($1, now())', [link0]), 'permission denied')
    await esperaErro(`${papel} não executa portal_registrar_acerto`, db.query('SELECT public.portal_registrar_acerto($1, now())', [link0]), 'permission denied')
    await esperaErro(`${papel} não executa portal_garantir_link`, db.query('SELECT * FROM public.portal_garantir_link($1, $2, $3)', [clA, pacA, 'x']), 'permission denied')
    await esperaErro(`${papel} não executa book_whatsapp_appointment`,
      db.query(`SELECT public.book_whatsapp_appointment($1, $2, $3, now(), now() + interval '1 hour', 'x')`, [clA, pacA, prof]), 'permission denied')
    await db.exec('RESET ROLE')
  }
  confere('as duas tabelas têm RLS ligada e nenhuma policy',
    (await valor(db, `SELECT count(*)::int FROM pg_class WHERE relname IN ('patient_portal_links','portal_events') AND relrowsecurity`)) === 2 &&
    (await valor(db, `SELECT count(*)::int FROM pg_policies WHERE tablename IN ('patient_portal_links','portal_events')`)) === 0)

  // ── portal_garantir_link ──
  const l1 = await um(db, 'SELECT * FROM public.portal_garantir_link($1, $2, $3)', [clA, pacA, 'tok-a-1'])
  const l2 = await um(db, 'SELECT * FROM public.portal_garantir_link($1, $2, $3)', [clA, pacA, 'tok-a-2'])
  confere('portal_garantir_link 2x devolve o mesmo link e o token do primeiro', l1.id === l2.id && l1.token === 'tok-permissoes' && l2.token === 'tok-permissoes', { l1, l2 })
  await esperaErro('paciente de outra clínica: CONSULTA_INVALIDA', db.query('SELECT * FROM public.portal_garantir_link($1, $2, $3)', [clA, pacB, 'tok-b']), 'CONSULTA_INVALIDA')
  confere('nada foi criado para o paciente de outra clínica', (await valor(db, 'SELECT count(*)::int FROM patient_portal_links WHERE patient_id = $1', [pacB])) === 0)
  await db.query('UPDATE patient_portal_links SET revoked_at = now() WHERE id = $1', [l1.id])
  const l3 = await um(db, 'SELECT * FROM public.portal_garantir_link($1, $2, $3)', [clA, pacA, 'tok-a-3'])
  confere('depois de revogar, cria outro link (um só ativo por paciente)', l3.id !== l1.id && l3.token === 'tok-a-3' &&
    (await valor(db, 'SELECT count(*)::int FROM patient_portal_links WHERE patient_id = $1 AND revoked_at IS NULL', [pacA])) === 1)
  await esperaErro('o banco recusa dois links ativos do mesmo paciente',
    db.query('INSERT INTO patient_portal_links (clinic_id, patient_id, token) VALUES ($1, $2, $3)', [clA, pacA, 'tok-dup']), 'duplicate key')
  const link = l3.id

  // ── Tentativas de erro e bloqueio ──
  const agora = new Date().toISOString()
  const erro = () => valor(db, 'SELECT public.portal_registrar_erro($1, $2::timestamptz)', [link, agora])
  const respostas = []
  for (let i = 0; i < 5; i++) respostas.push(await erro())
  confere('4 erros: ok; o 5º: espera', JSON.stringify(respostas) === '["ok","ok","ok","ok","espera"]', respostas)
  const e5 = await um(db, 'SELECT failed_attempts, total_failed, blocked_at, locked_until = $2::timestamptz + interval \'15 minutes\' AS quinze FROM patient_portal_links WHERE id = $1', [link, agora])
  confere('espera: locked_until = agora + 15 min, tentativas zeradas, total 5, sem bloqueio',
    e5.quinze === true && e5.failed_attempts === 0 && e5.total_failed === 5 && e5.blocked_at === null, e5)
  const mais = []
  for (let i = 0; i < 5; i++) mais.push(await erro())
  confere('mais 5 erros: 10º acumulado devolve bloqueado', JSON.stringify(mais) === '["ok","ok","ok","ok","bloqueado"]', mais)
  const e10 = await um(db, 'SELECT total_failed, blocked_at IS NOT NULL AS bloqueado FROM patient_portal_links WHERE id = $1', [link])
  confere('bloqueado: blocked_at preenchido e total 10', e10.bloqueado === true && e10.total_failed === 10, e10)
  const acerto = () => valor(db, 'SELECT public.portal_registrar_acerto($1, $2::timestamptz)', [link, agora])
  const antesBloq = await um(db, 'SELECT failed_attempts, total_failed, locked_until, blocked_at FROM patient_portal_links WHERE id = $1', [link])
  confere('acerto em link bloqueado devolve bloqueado', (await acerto()) === 'bloqueado')
  const depoisBloq = await um(db, 'SELECT failed_attempts, total_failed, locked_until, blocked_at FROM patient_portal_links WHERE id = $1', [link])
  confere('acerto em link bloqueado não muda nada', JSON.stringify(antesBloq) === JSON.stringify(depoisBloq), depoisBloq)
  await db.query("UPDATE patient_portal_links SET blocked_at = NULL, total_failed = 5, locked_until = $2::timestamptz + interval '15 minutes' WHERE id = $1", [link, agora])
  const antesEsp = await um(db, 'SELECT failed_attempts, total_failed, locked_until FROM patient_portal_links WHERE id = $1', [link])
  confere('acerto em link em espera devolve espera', (await acerto()) === 'espera')
  const depoisEsp = await um(db, 'SELECT failed_attempts, total_failed, locked_until FROM patient_portal_links WHERE id = $1', [link])
  confere('acerto em link em espera mantém locked_until e contadores', JSON.stringify(antesEsp) === JSON.stringify(depoisEsp), depoisEsp)
  await db.query('UPDATE patient_portal_links SET locked_until = NULL, failed_attempts = 3 WHERE id = $1', [link])
  confere('acerto em link livre devolve ok', (await acerto()) === 'ok')
  const ac = await um(db, 'SELECT failed_attempts, total_failed, locked_until, last_access_at = $2::timestamptz AS carimbo FROM patient_portal_links WHERE id = $1', [link, agora])
  confere('acerto zera tentativas, total e espera e carimba o último acesso',
    ac.failed_attempts === 0 && ac.total_failed === 0 && ac.locked_until === null && ac.carimbo === true, ac)
  await esperaErro('acerto em link que não existe: LINK_INVALIDO', db.query('SELECT public.portal_registrar_acerto($1, now())', [randomUUID()]), 'LINK_INVALIDO')
  await esperaErro('erro em link que não existe: LINK_INVALIDO', db.query('SELECT public.portal_registrar_erro($1, now())', [randomUUID()]), 'LINK_INVALIDO')

  // ── book_whatsapp_appointment com p_source ──
  const hora = (h) => `now() + interval '${h} hours'`
  const marcar = (h, extra = '', params = []) => valor(db,
    `SELECT public.book_whatsapp_appointment($1, $2, $3, ${hora(h)}, ${hora(h + 1)}, 'Consulta'${extra})`, [clA, pacA, prof, ...params])
  const fonte = (id) => valor(db, 'SELECT source FROM appointments WHERE id = $1', [id])
  const porPortal = await marcar(10, ", NULL, 'portal'")
  confere("marcação nova com p_source 'portal' grava source = portal", (await fonte(porPortal)) === 'portal')
  const semFonte = await marcar(12)
  confere("sem p_source grava 'whatsapp' (padrão)", (await fonte(semFonte)) === 'whatsapp')
  await esperaErro("p_source inválido ('x'): CONSULTA_INVALIDA", marcar(14, ", NULL, 'x'"), 'CONSULTA_INVALIDA')
  await esperaErro('p_source nulo: CONSULTA_INVALIDA', marcar(14, ', NULL, NULL'), 'CONSULTA_INVALIDA')

  const manual = await valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time, status, source)
    VALUES ($1, $2, $3, ${hora(20)}, ${hora(21)}, 'scheduled', 'manual') RETURNING id`, [clA, pacA, prof])
  const remarcada = await valor(db,
    `SELECT public.book_whatsapp_appointment($1, $2, $3, ${hora(30)}, ${hora(31)}, 'Consulta', $4, 'portal')`, [clA, pacA, prof, manual])
  const antiga = await um(db, 'SELECT status, cancelled_by FROM appointments WHERE id = $1', [manual])
  confere("remarcar consulta 'manual' pelo portal: a nova herda 'manual' e a antiga fica cancelada pelo paciente",
    (await fonte(remarcada)) === 'manual' && antiga.status === 'cancelled' && antiga.cancelled_by === 'patient', { antiga })
  const semOrigem = await valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time, status)
    VALUES ($1, $2, $3, ${hora(40)}, ${hora(41)}, 'confirmed') RETURNING id`, [clA, pacA, prof])
  const remarcada2 = await valor(db,
    `SELECT public.book_whatsapp_appointment($1, $2, $3, ${hora(50)}, ${hora(51)}, 'Consulta', $4, 'portal')`, [clA, pacA, prof, semOrigem])
  confere('remarcar consulta sem origem: a nova também fica sem origem',
    (await fonte(remarcada2)) === null && (await valor(db, 'SELECT status FROM appointments WHERE id = $1', [semOrigem])) === 'cancelled')
  // Uma só futura marcada pelo portal por paciente (porPortal, acima, já é uma). Conferido no banco, sob trava por paciente.
  await esperaErro('segunda marcação nova pelo portal com uma futura do portal: LIMITE_PORTAL',
    marcar(60, ", NULL, 'portal'"), 'LIMITE_PORTAL')
  const outraWa = await marcar(62, ", NULL, 'whatsapp'")
  confere('marcação pelo WhatsApp não é afetada pelo limite do portal', (await fonte(outraWa)) === 'whatsapp')
  const remPortal = await valor(db,
    `SELECT public.book_whatsapp_appointment($1, $2, $3, ${hora(64)}, ${hora(65)}, 'Consulta', $4, 'portal')`, [clA, pacA, prof, porPortal])
  confere('remarcar a consulta do portal não esbarra no limite e continua com origem portal',
    (await fonte(remPortal)) === 'portal' && (await valor(db, 'SELECT status FROM appointments WHERE id = $1', [porPortal])) === 'cancelled')
  await db.query(`UPDATE appointments SET start_time = now() - interval '3 hours', end_time = now() - interval '2 hours' WHERE id = $1`, [remPortal])
  const depoisPassada = await marcar(66, ", NULL, 'portal'")
  confere('consulta do portal já passada não conta no limite', (await fonte(depoisPassada)) === 'portal')
  confere('só existe a versão de 8 parâmetros da função',
    (await valor(db, `SELECT count(*)::int FROM pg_proc WHERE proname = 'book_whatsapp_appointment'`)) === 1)

  // ── Excluir paciente: link e eventos do portal não são histórico ──
  const excluirComo = (uid, id) => como(db, uid, () => valor(db, 'SELECT public.excluir_paciente($1)', [id]))
  const soLink = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Duplicado com link') RETURNING id`, [clA])
  const linkDup = await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, soLink, 'tok-duplicado'])
  await db.query(`INSERT INTO portal_events (clinic_id, patient_id, link_id, kind) VALUES ($1, $2, $3, 'acesso_ok')`, [clA, soLink, linkDup])
  const rDup = await excluirComo(donoA, soLink)
  confere('paciente só com link (e eventos) do portal é excluído e o link vai junto',
    rDup?.ok === true &&
    (await valor(db, 'SELECT count(*)::int FROM patients WHERE id = $1', [soLink])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM patient_portal_links WHERE patient_id = $1', [soLink])) === 0 &&
    (await valor(db, 'SELECT count(*)::int FROM portal_events WHERE patient_id = $1', [soLink])) === 0, rDup)
  const linkEConsulta = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Com link e consulta') RETURNING id`, [clA])
  await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, linkEConsulta, 'tok-com-consulta'])
  await db.query(`INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time) VALUES ($1, $2, $3, now(), now() + interval '1 hour')`, [clA, linkEConsulta, prof])
  const rHist = await excluirComo(donoA, linkEConsulta)
  confere('com consulta continua barrado, e o link do portal não aparece na lista',
    rHist?.ok === false && rHist.motivo === 'tem_historico' && JSON.stringify(rHist.tabelas) === '["appointments"]', rHist)

  // ── Planos ──
  const modulos = (id) => valor(db, 'SELECT modules::text FROM plans WHERE id = $1', [id])
  confere('plano que já existia passa a ter portal_paciente uma vez só (arquivo rodou 2x)', (await modulos(antigo)) === '{estoque,portal_paciente}', await modulos(antigo))
  const novo = await valor(db, `INSERT INTO plans (name) VALUES ('Novo sem módulos') RETURNING id`)
  confere('plano novo, sem informar módulos, já vem com portal_paciente', (await modulos(novo)) === '{portal_paciente}', await modulos(novo))
  confere('clinics.portal_config começa vazio', (await valor(db, 'SELECT portal_config::text FROM clinics WHERE id = $1', [clA])) === '{}')
})

await cenario('Portal do paciente no banco da produção (antigo + cargos, planos, cadastro, fluxo, exclusão, documentos e etiquetas; arquivo 2x)', async () => {
  const db = await novoBanco(SCHEMA_ANTIGO)
  const a = await novoLogin(db, 'por-prod-a@exemplo.test', { clinic_name: 'Clínica A' })
  const clA = await valor(db, 'SELECT clinic_id FROM professionals WHERE user_id = $1', [a])
  const prof = await valor(db, 'SELECT id FROM professionals WHERE user_id = $1', [a])
  const pac = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Paciente Antigo') RETURNING id`, [clA])
  const apt = await valor(db, `INSERT INTO appointments (clinic_id, patient_id, professional_id, start_time, end_time)
    VALUES ($1, $2, $3, now() + interval '1 day', now() + interval '1 day 1 hour') RETURNING id`, [clA, pac, prof])

  for (const sql of [MIGRACAO, PLANOS, CADASTRO, FLUXO, EXCLUIR, DOCS, ETIQUETAS, PORTAL]) await rodar(db, sql)
  await rodar(db, PORTAL)

  confere('todo plano da produção ganha portal_paciente, uma vez só',
    (await valor(db, `SELECT count(*)::int FROM plans WHERE NOT ('portal_paciente' = ANY(modules)) OR cardinality(array_positions(modules, 'portal_paciente')) > 1`)) === 0)
  confere('a clínica antiga continua no plano Fundadora, que agora inclui o portal',
    (await valor(db, `SELECT p.modules::text FROM clinics c JOIN plans p ON p.id = c.plan_id WHERE c.id = $1`, [clA])).includes('portal_paciente'))
  const l1 = await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, pac, 'tok-prod'])
  const l2 = await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, pac, 'tok-prod-2'])
  confere('paciente que já existia ganha link e o segundo pedido devolve o mesmo', l1 === l2)
  const nova = await valor(db, `SELECT public.book_whatsapp_appointment($1, $2, $3, now() + interval '3 days', now() + interval '3 days 1 hour', 'Consulta', $4, 'portal')`, [clA, pac, prof, apt])
  confere('remarcação no banco antigo: nova herda a origem (nula) e a antiga fica cancelada pelo paciente',
    (await valor(db, 'SELECT source FROM appointments WHERE id = $1', [nova])) === null &&
    (await valor(db, 'SELECT cancelled_by FROM appointments WHERE id = $1', [apt])) === 'patient')
  const dup = await valor(db, `INSERT INTO patients (clinic_id, name) VALUES ($1, 'Duplicado') RETURNING id`, [clA])
  await valor(db, 'SELECT id FROM public.portal_garantir_link($1, $2, $3)', [clA, dup, 'tok-prod-dup'])
  const rDup = await como(db, a, () => valor(db, 'SELECT public.excluir_paciente($1)', [dup]))
  confere('banco da produção: paciente só com link do portal é excluído (arquivo do portal redefine excluir_paciente)',
    rDup?.ok === true && (await valor(db, 'SELECT count(*)::int FROM patient_portal_links WHERE patient_id = $1', [dup])) === 0, rDup)
  const clN = (await cadastrar(db, 'por-prod-nova@exemplo.test', { clinica: 'Clínica Nova' })).clinic
  confere('clínica nova no banco da produção depois do portal nasce com {portal} na confirmação e no lembrete',
    (await valor(db, `SELECT count(*)::int FROM message_settings WHERE clinic_id = $1 AND type IN ('confirmation','reminder') AND template LIKE '%{portal}%'`, [clN])) === 2)
}, { precisaAntigo: true })

console.log(`\n${ok} ok, ${falhas} falha(s)${SCHEMA_ANTIGO === null ? ' (cenários do banco antigo pulados)' : ''}`)
process.exit(falhas ? 1 : 0)
