// Posiciona rótulos de valor dos gráficos de curvas sem sobreposição: cada rótulo fica logo acima ou
// abaixo do próprio ponto, nunca em cima de outro rótulo, de uma barra ou da linha de outra curva.

import { formatMonth } from './curvas-formatters'

/** Largura útil de uma folha A4 paisagem (297mm − margens) em px CSS: o SVG impresso fica 1:1. */
export const PRINT_CHART_WIDTH = 1060

export type LabelPoint = { x: number; y: number }
export type LabelLine = Array<LabelPoint | null>
export type LabelRect = { x: number; y: number; width: number; height: number }

export type LabelRequest = {
  key: string
  x: number
  y: number
  text: string
  color: string
  prefer: 'above' | 'below'
  /** Índice em `lines` da curva dona do rótulo (pode ser cruzada só em último caso). */
  line?: number
  /** Distância mínima do ponto até o rótulo (ex.: metade da largura de uma barra). */
  gap?: number
  priority?: number
}

export type PlacedLabel = LabelRect & {
  key: string
  text: string
  color: string
  textX: number
  textY: number
  /** Linha fina do ponto até o rótulo quando ele precisou se afastar; null quando está colado ao ponto. */
  leader: { x1: number; y1: number; x2: number; y2: number } | null
}

export function labelSize(text: string, fontSize: number) {
  return { width: text.length * fontSize * 0.6 + fontSize * 0.7, height: Math.round(fontSize * 1.45) }
}

/** Passo entre meses rotulados para que rótulos vizinhos da mesma curva não se encostem. */
export function labelStep(slotWidth: number, sampleText: string, fontSize: number) {
  return Math.max(1, Math.ceil((labelSize(sampleText, fontSize).width + 4) / Math.max(1, slotWidth)))
}

function overlaps(a: LabelRect, b: LabelRect, pad = 2) {
  return a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad
}

function lineCrosses(line: LabelLine, rect: LabelRect) {
  const left = rect.x - 1
  const right = rect.x + rect.width + 1
  const top = rect.y - 1
  const bottom = rect.y + rect.height + 1
  for (let i = 1; i < line.length; i += 1) {
    const p = line[i - 1]
    const q = line[i]
    if (!p || !q) continue
    const x1 = Math.max(left, Math.min(p.x, q.x))
    const x2 = Math.min(right, Math.max(p.x, q.x))
    if (x1 > x2) continue
    const at = (x: number) => (q.x === p.x ? p.y : p.y + ((x - p.x) * (q.y - p.y)) / (q.x - p.x))
    const ya = at(x1)
    const yb = at(x2)
    if (Math.max(ya, yb) >= top && Math.min(ya, yb) <= bottom) return true
  }
  return false
}

export function placeLabels(
  requests: LabelRequest[],
  options: {
    fontSize: number
    bounds: { left: number; right: number; top: number; bottom: number }
    lines?: LabelLine[]
    obstacles?: LabelRect[]
    levels?: number
  },
): PlacedLabel[] {
  const { fontSize, bounds, lines = [], obstacles = [], levels = 3 } = options
  const placed: PlacedLabel[] = []
  const ordered = [...requests].sort((a, b) => (b.priority || 0) - (a.priority || 0))
  for (const request of ordered) {
    const { width, height } = labelSize(request.text, fontSize)
    const gap = (request.gap ?? 0) + Math.round(fontSize * 0.45)
    const x = Math.max(bounds.left, Math.min(bounds.right - width, request.x - width / 2))
    const other = request.prefer === 'above' ? 'below' : 'above'
    const candidates: LabelRect[] = []
    for (let level = 0; level < levels; level += 1) {
      for (const side of [request.prefer, other]) {
        const offset = gap + level * (height + 3)
        const y = side === 'above' ? request.y - offset - height : request.y + offset
        candidates.push({ x, y, width, height })
      }
    }
    const free = candidates.filter((rect) => (
      rect.y >= bounds.top &&
      rect.y + rect.height <= bounds.bottom &&
      !placed.some((label) => overlaps(label, rect)) &&
      !obstacles.some((obstacle) => overlaps(obstacle, rect, 1)) &&
      lines.every((line, index) => index === request.line || !lineCrosses(line, rect))
    ))
    const ownLine = request.line === undefined ? undefined : lines[request.line]
    const chosen = free.find((rect) => !ownLine || !lineCrosses(ownLine, rect)) || free[0]
    if (!chosen) continue
    const above = chosen.y + chosen.height <= request.y
    const edgeY = above ? chosen.y + chosen.height : chosen.y
    const leader = Math.abs(edgeY - request.y) > gap + 2
      ? { x1: request.x, y1: request.y, x2: Math.max(chosen.x + 4, Math.min(chosen.x + chosen.width - 4, request.x)), y2: edgeY }
      : null
    placed.push({
      leader,
      ...chosen,
      key: request.key,
      text: request.text,
      color: request.color,
      textX: chosen.x + chosen.width / 2,
      textY: chosen.y + chosen.height / 2 + fontSize * 0.36,
    })
  }
  return placed
}

