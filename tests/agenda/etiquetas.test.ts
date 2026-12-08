import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CORES_ETIQUETA,
  ETIQUETAS_PADRAO,
  MAX_ETIQUETAS,
  PALETA_ETIQUETAS,
  alternarEtiqueta,
  alternarPreservando,
  corPadraoNova,
  etiquetasDaConsulta,
  filtrarPorEtiqueta,
  filtroValido,
  marcasDoBloco,
  mensagemErroEtiquetas,
  reservaDasMarcas,
  rotuloEtiquetas,
  validarNomeEtiqueta,
  type Etiqueta,
} from '@/lib/agenda/etiquetas'

const et = (id: string, name: string, color: Etiqueta['color'] = 'azul'): Etiqueta => ({
  id,
  clinic_id: 'c1',
  name,
  color,
})

describe('etiquetasDaConsulta', () => {
  const lista = [et('1', 'Retorno'), et('2', 'Cirurgia'), et('3', 'Urgência'), et('4', 'Ligar')]
  const porId = new Map(lista.map((e) => [e.id, e]))

  it('ordena por nome (pt-BR)', () => {
    const r = etiquetasDaConsulta({ tag_ids: ['1', '2', '3', '4'] }, porId)
    expect(r.map((e) => e.name)).toEqual(['Cirurgia', 'Ligar', 'Retorno', 'Urgência'])
  })

  it('ignora ids desconhecidos e ausência de tag_ids', () => {
    expect(etiquetasDaConsulta({ tag_ids: ['2', 'x'] }, porId).map((e) => e.name)).toEqual(['Cirurgia'])
    expect(etiquetasDaConsulta({}, porId)).toEqual([])
  })
})

describe('marcasDoBloco', () => {
  it('mostra até 3 e conta o resto', () => {
    const l = ['A', 'B', 'C', 'D', 'E'].map((n) => et(n, n))
    const r = marcasDoBloco(l)
    expect(r.visiveis).toHaveLength(3)
    expect(r.resto).toBe(2)
    expect(marcasDoBloco(l.slice(0, 2)).resto).toBe(0)
  })
})

describe('filtrarPorEtiqueta', () => {
  const apts = [{ id: 'a', tag_ids: ['t1'] }, { id: 'b', tag_ids: ['t2'] }, { id: 'c' }]
  it('null devolve tudo', () => {
    expect(filtrarPorEtiqueta(apts, null)).toHaveLength(3)
  })
  it('com filtro ativo, consulta sem tag_ids some', () => {
    expect(filtrarPorEtiqueta(apts, 't1').map((a) => a.id)).toEqual(['a'])
  })
})

describe('filtroValido', () => {
  it('devolve null se a etiqueta foi excluída', () => {
    expect(filtroValido('t9', [et('t1', 'A')])).toBeNull()
    expect(filtroValido('t1', [et('t1', 'A')])).toBe('t1')
    expect(filtroValido(null, [])).toBeNull()
  })
})

describe('validarNomeEtiqueta', () => {
  const existentes = [et('1', 'Cirurgia')]
  it('rejeita vazio', () => {
    expect(validarNomeEtiqueta('   ', existentes)).toEqual({ ok: false, erro: 'Informe o nome da etiqueta.' })
  })
  it('rejeita mais de 30 caracteres', () => {
    expect(validarNomeEtiqueta('a'.repeat(31), existentes)).toEqual({ ok: false, erro: 'Use até 30 caracteres.' })
    expect(validarNomeEtiqueta('a'.repeat(30), existentes).ok).toBe(true)
  })
  it('rejeita duplicado ignorando caixa e espaços, exceto o próprio id', () => {
    expect(validarNomeEtiqueta(' cirurgia ', existentes)).toEqual({
      ok: false,
      erro: 'Já existe uma etiqueta com esse nome.',
    })
    expect(validarNomeEtiqueta(' cirurgia ', existentes, '1')).toEqual({ ok: true, nome: 'cirurgia' })
  })
})

describe('alternarEtiqueta', () => {
  it('adiciona e remove', () => {
    expect(alternarEtiqueta([], 'a').ids).toEqual(['a'])
    expect(alternarEtiqueta(['a', 'b'], 'a').ids).toEqual(['b'])
  })
  it('para em 10', () => {
    const dez = Array.from({ length: MAX_ETIQUETAS }, (_, i) => `t${i}`)
    const r = alternarEtiqueta(dez, 'novo')
    expect(r.ids).toEqual(dez)
    expect(r.erro).toBe('Use até 10 etiquetas por consulta.')
    expect(alternarEtiqueta(dez, 't0').erro).toBeUndefined()
  })
})

describe('constantes', () => {
  it('ETIQUETAS_PADRAO segue a lista combinada', () => {
    expect(ETIQUETAS_PADRAO).toEqual([
      { name: 'Cirurgia', color: 'vermelho' },
      { name: 'Urgência', color: 'rosa' },
      { name: 'Encaixe', color: 'laranja' },
      { name: 'Primeira consulta', color: 'azul' },
      { name: 'Retorno', color: 'verde' },
      { name: 'Ligar', color: 'roxo' },
      { name: 'Prótese', color: 'ouro' },
    ])
  })

  it('CORES_ETIQUETA bate com o CHECK do SQL e com a paleta', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/2026-12-04-etiquetas-consulta.sql'), 'utf8').replace(/\r\n/g, '\n')
    const m = sql.match(/color\s+TEXT NOT NULL CHECK \(color IN \(([^)]*)\)\)/)
    expect(m).not.toBeNull()
    const chaves = [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1])
    expect(CORES_ETIQUETA).toEqual(chaves)
    expect(Object.keys(PALETA_ETIQUETAS).sort()).toEqual([...chaves].sort())
  })
})

