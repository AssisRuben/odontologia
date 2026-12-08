'use client'

import Link from 'next/link'
import { useClinicStore } from '@/store/clinicStore'
import { rotaPermitida } from '@/lib/acesso/tela'
import { Building2, Users, UserCog, ShieldCheck, CreditCard, MessageSquare, Shield, FileText, Wallet, Sparkles, Bot, FlaskConical, Receipt, Tag, Smartphone, ChevronRight } from 'lucide-react'

const configCards = [
  {
    id: 'clinica',
    title: 'Configurações da clínica',
    description: 'Nome, CNPJ, telefone, endereço e logotipo da clínica.',
    icon: Building2,
    color: '#173B47',
  },
  {
    id: 'profissionais',
    title: 'Gestão de profissionais',
    description: 'Cadastre e gerencie os profissionais da clínica.',
    icon: Users,
    color: '#10B981',
  },
  {
    id: 'usuarios',
    title: 'Usuários',
    description: 'Convide a equipe e defina o cargo de cada pessoa.',
    icon: UserCog,
    color: '#173B47',
  },
  {
    id: 'cargos',
    title: 'Cargos',
    description: 'O que cada cargo pode ver e alterar no sistema.',
    icon: ShieldCheck,
    color: '#0EA5E9',
  },
  {
    id: 'plano',
    title: 'Plano e cobrança',
    description: 'Seu plano, a forma de pagamento, as faturas e o cancelamento.',
    icon: Receipt,
    color: '#173B47',
  },
  {
    id: 'taxas',
    title: 'Taxas de maquininhas',
    description: 'Débito, crédito e Pix: usadas no valor líquido e na comissão.',
    icon: CreditCard,
    color: '#F59E0B',
  },
  {
    id: 'laboratorios',
    title: 'Laboratórios de prótese',
    description: 'Laboratórios usados nos trabalhos de prótese.',
    icon: FlaskConical,
    color: '#8B5CF6',
  },
  {
    id: 'etiquetas',
    title: 'Etiquetas da agenda',
    description: 'Lembretes coloridos nas consultas, como Cirurgia ou Ligar.',
    icon: Tag,
    color: '#F59E0B',
  },
  {
    id: 'mensagens',
    title: 'Configurações de mensagens',
    description: 'Templates e configurações de WhatsApp e SMS.',
    icon: MessageSquare,
    color: '#8B5CF6',
  },
  {
    id: 'convenios',
    title: 'Gestão de convênios',
    description: 'Cadastre e gerencie os convênios atendidos.',
    icon: Shield,
    color: '#06B6D4',
  },
  {
    id: 'anamnese',
    title: 'Modelos de anamnese',
    description: 'Crie e edite modelos de anamnese para seus pacientes.',
    icon: FileText,
    color: '#EF4444',
  },
  {
    id: 'pagamentos',
    title: 'Pagamentos',
    description: 'Conecte o Asaas para cobranças, Pix, boleto e nota fiscal.',
    icon: Wallet,
    color: '#0EA5E9',
  },
  {
    id: 'ia',
    title: 'Inteligência artificial',
    description: 'Chave da OpenAI para gravar a evolução e a anamnese por voz.',
    icon: Sparkles,
    color: '#EC4899',
  },
  {
    id: 'agente',
    title: 'Agente do WhatsApp',
    description: 'Assistente virtual que responde os pacientes no WhatsApp.',
    icon: Bot,
    color: '#14B8A6',
  },
  {
    id: 'portal',
    title: 'Portal do paciente',
    description: 'Link para o paciente ver e remarcar consultas, tratamento e pagamentos.',
    icon: Smartphone,
    color: '#0EA5E9',
  },
]

export default function ConfiguracoesPage() {
  const { permissoes, isOwner } = useClinicStore()
  // Cada cartão aparece só para quem abre a página dele.
  const cards = permissoes === null
    ? []
    : configCards.filter((c) => rotaPermitida(`/configuracoes/${c.id}`, permissoes, isOwner))

  return (
    <div className="p-6 max-w-5xl">
      <h1 className="text-2xl sm:text-[26px] font-semibold text-tinta leading-tight mb-6">Configurações</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Link
            key={card.id}
            href={`/configuracoes/${card.id}`}
            className="bg-white rounded-xl border border-linha p-6 text-left hover:border-petroleo hover:shadow-md transition-all group flex items-start gap-4"
          >
            <div
              className="w-12 h-12 rounded-xl shrink-0 flex items-center justify-center"
              style={{ backgroundColor: card.color + '15' }}
            >
              <card.icon className="w-6 h-6" style={{ color: card.color }} />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="font-semibold text-tinta mb-1 group-hover:text-petroleo transition-colors">
                {card.title}
              </h2>
              <p className="text-sm text-tinta-3">{card.description}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-linha-forte group-hover:text-petroleo shrink-0 mt-1 transition-colors" />
          </Link>
        ))}
      </div>
    </div>
  )
}
