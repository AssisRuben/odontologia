'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useClinicStore } from '@/store/clinicStore'
import { modulosDoPlano, SITUACOES } from '@/lib/plataforma/situacao'
import { limparPreferenciaVoz } from '@/lib/voz/preferencia'
import { useVozStore } from '@/store/vozStore'
import { estadoDoAcesso, permissoesDoPayload, type EstadoDoAcesso } from '@/lib/acesso/tela'

type Problema = Exclude<EstadoDoAcesso, 'ok'> | 'error'

const AVISOS: Record<Problema, { titulo: string; texto: string }> = {
  'sem-clinica': {
    titulo: 'Sua conta não está vinculada a nenhuma clínica',
    texto: 'Peça ao responsável pela clínica para convidar você em Configurações → Usuários.',
  },
  desativado: {
    titulo: 'Acesso desativado',
    texto: 'Seu acesso a esta clínica foi desativado. Fale com o responsável pela clínica.',
  },
  'sem-modulos': {
    titulo: 'Nenhum módulo liberado',
    texto: 'Seu cargo ainda não tem acesso a nenhum módulo. Fale com o responsável pela clínica.',
  },
  error: {
    titulo: 'Não foi possível carregar sua clínica',
    texto: 'Verifique sua conexão e tente novamente.',
  },
}

type Bruto = {
  clinic_id: string
  clinic_name: string | null
  role_name: string | null
  is_owner: boolean
  professional_id: string | null
  professional_name: string | null
  permissoes: unknown
  status?: string | null
  trial_ends_at?: string | null
  somente_leitura?: boolean | null
  plano?: { id: string; name: string } | null
  modulos_plano?: string[] | null
  suporte?: { expires_at: string } | null
}

// Descobre a clínica, o cargo e as permissões do usuário logado (RPC meu_acesso).
// Nunca cai para outra clínica: sem vínculo, desativado ou sem módulos, mostra um aviso.
export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const { setClinic } = useClinicStore()
  const router = useRouter()
  const [indoParaAdmin, setIndoParaAdmin] = useState(false)
  const [problem, setProblem] = useState<Problema | null>(null)

  useEffect(() => {
    async function loadClinic() {
      try {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          window.location.href = '/login'
          return
        }

        const { data, error } = await supabase.rpc('meu_acesso')
        if (error) { setProblem('error'); return }

        const estado = estadoDoAcesso(data)
        if (estado === 'sem-clinica') {
          // Admin da plataforma não tem clínica própria: vai para o painel. Erro na consulta mantém o aviso.
          const { data: admin, error: erroAdmin } = await supabase.rpc('sou_admin_plataforma')
          if (!erroAdmin && admin === true) { setIndoParaAdmin(true); router.replace('/admin'); return }
        }
        if (estado !== 'ok') { setProblem(estado); return }

        const b = data as Bruto
        setClinic({
          clinicId: b.clinic_id,
          userId: user.id,
          clinicName: b.clinic_name ?? '',
          professionalId: b.professional_id ?? null,
          professionalName: b.professional_name ?? null,
          permissoes: permissoesDoPayload(b.permissoes),
          isOwner: b.is_owner === true,
          roleName: b.role_name ?? null,
          situacao: SITUACOES.find((s) => s === b.status) ?? 'ativa',
          trialEndsAt: b.trial_ends_at ?? null,
          somenteLeitura: b.somente_leitura === true,
          plano: b.plano ? { id: b.plano.id, nome: b.plano.name } : null,
          modulosPlano: modulosDoPlano(b.modulos_plano ?? null),
          suporte: b.suporte ? { expiresAt: b.suporte.expires_at } : null,
        })
      } catch {
        setProblem('error')
      }
    }

    loadClinic()
  }, [setClinic, router])

  if (indoParaAdmin) return null

  if (problem) {
    return <CartaoAviso titulo={AVISOS[problem].titulo} texto={AVISOS[problem].texto} tentarDeNovo={problem === 'error'} />
  }

  return <>{children}</>
}

/** Cartão centralizado com o motivo e o botão Sair (e "Tentar de novo" quando foi falha de rede). */
function CartaoAviso({ titulo, texto, tentarDeNovo }: { titulo: string; texto: string; tentarDeNovo: boolean }) {
  async function logout() {
    limparPreferenciaVoz(localStorage)
    useVozStore.getState().setComputadorAtivo(false)
    await createClient().auth.signOut()
    window.location.href = '/login'
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-porcelana p-6">
      <div className="bg-white rounded-xl border border-linha p-6 max-w-md text-center space-y-4">
        <p className="text-tinta font-semibold">{titulo}</p>
        <p className="text-sm text-tinta-3">{texto}</p>
        <div className="flex gap-2 justify-center">
          {tentarDeNovo && (
            <button onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-petroleo text-white text-sm font-medium hover:bg-petroleo-escuro">
              Tentar de novo
            </button>
          )}
          <button onClick={logout}
            className="px-4 py-2 rounded-lg border border-linha text-sm font-medium text-tinta-2 hover:bg-porcelana-2">
            Sair
          </button>
        </div>
      </div>
    </div>
  )
}