describe('corPadraoNova', () => {
  it('sem etiquetas, a primeira cor da paleta', () => {
    expect(corPadraoNova([])).toBe('vermelho')
  })

  it('a primeira cor ainda não usada, na ordem da paleta', () => {
    expect(corPadraoNova([et('1', 'A', 'vermelho'), et('2', 'B', 'ouro')])).toBe('laranja')
    const padrao = ETIQUETAS_PADRAO.map((p, i) => et(String(i), p.name, p.color))
    expect(corPadraoNova(padrao)).toBe('grafite')
  })

  it('todas usadas: a menos usada (empate pela ordem da paleta)', () => {
    const todas = CORES_ETIQUETA.map((c, i) => et(String(i), c, c))
    expect(corPadraoNova(todas)).toBe('vermelho')
    expect(corPadraoNova([...todas, et('x', 'X', 'vermelho')])).toBe('laranja')
  })
})

describe('alternarPreservando', () => {
  const conhecidos = new Set(['a', 'b', 'c'])

  it('mantém ids desconhecidos ao marcar e ao desmarcar', () => {
    expect(alternarPreservando(['x', 'a'], conhecidos, 'b')).toEqual({ ids: ['x', 'a', 'b'] })
    expect(alternarPreservando(['x', 'a', 'b'], conhecidos, 'a')).toEqual({ ids: ['x', 'b'] })
  })

  it('marca um id que a lista ainda não tem (recém-criado) sem perder os outros', () => {
    expect(alternarPreservando(['x', 'a'], new Set(), 'novo')).toEqual({ ids: ['x', 'a', 'novo'] })
  })

  it('não duplica: desmarca o id mesmo que ele não esteja na lista', () => {
    expect(alternarPreservando(['x', 'a'], conhecidos, 'x')).toEqual({ ids: ['a'] })
  })

  it('o limite de 10 conta só os ids conhecidos', () => {
    const dez = Array.from({ length: 10 }, (_, i) => `k${i}`)
    const todos = new Set([...dez, 'novo'])
    const valor = ['velho1', 'velho2', ...dez.slice(0, 9)]
    expect(alternarPreservando(valor, todos, 'k9').ids).toEqual([...valor, 'k9'])
    const r = alternarPreservando([...valor, 'k9'], todos, 'novo')
    expect(r.erro).toMatch(/até 10/)
    expect(r.ids).toEqual([...valor, 'k9'])
  })
})

describe('reservaDasMarcas', () => {
  it('sem etiquetas não reserva nada', () => {
    expect(reservaDasMarcas(0, 0)).toBe(0)
  })

  it('cresce com o número de marquinhas', () => {
    const um = reservaDasMarcas(1, 0)
    const dois = reservaDasMarcas(2, 0)
    const tres = reservaDasMarcas(3, 0)
    expect(um).toBeGreaterThan(0)
    expect(dois - um).toBe(10) // 7 px da marquinha + 3 px de espaço
    expect(tres - dois).toBe(10)
  })

  it('"+N" reserva mais, conforme os dígitos', () => {
    const tres = reservaDasMarcas(3, 0)
    const mais1 = reservaDasMarcas(3, 1)
    const mais7 = reservaDasMarcas(3, 7)
    expect(mais1).toBeGreaterThan(tres)
    expect(mais7).toBe(mais1) // ainda um dígito ("+7")
    expect(reservaDasMarcas(3, 10)).toBeGreaterThan(mais1) // "+10"
  })

  it('cobre a área ocupada: margem direita, marquinhas e "+N"', () => {
    // 1 (além do recuo do bloco) + 3×7 + 2×3 (marquinhas) + 4 + 2×7 ("+1") + 4 (contorno e folga) = 50
    expect(reservaDasMarcas(3, 1)).toBe(50)
  })
})

describe('mensagemErroEtiquetas', () => {
  it('etiquetas_demais vira o limite de 10', () => {
    expect(mensagemErroEtiquetas('etiquetas_demais')).toBe('Use até 10 etiquetas por consulta.')
    expect(mensagemErroEtiquetas('P0001: etiquetas_demais (contexto)')).toBe('Use até 10 etiquetas por consulta.')
  })

  it('etiqueta_de_outra_clinica pede para recarregar', () => {
    expect(mensagemErroEtiquetas('etiqueta_de_outra_clinica')).toBe(
      'Uma das etiquetas não é desta clínica. Recarregue a agenda e tente de novo.',
    )
  })

  it('outros erros: null (a tela usa a mensagem dela)', () => {
    expect(mensagemErroEtiquetas('duplicate key value violates unique constraint')).toBeNull()
    expect(mensagemErroEtiquetas('')).toBeNull()
  })
})

describe('rotuloEtiquetas', () => {
  it('lista os nomes depois de "Etiquetas:"', () => {
    expect(rotuloEtiquetas([et('1', 'Cirurgia'), et('2', 'Ligar')])).toBe('Etiquetas: Cirurgia, Ligar')
  })

  it('vazio quando não há etiquetas', () => {
    expect(rotuloEtiquetas([])).toBe('')
  })
})

describe('PALETA_ETIQUETAS: contraste', () => {
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }

  it.each(CORES_ETIQUETA)('%s tem pelo menos 3:1 contra o contorno branco', (cor) => {
    const contraste = 1.05 / (lum(PALETA_ETIQUETAS[cor].hex) + 0.05)
    expect(contraste).toBeGreaterThanOrEqual(3)
  })
})
