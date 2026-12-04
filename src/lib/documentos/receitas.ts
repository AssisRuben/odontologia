export interface ItemReceita {
  uso: 'interno' | 'externo'
  medicamento: string
  quantidade: string
  posologia: string
}

export interface ModeloReceita {
  id: string
  rotulo: string
  item: ItemReceita
}

function modelo(
  id: string,
  rotulo: string,
  uso: ItemReceita['uso'],
  medicamento: string,
  quantidade: string,
  posologia: string,
): ModeloReceita {
  return { id, rotulo, item: { uso, medicamento, quantidade, posologia } }
}

// Rascunho: só vai para produção depois da aprovação de um cirurgião-dentista (Task 8).
export const MODELOS_RECEITA: ModeloReceita[] = [
  modelo('dipirona', 'Dipirona 500 mg', 'interno', 'Dipirona sódica 500 mg', '12 comprimidos', 'Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias.'),
  modelo('paracetamol', 'Paracetamol 750 mg', 'interno', 'Paracetamol 750 mg', '12 comprimidos', 'Tomar 1 comprimido de 6 em 6 horas, em caso de dor, por até 3 dias.'),
  modelo('ibuprofeno', 'Ibuprofeno 600 mg', 'interno', 'Ibuprofeno 600 mg', '9 comprimidos', 'Tomar 1 comprimido de 8 em 8 horas, após as refeições, por 3 dias.'),
  modelo('nimesulida', 'Nimesulida 100 mg', 'interno', 'Nimesulida 100 mg', '6 comprimidos', 'Tomar 1 comprimido de 12 em 12 horas, após as refeições, por 3 dias.'),
  modelo('amoxicilina', 'Amoxicilina 500 mg', 'interno', 'Amoxicilina 500 mg', '21 cápsulas', 'Tomar 1 cápsula de 8 em 8 horas, por 7 dias.'),
  modelo('amox-clav', 'Amoxicilina + clavulanato 875/125 mg', 'interno', 'Amoxicilina 875 mg + clavulanato de potássio 125 mg', '14 comprimidos', 'Tomar 1 comprimido de 12 em 12 horas, por 7 dias.'),
  modelo('clindamicina', 'Clindamicina 300 mg (alérgicos à penicilina)', 'interno', 'Cloridrato de clindamicina 300 mg', '28 cápsulas', 'Tomar 1 cápsula de 6 em 6 horas, por 7 dias.'),
  modelo('azitromicina', 'Azitromicina 500 mg (alérgicos à penicilina)', 'interno', 'Azitromicina 500 mg', '3 comprimidos', 'Tomar 1 comprimido ao dia, por 3 dias.'),
  modelo('clorexidina', 'Clorexidina 0,12% (bochecho)', 'externo', 'Digluconato de clorexidina 0,12%', '1 frasco de 250 ml', 'Bochechar 15 ml por 1 minuto, 2 vezes ao dia, por 7 dias. Não engolir.'),
  modelo('triancinolona', 'Triancinolona orabase (afta)', 'externo', 'Triancinolona acetonida 1 mg/g em orabase', '1 bisnaga', 'Aplicar uma fina camada sobre a lesão 3 vezes ao dia, após as refeições.'),
]

export function textoReceita(itens: ItemReceita[]): string {
  const validos = itens.filter((i) => i.medicamento.trim() !== '')
  const blocos: [string, ItemReceita[]][] = [
    ['Uso interno', validos.filter((i) => i.uso === 'interno')],
    ['Uso externo', validos.filter((i) => i.uso === 'externo')],
  ]
  let n = 0
  const partes: string[] = []
  for (const [titulo, lista] of blocos) {
    if (lista.length === 0) continue
    const linhas = lista.map((i) => {
      n += 1
      const med = i.medicamento.trim()
      const qtd = i.quantidade.trim()
      const pos = i.posologia.trim()
      let t = `${n}. ${qtd ? `${med} — ${qtd}` : med}`
      if (pos) t += `\n   ${pos}`
      return t
    })
    partes.push(`${titulo}\n\n${linhas.join('\n\n')}`)
  }
  return partes.join('\n\n')
}

const RADICAIS = [
  'amoxicilina', 'clavulan', 'ampicilina', 'penicilina', 'cefalexina', 'cefadroxila',
  'clindamicina', 'azitromicina', 'claritromicina', 'eritromicina', 'metronidazol',
  'doxiciclina', 'tetraciclina', 'ciprofloxacino', 'levofloxacino', 'sulfametoxazol',
]

export function ehAntimicrobiano(medicamento: string): boolean {
  const s = medicamento.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return RADICAIS.some((r) => s.includes(r))
}
