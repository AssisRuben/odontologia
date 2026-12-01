// Cria um admin da plataforma: usuário no Auth (e-mail já confirmado)
// + linha em platform_admins. O metadado admin_plataforma faz o handle_new_user
// não criar clínica para esse login.
//
// Uso: node --env-file=.env.local scripts/criar-admin.mjs <email> <senha> <nome>
import { createClient } from '@supabase/supabase-js'

const [email, senha, ...resto] = process.argv.slice(2)
const nome = resto.join(' ').trim()

if (!email || !senha || !nome) {
  console.error('Uso: node --env-file=.env.local scripts/criar-admin.mjs <email> <senha> <nome>')
  process.exit(1)
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !chave) {
  console.error('Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (em .env.local).')
  process.exit(1)
}

const supabase = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })

const { data, error } = await supabase.auth.admin.createUser({
  email,
  password: senha,
  email_confirm: true,
  user_metadata: { name: nome, admin_plataforma: 'true' },
})
if (error) {
  console.error(`Erro ao criar usuário: ${error.message}`)
  process.exit(1)
}

const userId = data.user.id
const { error: erroAdmin } = await supabase.from('platform_admins').insert({ user_id: userId, name: nome })
if (erroAdmin) {
  // Desfaz o login para não deixar conta sem papel.
  await supabase.auth.admin.deleteUser(userId)
  console.error(`Erro ao gravar platform_admins: ${erroAdmin.message}`)
  process.exit(1)
}

console.log(`Admin criado: ${email} (${userId})`)
