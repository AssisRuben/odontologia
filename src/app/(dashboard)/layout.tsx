import { cookies } from 'next/headers'
import { Navbar } from '@/components/layout/Navbar'
import { WhatsAppBanner } from '@/components/mensagens/WhatsAppBanner'
import { FaixaSituacao } from '@/components/layout/FaixaSituacao'
import { FaixaSuporte } from '@/components/layout/FaixaSuporte'
import { ClinicProvider } from '@/components/layout/ClinicProvider'
import { GuardaModulo } from '@/components/layout/GuardaModulo'
import { MenuLateralProvider } from '@/components/layout/MenuLateral'
import { COOKIE_MENU, estaRecolhido } from '@/components/layout/menuLateralCookie'
import { AssistenteVoz } from '@/components/voz/AssistenteVoz'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const preferencias = await cookies()

  return (
    <ClinicProvider>
      <MenuLateralProvider
        recolhidoInicial={estaRecolhido(preferencias.get(COOKIE_MENU)?.value)}
        className="group/app min-h-screen bg-porcelana print:bg-white"
      >
        <div className="print:hidden">
          <Navbar />
        </div>
        <main className="pt-14 pb-16 md:pb-0 md:pl-[220px] md:group-data-[menu=recolhido]/app:pl-16 motion-safe:transition-[padding] motion-safe:duration-200 print:p-0">
          <FaixaSuporte />
          <div className="print:hidden">
            <FaixaSituacao />
            <WhatsAppBanner />
          </div>
          <GuardaModulo>{children}</GuardaModulo>
        </main>
        <div className="print:hidden">
          <AssistenteVoz />
        </div>
      </MenuLateralProvider>
    </ClinicProvider>
  )
}
