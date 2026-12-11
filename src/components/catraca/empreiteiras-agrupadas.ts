// Linhas da aba "Empreiteira × função/serviço": filtro por empreiteira, subtotal por obra e empreiteira e total geral.
// Sem dependências do React para poder ser testado no Node (server/catraca-empreiteiras-agrupadas.test.js).

type Registro = Record<string, unknown>

export interface LinhaEmpreiteira {
  tipo: 'grupo' | 'item' | 'total'
  registro: Registro
}

const texto = (v: unknown) => String(v ?? '')
const numero = (v: unknown) => Number(v) || 0

export function empreiteirasDasLinhas(registros: Registro[]): string[] {
  return [...new Set(registros.map((r) => texto(r.empreiteira)))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

function somar(registros: Registro[], base: Registro): Registro {
  return {
    ...base,
    pessoas: registros.reduce((t, r) => t + numero(r.pessoas), 0),
    minutos: registros.reduce((t, r) => t + numero(r.minutos), 0),
    estimada: registros.some((r) => Boolean(r.estimada)),
  }
}

// As linhas já vêm do servidor ordenadas por obra e empreiteira; o subtotal abre cada bloco contíguo.
export function montarLinhasEmpreiteira(registros: Registro[], { empreiteira, agrupar }: { empreiteira: string; agrupar: boolean }): LinhaEmpreiteira[] {
  const filtradas = empreiteira ? registros.filter((r) => texto(r.empreiteira) === empreiteira) : registros
  if (filtradas.length === 0) return []
  const saida: LinhaEmpreiteira[] = []
  if (agrupar) {
    let bloco: Registro[] = []
    const fechar = () => {
      if (!bloco.length) return
      saida.push({ tipo: 'grupo', registro: somar(bloco, { device_id: bloco[0].device_id, obra: bloco[0].obra, empreiteira: bloco[0].empreiteira }) })
      for (const r of bloco) saida.push({ tipo: 'item', registro: r })
      bloco = []
    }
    for (const r of filtradas) {
      const anterior = bloco[0]
      if (anterior && (anterior.device_id !== r.device_id || anterior.empreiteira !== r.empreiteira)) fechar()
      bloco.push(r)
    }
    fechar()
  } else {
    for (const r of filtradas) saida.push({ tipo: 'item', registro: r })
  }
  saida.push({ tipo: 'total', registro: somar(filtradas, {}) })
  return saida
}