/** Faixa vertical (topo e base) ocupada pelas linhas entre x1 e x2; null quando nenhuma linha passa ali. */
export function linesExtent(lines: LabelLine[], x1: number, x2: number) {
  let top = Infinity
  let bottom = -Infinity
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 1) {
      const p = line[i]
      if (!p) continue
      if (p.x >= x1 && p.x <= x2) {
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
      const q = line[i + 1]
      if (!q) continue
      for (const edge of [x1, x2]) {
        if (edge < Math.min(p.x, q.x) || edge > Math.max(p.x, q.x) || p.x === q.x) continue
        const y = p.y + ((edge - p.x) * (q.y - p.y)) / (q.x - p.x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
  }
  return top === Infinity ? null : { top, bottom }
}

export type LabelColumn = {
  x: number
  /** Em ordem de cima para baixo; `below` vai para baixo das curvas (se não couber, volta para cima). */
  items: Array<{ key: string; text: string; color: string; below?: boolean }>
}

/**
 * Empilha os valores de cada mês numa coluna com o mesmo espaçamento entre todos os rótulos, sempre na
 * mesma ordem: os de cima acima de todas as linhas e os marcados `below` abaixo delas. Assim nenhum
 * rótulo cobre ponto, linha ou outro rótulo, e cada curva tem sempre a mesma posição na pilha.
 */
export function stackLabels(
  columns: LabelColumn[],
  options: {
    fontSize: number
    bounds: { left: number; right: number; top: number; bottom: number }
    lines: LabelLine[]
    obstacles?: LabelRect[]
  },
): PlacedLabel[] {
  const { fontSize, bounds, lines, obstacles = [] } = options
  const spacing = Math.max(3, Math.round(fontSize * 0.3))
  const height = labelSize('0', fontSize).height
  const stackHeight = (count: number) => count * height + Math.max(0, count - 1) * spacing
  const placed: PlacedLabel[] = []
  for (const column of columns) {
    if (!column.items.length) continue
    const width = Math.max(...column.items.map((item) => labelSize(item.text, fontSize).width))
    const x = Math.max(bounds.left, Math.min(bounds.right - width, column.x - width / 2))
    const extent = linesExtent(lines, x - 2, x + width + 2)
    if (!extent) continue
    let above = column.items.filter((item) => !item.below)
    let below = column.items.filter((item) => item.below)
    const aboveFits = (count: number) => extent.top - spacing - stackHeight(count) >= bounds.top
    const belowFits = (count: number) => extent.bottom + spacing + stackHeight(count) <= bounds.bottom
    if (below.length && !belowFits(below.length) && aboveFits(above.length + below.length)) {
      above = [...above, ...below]
      below = []
    }
    if (above.length && !aboveFits(above.length) && belowFits(above.length + below.length)) {
      below = [...above, ...below]
      above = []
    }
    const stackAt = (items: LabelColumn['items'], top: number) => items.map((item, index) => ({ x, y: top + index * (height + spacing), width, height, item }))
    const rects = [
      ...(above.length && aboveFits(above.length) ? stackAt(above, extent.top - spacing - stackHeight(above.length)) : []),
      ...(below.length && belowFits(below.length) ? stackAt(below, extent.bottom + spacing) : []),
    ].filter((rect) => !placed.some((label) => overlaps(label, rect)) && !obstacles.some((obstacle) => overlaps(obstacle, rect)))
    rects.forEach(({ item, ...rect }) => placed.push({
      ...rect,
      key: item.key,
      text: item.text,
      color: item.color,
      textX: rect.x + rect.width / 2,
      textY: rect.y + rect.height / 2 + fontSize * 0.36,
      leader: null,
    }))
  }
  return placed
}

export type MeasurementMarkerInput = {
  x: number
  top: number
  bottom: number
  month: string
  fontSize: number
  lines: LabelLine[]
  /** Rótulos de valor já posicionados: o texto da linha desvia deles. */
  avoid?: LabelRect[]
}

/**
 * Onde vai o texto vertical da última medição: à esquerda ou à direita da linha, embaixo ou no alto,
 * afastando-se aos poucos se preciso — a primeira posição em que o texto não cruza curva nem rótulo.
 * Se o texto completo não couber na altura do gráfico, usa uma versão mais curta.
 */
export function measurementMarkerLayout({ x, top, bottom, month, fontSize, lines, avoid = [] }: MeasurementMarkerInput) {
  const textLengthOf = (value: string) => value.length * fontSize * 0.56
  const text = [`Última medição · ${formatMonth(month)}`, 'Última medição', 'Últ. medição']
    .find((value) => textLengthOf(value) <= bottom - top - 8) || 'Últ. medição'
  const textLength = textLengthOf(text)
  const width = fontSize * 1.3 + 2
  const options: Array<{ atBottom: boolean; textX: number; textY: number; rect: LabelRect }> = []
  for (let shift = 0; shift <= fontSize * 6; shift += 4) {
    for (const right of [false, true]) {
      for (const atBottom of [true, false]) {
        const textY = atBottom ? bottom - 4 : top + 4
        const rectX = right ? x + shift : x - width - shift
        const rect: LabelRect = { x: rectX, y: atBottom ? textY - textLength : textY, width, height: textLength }
        options.push({ atBottom, textX: rectX + fontSize * 1.05, textY, rect })
      }
    }
  }
  const free = (option: (typeof options)[number]) => (
    lines.every((line) => !lineCrosses(line, option.rect)) && avoid.every((label) => !overlaps(label, option.rect, 1))
  )
  const chosen = options.find(free) || options.find((option) => avoid.every((label) => !overlaps(label, option.rect, 1))) || options[0]
  return { text, textX: chosen.textX, textY: chosen.textY, atBottom: chosen.atBottom, rect: chosen.rect }
}
