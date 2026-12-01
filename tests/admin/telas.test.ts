import { describe, expect, it } from 'vitest'
import { filtrarClinicas, formatarCentavos, rotuloLimite, reaisParaCentavos } from '@/lib/plataforma/formatoAdmin'

const base = { trialEndsAt: null, profissionais: 1, maxProfissionais: null, criadaEm: '2026-01-01', deleteAfter: null, bloqueada: false }
const lista = [
  { id: '1', nome: 'Clínica Sorriso', plano: { id: 'p1', nome: 'Pro' }, situacao: 'ativa' as const, ...base },
  { id: '2', nome: 'Odonto Água Viva', plano: null, situacao: 'em_teste' as const, ...base },
  { id: '3', nome: 'Dental Norte', plano: { id: 'p2', nome: 'Basico' }, situacao: 'ativa' as const, ...base },
]

describe('formatarCentavos', () => {
  it('formata em reais', () => {
    expect(formatarCentavos(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56')
    expect(formatarCentavos(0).replace(/\s/g, ' ')).toBe('R$ 0,00')
  })
})

describe('rotuloLimite', () => {
  it('nulo é sem limite', () => {
    expect(rotuloLimite(null)).toBe('Sem limite')
    expect(rotuloLimite(5)).toBe('5')
  })
})

describe('reaisParaCentavos', () => {
  it('aceita vírgula e ponto', () => {
    expect(reaisParaCentavos('99,90')).toBe(9990)
    expect(reaisParaCentavos('99.9')).toBe(9990)
    expect(reaisParaCentavos('1.234,56')).toBe(123456)
    expect(reaisParaCentavos('0')).toBe(0)
  })
  it('rejeita inválidos', () => {
    expect(reaisParaCentavos('')).toBeNull()
    expect(reaisParaCentavos('abc')).toBeNull()
    expect(reaisParaCentavos('-1')).toBeNull()
  })
})

describe('filtrarClinicas', () => {
  it('busca sem acento nem caixa', () => {
    expect(filtrarClinicas(lista, { busca: 'clinica', situacao: '', plano: '' }).map((c) => c.id)).toEqual(['1'])
    expect(filtrarClinicas(lista, { busca: 'AGUA', situacao: '', plano: '' }).map((c) => c.id)).toEqual(['2'])
  })
  it('vazios não filtram', () => {
    expect(filtrarClinicas(lista, { busca: '', situacao: '', plano: '' })).toHaveLength(3)
  })
  it('situação e plano', () => {
    expect(filtrarClinicas(lista, { busca: '', situacao: 'ativa', plano: '' })).toHaveLength(2)
    expect(filtrarClinicas(lista, { busca: '', situacao: 'ativa', plano: 'p2' }).map((c) => c.id)).toEqual(['3'])
  })
})

import { formatarData } from '@/lib/plataforma/formatoAdmin'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
describe('formatarData', () => {
  it('formata dia e vazio', () => {
    expect(formatarData('2026-12-01')).toBe('01/12/2026')
    expect(formatarData(null)).toBe('—')
  })
})

describe('telas do Admin usam os tokens de cor', () => {
  const pastas = ['src/components/admin', 'src/app/admin']
  const arquivos = (dir: string): string[] =>
    readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? arquivos(`${dir}/${e.name}`) : e.name.endsWith('.tsx') ? [`${dir}/${e.name}`] : [])
  it('sem cor hexadecimal fixa', () => {
    const comHex = pastas.flatMap(arquivos).filter((f) => /#[0-9A-Fa-f]{6}/.test(readFileSync(join(process.cwd(), f), 'utf8')))
    expect(comHex).toEqual([])
  })
})

import { acoesCobranca, vencimentoPadrao } from '@/lib/plataforma/formatoAdmin'
describe('bloco Cobrança da ficha', () => {
  it('"Gerar assinatura" só sem assinatura (e nunca em clínica cancelada ou cancelando)', () => {
    expect(acoesCobranca({ temAssinatura: false, cancelaEm: null }, 'ativa')).toEqual({ atualizar: true, gerar: true })
    expect(acoesCobranca({ temAssinatura: false, cancelaEm: null }, 'suspensa')).toEqual({ atualizar: true, gerar: true })
    expect(acoesCobranca({ temAssinatura: true, cancelaEm: null }, 'ativa')).toEqual({ atualizar: true, gerar: false })
    expect(acoesCobranca({ temAssinatura: false, cancelaEm: null }, 'cancelada')).toEqual({ atualizar: true, gerar: false })
    expect(acoesCobranca({ temAssinatura: false, cancelaEm: '2026-12-20' }, 'ativa')).toEqual({ atualizar: true, gerar: false })
  })
  it('vencimento sugerido: fim do teste, nunca antes de hoje', () => {
    expect(vencimentoPadrao('2026-12-10', '2026-12-01')).toBe('2026-12-10')
    expect(vencimentoPadrao('2026-11-10', '2026-12-01')).toBe('2026-12-01')
    expect(vencimentoPadrao(null, '2026-12-01')).toBe('2026-12-01')
  })
})

import { acoesSituacao } from '@/lib/plataforma/formatoAdmin'
describe('bloco Situação e Teste da ficha', () => {
  const base = { manualSuspension: false, temAssinatura: true, temPaga: false }
  it('"Estender teste": em teste, ou suspensa pela cobrança sem nenhum pagamento', () => {
    expect(acoesSituacao({ ...base, situacao: 'em_teste' }).estenderTeste).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'suspensa' }).estenderTeste).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'suspensa', temAssinatura: false }).estenderTeste).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'suspensa', temPaga: true }).estenderTeste).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'suspensa', manualSuspension: true }).estenderTeste).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'ativa' }).estenderTeste).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'atrasada' }).estenderTeste).toBe(false)
  })
  it('"Reativar" some onde a API recusaria (a situação segue a cobrança)', () => {
    expect(acoesSituacao({ ...base, situacao: 'suspensa' }).reativar).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'atrasada' }).reativar).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'suspensa', manualSuspension: true }).reativar).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'suspensa', temAssinatura: false }).reativar).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'cancelada' }).reativar).toBe(true)
    expect(acoesSituacao({ ...base, situacao: 'ativa' }).reativar).toBe(false)
    expect(acoesSituacao({ ...base, situacao: 'em_teste' }).reativar).toBe(false)
  })
  it('"Suspender" e "Cancelar" como antes', () => {
    expect(acoesSituacao({ ...base, situacao: 'ativa' })).toMatchObject({ suspender: true, cancelar: true })
    expect(acoesSituacao({ ...base, situacao: 'suspensa' })).toMatchObject({ suspender: false, cancelar: true })
    expect(acoesSituacao({ ...base, situacao: 'cancelada' })).toMatchObject({ suspender: false, cancelar: false })
  })
  it('a ficha usa acoesSituacao e mostra o aviso da API', () => {
    const t = readFileSync(join(process.cwd(), 'src/components/admin/FichaClinica.tsx'), 'utf8')
    expect(t).toContain('acoesSituacao(')
    expect(t).toContain('aviso')
  })
})

describe('telas do Admin mostram a cobrança', () => {
  const ler = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  it('ficha: bloco Cobrança com faturas e os dois botões; link em nova aba com noopener', () => {
    const t = ler('src/components/admin/FichaClinica.tsx')
    for (const s of ['titulo="Cobrança"', 'Abrir fatura', 'Atualizar do Asaas', 'Gerar assinatura', "acao: 'atualizar'", "acao: 'assinatura'", 'target="_blank"', 'noopener', 'rotuloStatusCobranca', 'documentoFinal']) {
      expect(t).toContain(s)
    }
  })
  it('lista: coluna Próxima cobrança', () => {
    const t = ler('src/components/admin/ClinicasClient.tsx')
    expect(t).toContain('Próxima cobrança')
    expect(t).toContain('proximaCobranca')
  })
})
