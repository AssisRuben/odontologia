import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPlatformAdmin } from '@/lib/plataforma/admin'
import { SairAdmin } from '@/components/admin/SairAdmin'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getPlatformAdmin()
  if (!admin) redirect('/login')

  return (
    <div className="min-h-screen bg-porcelana">
      <header className="bg-petroleo text-white">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center gap-6">
          <span className="font-semibold">Admin — Sistema Dental</span>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/admin" className="hover:underline">Clínicas</Link>
            <Link href="/admin/planos" className="hover:underline">Planos</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-petroleo-200">{admin.nome}</span>
            <SairAdmin />
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto p-6">{children}</main>
    </div>
  )
}
