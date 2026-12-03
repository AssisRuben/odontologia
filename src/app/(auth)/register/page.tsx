import { redirect } from 'next/navigation'
import { destinoDoRegister } from '@/lib/auth/paginasAuth'

// A tela de cadastro agora é /cadastro (quatro passos); o plano escolhido segue junto.
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { plano } = await searchParams
  redirect(destinoDoRegister(plano))
}
