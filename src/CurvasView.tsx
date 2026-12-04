import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ChangeEvent, CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  ChevronDown,
  CircleHelp,
  Eye,
  EyeOff,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react'
import { CumulativeDeviationChart } from './components/curvas/CumulativeDeviationChart'
import { MonthlyAdvanceCharts } from './components/curvas/MonthlyAdvanceCharts'
import { formatMonth, formatPercent, formatSignedPercent } from './lib/curvas-formatters'
import { PRINT_CHART_WIDTH, labelStep, stackLabels } from './lib/curvas-labels'
import { MeasurementMarker } from './components/curvas/MeasurementMarker'
import type { LabelColumn, LabelLine } from './lib/curvas-labels'
import './CurvasView.css'

type CurvePerspective = 'physical' | 'monetary'
type CurveKind = 'base' | 'planned' | 'actual' | 'manual'
type CurveStyle = 'solid' | 'dashed' | 'dotted' | 'dottedWide'
type CurveComparisonRole = 'reference' | 'comparison'
type CurveCalculation = 'sfhProjection'

type CurvePoint = {
  date: string
  value: number | null
}

export type CurveDefinition = {
  id: string
  label: string
  perspective: CurvePerspective
  kind: CurveKind
  color: string
  style: CurveStyle
  visible: boolean
  origin: 'prevision' | 'manual'
  sourceProjectName?: string
  metricLabel?: string
  comparisonGroupId?: string
  comparisonRole?: CurveComparisonRole
  calculation?: CurveCalculation
  points?: CurvePoint[]
}

type CurveComparisonGroup = {
  id: string
  label: string
}

type CurveSeries = CurveDefinition & {
  points: CurvePoint[]
  displayLabel: string
}

type Props = {
  projectId: string
  projectName: string
  records: Array<Record<string, any>>
  baselineCurves?: Array<Record<string, any>>
  loading?: boolean
  allowedImportedEnterprises?: string[] | null
}

type BaselineCurvePoint = {
  data: string
  fisico: number | null
  financeiro: number | null
}

type BaselineCurve = {
  id: string
  nome: string | null
  descricao: string | null
  criada_em: string | null
  restaurada_em: string | null
  ativa: boolean
  versao_lob_id: string | null
  pontos: BaselineCurvePoint[]
}

type Range = { start: number; end: number }

const CURVE_STYLES: Array<{ value: CurveStyle; label: string; dash: string }> = [
  { value: 'solid', label: 'Sólido', dash: 'none' },
  { value: 'dashed', label: 'Tracejado', dash: '8 5' },
  { value: 'dotted', label: 'Pontilhado', dash: '2 5' },
  { value: 'dottedWide', label: 'Pontilhado largo', dash: '2 8' },
]

const DEFAULT_CURVES: CurveDefinition[] = [
  {
    id: 'physical-base',
    label: 'Físico · Linha de base',
    perspective: 'physical',
    kind: 'base',
    color: '#0f766e',
    style: 'solid',
    visible: true,
    origin: 'prevision',
  },
  {
    id: 'physical-planned',
    label: 'Físico · Previsto',
    perspective: 'physical',
    kind: 'planned',
    color: '#16a34a',
    style: 'dashed',
    visible: true,
    origin: 'prevision',
  },
  {
    id: 'physical-actual',
    label: 'Físico · Realizado',
    perspective: 'physical',
    kind: 'actual',
    color: '#2563eb',
    style: 'solid',
    visible: true,
    origin: 'prevision',
  },
  {
    id: 'monetary-base',
    label: 'Financeiro · Linha de base',
    perspective: 'monetary',
    kind: 'base',
    color: '#b45309',
    style: 'solid',
    visible: true,
    origin: 'prevision',
  },
  {
    id: 'monetary-planned',
    label: 'Financeiro · Previsto / Orçado',
    perspective: 'monetary',
    kind: 'planned',
    color: '#dc2626',
    style: 'dashed',
    visible: true,
    origin: 'prevision',
  },
  {
    id: 'monetary-actual',
    label: 'Financeiro · Realizado',
    perspective: 'monetary',
    kind: 'actual',
    color: '#9333ea',
    style: 'solid',
    visible: true,
    origin: 'prevision',
  },
]

const PREVISION_KIND_LABEL: Partial<Record<CurveKind, string>> = { base: 'Linha de base', planned: 'Previsto', actual: 'Realizado' }

const CURVE_KIND_RANK: Partial<Record<CurveKind, number>> = { base: 0, planned: 1, actual: 2 }

const IMPORTED_CURVE_COLORS = ['#7c3aed', '#ea580c', '#0891b2', '#be123c', '#65a30d', '#475569']

function normalizePerspective(value: unknown): CurvePerspective {
  const normalized = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  return normalized.includes('financ') || normalized.includes('monet') ? 'monetary' : 'physical'
}

function monthKey(value: unknown) {
  const text = String(value || '').trim()
  const match = text.match(/^(\d{4})-(\d{2})/)
  return match ? `${match[1]}-${match[2]}` : ''
}

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function normalizeValue(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.abs(number) > 1.5 ? number / 100 : number
}

function formatInputValue(value: number | null) {
  return value === null ? '' : (value * 100).toFixed(2).replace('.', ',')
}

function parseInputValue(value: string) {
  const text = value.trim().replace('%', '').replace(/\s/g, '').replace(',', '.')
  if (!text) return null
  const number = Number(text)
  if (!Number.isFinite(number)) return null
  return Math.max(0, Math.min(1.5, number > 1.5 ? number / 100 : number))
}

function identityKey(value: unknown) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

function importedMonthKey(value: unknown) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(Date.UTC(1899, 11, 30) + value * 86400000)
    if (!Number.isNaN(parsed.getTime())) return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`
  }
  const text = String(value || '').trim()
  const iso = text.match(/^(\d{4})[-/](\d{1,2})/)
  if (iso) return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}`
  const brazilian = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (brazilian) return `${brazilian[3]}-${String(Number(brazilian[2])).padStart(2, '0')}`
  return ''
}

async function importedCurveRows(buffer: ArrayBuffer) {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
  const firstSheet = workbook.SheetNames[0] ? workbook.Sheets[workbook.SheetNames[0]] : null
  if (!firstSheet) throw new Error('A planilha não possui nenhuma aba para importar.')
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: null, raw: true })
  if (!rows.length) throw new Error('A planilha está vazia.')

  const keys = Object.keys(rows[0])
  const findColumn = (expected: string[]) => keys.find((key) => expected.includes(identityKey(key)))
  const projectColumn = findColumn(['empreendimento', 'projeto', 'obra', 'empresa', 'cliente'])
  const dateColumn = findColumn(['data', 'mes', 'mesreferencia'])
  const versionColumn = findColumn(['versao', 'curva', 'nomecurva', 'cenario'])
  const valueColumn = findColumn(['obrareal', 'obrarealpercent', 'realizado', 'realizadofisico', 'fisico', 'financeiro', 'financeiropercent', 'valor', 'valorpercentual', 'percentual', 'percentualrealizado', 'percentualprevisto'])
  const perspectiveColumn = findColumn(['perspectiva', 'tipo', 'natureza', 'indicador'])
  if (!dateColumn || !versionColumn || !valueColumn) {
    throw new Error('Colunas não identificadas. Use: Empreendimento (opcional), Data, Versão e Valor/Percentual.')
  }

  const grouped = new Map<string, { enterprise: string; label: string; perspective: CurvePerspective; metricLabel: string; points: CurvePoint[] }>()
  let matchingRows = 0
  let invalidRows = 0
  rows.forEach((row) => {
    matchingRows += 1
    const date = importedMonthKey(row[dateColumn])
    const label = String(row[versionColumn] || '').trim()
    const enterprise = String(projectColumn ? row[projectColumn] || '' : '').trim() || 'Empreendimento importado'
    const perspectiveText = String(perspectiveColumn ? row[perspectiveColumn] || '' : `${valueColumn}`).trim()
    const perspective = normalizePerspective(perspectiveText)
    const metricLabel = perspectiveText || (perspective === 'monetary' ? 'Financeiro' : 'Físico')
    if (!date || !label) {
      invalidRows += 1
      return
    }
    const key = `${identityKey(enterprise)}::${identityKey(label)}::${perspective}`
    const current = grouped.get(key) || { enterprise, label, perspective, metricLabel, points: [] }
    current.points.push({ date, value: normalizeValue(row[valueColumn]) })
    grouped.set(key, current)
  })
  if (!matchingRows) throw new Error('Nenhuma linha válida foi encontrada na planilha.')
  if (!grouped.size) throw new Error('As linhas importadas não possuem versão e data válidas.')

  return {
    curves: [...grouped.values()].map(({ enterprise, label, perspective, metricLabel, points }) => ({
      enterprise,
      label,
      perspective,
      metricLabel,
      points: [...new Map(points.map((point) => [point.date, point])).values()].sort((left, right) => left.date.localeCompare(right.date)),
    })),
    matchingRows,
    invalidRows,
  }
}

function ManualCurveCell({
  value,
  label,
  onCommit,
}: {
  value: number | null
  label: string
  onCommit: (value: number | null) => void
}) {
  const [raw, setRaw] = useState(() => formatInputValue(value))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setRaw(formatInputValue(value))
  }, [value])

  function commit() {
    const text = raw.trim()
    if (!text || text === '—') {
      onCommit(null)
      setRaw('')
      return
    }
    const parsed = parseInputValue(text)
    if (parsed === null) {
      setRaw(formatInputValue(value))
      return
    }
    onCommit(parsed)
    setRaw(formatInputValue(parsed))
  }

  return (
    <input
      ref={inputRef}
      aria-label={label}
      inputMode="decimal"
      value={raw}
      placeholder="—"
      onChange={(event) => setRaw(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit()
          inputRef.current?.blur()
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setRaw(formatInputValue(value))
          inputRef.current?.blur()
        }
      }}
    />
  )
}

function curveDash(style: CurveStyle) {
  return CURVE_STYLES.find((item) => item.value === style)?.dash || 'none'
}

function curveStyleLabel(style: CurveStyle) {
  return CURVE_STYLES.find((item) => item.value === style)?.label || 'Sólido'
}

function isRepeatedActualValue(curve: CurveSeries, rangeStart: number, pointIndex: number) {
  if (curve.kind !== 'actual') return false
  const absoluteIndex = rangeStart + pointIndex
  if (absoluteIndex <= 0) return false
  const current = curve.points[absoluteIndex]?.value
  const previous = curve.points[absoluteIndex - 1]?.value
  return current !== null && current !== undefined && previous !== null && previous !== undefined && Math.abs(current - previous) < 0.0005
}

function sanitizeCurves(value: unknown): CurveDefinition[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): CurveDefinition[] => {
    if (!item || typeof item !== 'object') return []
    const raw = item as Partial<CurveDefinition>
    if (!raw.id || !raw.label) return []
    const origin = raw.origin === 'manual' ? 'manual' : 'prevision'
    const kind: CurveKind = raw.kind === 'manual' ? 'manual' : raw.kind === 'planned' ? 'planned' : raw.kind === 'actual' ? 'actual' : 'base'
    const points = Array.isArray(raw.points)
      ? raw.points.flatMap((point): CurvePoint[] => {
          if (!point || typeof point !== 'object') return []
          const rawPoint = point as Partial<CurvePoint>
          const date = monthKey(rawPoint.date)
          if (!date) return []
          return [{ date, value: normalizeValue(rawPoint.value) }]
        })
      : undefined
    return [{
      id: String(raw.id),
      label: String(raw.label),
      perspective: raw.perspective === 'monetary' ? 'monetary' : 'physical',
      kind,
      color: /^#[0-9a-f]{6}$/i.test(String(raw.color || '')) ? String(raw.color) : '#0f766e',
      style: CURVE_STYLES.some((item) => item.value === raw.style) ? raw.style as CurveStyle : 'solid',
      visible: raw.visible !== false,
      origin,
      ...(origin === 'manual' && raw.sourceProjectName ? { sourceProjectName: String(raw.sourceProjectName) } : {}),
      ...(origin === 'manual' && raw.metricLabel ? { metricLabel: String(raw.metricLabel) } : {}),
      ...(origin === 'manual' && raw.comparisonGroupId ? { comparisonGroupId: String(raw.comparisonGroupId) } : {}),
      ...(origin === 'manual' && raw.comparisonRole === 'reference' ? { comparisonRole: 'reference' as const } : origin === 'manual' ? { comparisonRole: 'comparison' as const } : {}),
      ...(origin === 'manual' && raw.calculation === 'sfhProjection' ? { calculation: 'sfhProjection' as const } : {}),
      ...(points ? { points } : {}),
    }]
  })
}

function sanitizeComparisonGroups(value: unknown): CurveComparisonGroup[] {
  if (!Array.isArray(value)) return []
  const groups = value.flatMap((item): CurveComparisonGroup[] => {
    if (!item || typeof item !== 'object') return []
    const raw = item as Partial<CurveComparisonGroup>
    const id = String(raw.id || '').trim()
    const label = String(raw.label || '').trim()
    return id && label ? [{ id, label }] : []
  })
  return [...new Map(groups.map((group) => [group.id, group])).values()]
}

function migrateImportedComparisonGroups(curves: CurveDefinition[]) {
  const imported = curves.filter((curve) => curve.origin === 'manual' && curve.id.startsWith('manual-import-'))
  if (!imported.length) return { curves, groups: [] as CurveComparisonGroup[] }

  const groupSpecs = [
    { id: 'comparison-import-engineering', label: 'Engenharia', matches: (curve: CurveDefinition) => !identityKey(curve.label).includes('sfh') },
    { id: 'comparison-import-sfh', label: 'SFH', matches: (curve: CurveDefinition) => identityKey(curve.label).includes('sfh') },
  ]
  const groups = groupSpecs.filter((group) => imported.some(group.matches)).map(({ id, label }) => ({ id, label }))
  const importedIds = new Set(imported.map((curve) => curve.id))
  const nextCurves = curves.map((curve) => {
    if (!importedIds.has(curve.id)) return curve
    const group = groupSpecs.find((item) => item.matches(curve))
    if (!group) return curve
    return {
      ...curve,
      comparisonGroupId: group.id,
      comparisonRole: identityKey(curve.label).includes('realizado') ? 'reference' as const : 'comparison' as const,
    }
  })
  return { curves: nextCurves, groups }
}

function ensureSfhProjection(curves: CurveDefinition[], groups: CurveComparisonGroup[]): CurveDefinition[] {
  const sfhGroup = groups.find((group) => identityKey(group.label).includes('sfh'))
  if (!sfhGroup) return curves
  const reference = curves.find((curve) => (
    curve.origin === 'manual' &&
    curve.comparisonGroupId === sfhGroup.id &&
    curve.comparisonRole === 'reference'
  ))
  if (!reference) return curves

  const existing = curves.find((curve) => (
    curve.calculation === 'sfhProjection' ||
    (
      curve.origin === 'manual' &&
      curve.comparisonGroupId === sfhGroup.id &&
      identityKey(curve.label).includes('sfh') &&
      identityKey(curve.label).includes('projec')
    )
  ))
  if (existing) {
    return curves.map((curve) => curve.id === existing.id ? {
      ...curve,
      label: 'Projetada SFH',
      comparisonGroupId: sfhGroup.id,
      comparisonRole: 'comparison' as const,
      calculation: 'sfhProjection' as const,
    } : curve)
  }

  return [...curves, {
    id: 'calculated-sfh-projection',
    label: 'Projetada SFH',
    perspective: 'physical',
    kind: 'manual',
    color: '#65a30d',
    style: 'dotted',
    visible: true,
    origin: 'manual',
    comparisonGroupId: sfhGroup.id,
    comparisonRole: 'comparison',
    calculation: 'sfhProjection',
    points: [],
  }]
}

function projectedSfhPoints(
  months: string[],
  actualPoints: CurvePoint[],
  plannedPoints: CurvePoint[],
  currentMonth: string,
) {
  let lastActualIndex = -1
  for (let index = 0; index < months.length; index += 1) {
    if (months[index] <= currentMonth && actualPoints[index]?.value !== null && actualPoints[index]?.value !== undefined) {
      lastActualIndex = index
    }
  }
  const result = months.map((date) => ({ date, value: null as number | null }))
  if (lastActualIndex < 0) return result

  const lastActual = actualPoints[lastActualIndex].value
  if (lastActual === null) return result
  result[lastActualIndex].value = lastActual

  let previousPlanned: number | null = null
  for (let index = lastActualIndex; index >= 0; index -= 1) {
    const value = plannedPoints[index]?.value
    if (value !== null && value !== undefined) {
      previousPlanned = value
      break
    }
  }
  const increments = months.map(() => 0)
  for (let index = lastActualIndex + 1; index < months.length; index += 1) {
    const currentPlanned = plannedPoints[index]?.value
    if (currentPlanned === null || currentPlanned === undefined) continue
    if (previousPlanned !== null) increments[index] = Math.max(0, currentPlanned - previousPlanned)
    previousPlanned = currentPlanned
  }
  const totalRemainingPlanned = increments.reduce((total, value) => total + value, 0)
  if (totalRemainingPlanned <= 0) return result

  const balance = Math.max(0, 1 - lastActual)
  let accumulatedProjection = lastActual
  for (let index = lastActualIndex + 1; index < months.length; index += 1) {
    accumulatedProjection += balance * (increments[index] / totalRemainingPlanned)
    result[index].value = Math.min(1, accumulatedProjection)
  }
  return result
}

function sanitizeBaselineCurves(value: unknown): BaselineCurve[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): BaselineCurve[] => {
    if (!item || typeof item !== 'object' || !(item as any).id) return []
    const raw = item as Record<string, any>
    const pontos = Array.isArray(raw.pontos)
      ? raw.pontos.flatMap((point: any): BaselineCurvePoint[] => {
          const data = monthKey(point?.data)
          if (!data) return []
          return [{
            data,
            fisico: normalizeValue(point?.fisico),
            financeiro: normalizeValue(point?.financeiro),
          }]
        })
      : []
    return [{
      id: String(raw.id),
      nome: raw.nome ? String(raw.nome) : null,
      descricao: raw.descricao ? String(raw.descricao) : null,
      criada_em: raw.criada_em ? String(raw.criada_em) : null,
      restaurada_em: raw.restaurada_em ? String(raw.restaurada_em) : null,
      ativa: Boolean(raw.ativa),
      versao_lob_id: raw.versao_lob_id ? String(raw.versao_lob_id) : null,
      pontos,
    }]
  })
}

function formatBaselineDate(value: string | null) {
  if (!value) return ''
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function baselineDisplayName(baseline: BaselineCurve | null) {
  if (!baseline) return 'Linha de base'
  const name = baseline.nome || `Linha de base ${baseline.id}`
  return `${name}${baseline.criada_em ? ` · ${formatBaselineDate(baseline.criada_em)}` : ''}`
}

function baselineOptionLabel(baseline: BaselineCurve) {
  const pointsCount = (baseline.pontos || []).length
  const status = baseline.ativa
    ? 'ativa'
    : pointsCount > 0
      ? `${pointsCount} meses`
      : 'espelho base ativa'
  return `${baselineDisplayName(baseline)} (${status})`
}

function persistableCurves(curves: CurveDefinition[]) {
  return curves.map((curve) => {
    const { points, ...base } = curve
    return curve.origin === 'manual' ? { ...base, points: points || [] } : base
  })
}

function getPrevisionValue(record: Record<string, any> | undefined, kind: CurveKind) {
  if (!record || kind === 'manual') return null
  const names = kind === 'base'
    ? ['curva_base', 'base_acumulada']
    : kind === 'planned'
      ? ['curva_prevista', 'previsto_acumulado']
      : ['curva_realizada', 'realizado_acumulado']
  for (const name of names) {
    const value = normalizeValue(record[name])
    if (value !== null) return value
  }
  return null
}

function buildPath(points: CurvePoint[], x: (index: number) => number, y: (value: number) => number) {
  let path = ''
  let connected = false
  points.forEach((point, index) => {
    if (point.value === null) {
      connected = false
      return
    }
    path += `${connected ? 'L' : 'M'}${x(index).toFixed(1)} ${y(point.value).toFixed(1)} `
    connected = true
  })
  return path.trim()
}

function CurveChart({
  months,
  series,
  range,
  onZoom,
  onResetZoom,
  showMarkers,
  showValues,
  focusedId,
  onFocus,
  chartHeight = 230,
  printMode = false,
  measurementMonth = null,
}: {
  months: string[]
  series: CurveSeries[]
  range: Range
  onZoom: (next: Range) => void
  onResetZoom: () => void
  showMarkers: boolean
  showValues: boolean
  focusedId: string | null
  onFocus: (id: string | null) => void
  chartHeight?: number
  printMode?: boolean
  /** Último mês com medição (o mesmo do desvio acumulado), marcado com uma linha vertical. */
  measurementMonth?: string | null
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(900)
  const [height, setHeight] = useState(chartHeight)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [hoverY, setHoverY] = useState<number | null>(null)
  const [dragBand, setDragBand] = useState<{ start: number; end: number } | null>(null)
  const dragRef = useRef<{ pixel: number; index: number } | null>(null)
  const windowMonths = months.slice(range.start, range.end + 1)
  const visibleSeries = series.filter((item) => item.visible && item.points.some((point) => point.value !== null))
  const W = printMode ? PRINT_CHART_WIDTH : Math.max(500, width)
  const H = Math.max(180, chartHeight || height)
  const margin = { top: 20, right: 24, bottom: printMode ? 60 : showValues ? 46 : 38, left: printMode ? 66 : 58 }
  const chartWidth = W - margin.left - margin.right
  const innerChartPlotHeight = H - margin.top - margin.bottom
  // Cada mês no centro da sua faixa: o primeiro não encosta nos rótulos do eixo Y.
  const x = (index: number) => margin.left + ((index + 0.5) * chartWidth) / Math.max(1, windowMonths.length)
  const allValues = visibleSeries.flatMap((item) => item.points.slice(range.start, range.end + 1).flatMap((point) => point.value === null ? [] : [point.value]))
  const maxValue = Math.max(1, ...allValues, 0.05)
  const topValue = Math.min(1.5, Math.ceil(maxValue * 10) / 10 + (maxValue >= 1 ? 0.05 : 0.02))
  const y = (value: number) => margin.top + (1 - value / topValue) * innerChartPlotHeight
  const monthX = (index: number) => x(index)

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const update = () => {
      const bounds = node.getBoundingClientRect()
      setWidth(bounds.width || 900)
      setHeight(Math.max(180, Math.round(bounds.height || chartHeight)))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [chartHeight])

  useEffect(() => {
    setHoverIndex(null)
    setHoverY(null)
  }, [months, range.start, range.end, series])

  function indexAtPixel(pixel: number) {
    if (windowMonths.length <= 1 || chartWidth <= 0) return 0
    return Math.max(0, Math.min(windowMonths.length - 1, Math.floor(((pixel - margin.left) / chartWidth) * windowMonths.length)))
  }

  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const pixel = event.clientX - rect.left
    const index = indexAtPixel(pixel)
    const svgY = Math.max(0, Math.min(H, ((event.clientY - rect.top) / Math.max(1, rect.height)) * H))
    if (dragRef.current) {
      setDragBand({ start: dragRef.current.index, end: index })
      setHoverY(svgY)
      return
    }
    setHoverIndex(index)
    setHoverY(svgY)
  }

  function pointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || windowMonths.length < 2) return
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const pixel = event.clientX - rect.left
    const index = indexAtPixel(pixel)
    dragRef.current = { pixel, index }
    svgRef.current?.setPointerCapture(event.pointerId)
  }

  function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    dragRef.current = null
    svgRef.current?.releasePointerCapture?.(event.pointerId)
    if (!drag || !dragBand) {
      setDragBand(null)
      return
    }
    const rect = svgRef.current?.getBoundingClientRect()
    const currentPixel = rect ? event.clientX - rect.left : drag.pixel
    if (Math.abs(currentPixel - drag.pixel) >= 7) {
      const end = indexAtPixel(currentPixel)
      const nextStart = range.start + Math.min(drag.index, end)
      const nextEnd = range.start + Math.max(drag.index, end)
      if (nextEnd > nextStart) onZoom({ start: nextStart, end: nextEnd })
    }
    setDragBand(null)
  }

  const hoveredMonth = hoverIndex === null ? null : windowMonths[hoverIndex]
  const tooltipBelow = hoverY !== null && hoverY < H * 0.52
  const svgRect = svgRef.current?.getBoundingClientRect()
  const wrapRect = wrapRef.current?.getBoundingClientRect()
  const wrapWidth = wrapRect?.width || W
  const wrapHeight = wrapRect?.height || H
  const svgScaleX = svgRect ? svgRect.width / W : 1
  const svgScaleY = svgRect ? svgRect.height / H : 1
  const svgOffsetX = svgRect && wrapRect ? svgRect.left - wrapRect.left : 0
  const svgOffsetY = svgRect && wrapRect ? svgRect.top - wrapRect.top : 0
  const tooltipHalfWidth = Math.min(110, Math.max(40, (wrapWidth - 16) / 2))
  const tooltipLeft = hoverIndex === null
    ? 0
    : Math.max(
      tooltipHalfWidth + 8,
      Math.min(wrapWidth - tooltipHalfWidth - 8, svgOffsetX + x(hoverIndex) * svgScaleX),
    )
  const tooltipTop = hoverY === null
    ? 18
    : Math.max(8, Math.min(wrapHeight - 8, svgOffsetY + hoverY * svgScaleY + (tooltipBelow ? 14 : -14)))
  const labelStride = Math.max(1, Math.ceil(windowMonths.length / Math.max(5, Math.floor(chartWidth / 74))))
  const gridValues = Array.from({ length: Math.floor(topValue / 0.1 + 0.0001) + 1 }, (_, index) => index * 0.1)
  const hoverMonthLabel = hoveredMonth ? formatMonth(hoveredMonth) : ''
  const hoverMonthPillWidth = Math.max(44, hoverMonthLabel.length * 6 + 12)
  const hoverMonthPillX = hoverIndex === null
    ? 0
    : Math.max(2, Math.min(W - hoverMonthPillWidth - 2, x(hoverIndex) - hoverMonthPillWidth / 2))
  const hoveredDeltas = hoverIndex === null
    ? []
    : (['physical', 'monetary'] as CurvePerspective[]).flatMap((perspective) => {
      const planned = visibleSeries.find((curve) => curve.kind === 'planned' && curve.perspective === perspective)
      const actual = visibleSeries.find((curve) => curve.kind === 'actual' && curve.perspective === perspective)
      const plannedValue = planned?.points[range.start + hoverIndex]?.value ?? null
      const actualValue = actual?.points[range.start + hoverIndex]?.value ?? null
      if (plannedValue === null || actualValue === null) return []
      return [{ perspective, delta: actualValue - plannedValue }]
    })
  // Visão de um ano (até 13 meses) cabe com letra maior na folha impressa.
  const valueFontSize = printMode ? (windowMonths.length <= 13 ? 19 : 15) : 9
  const seriesLines: LabelLine[] = visibleSeries.map((curve) => (
    curve.points.slice(range.start, range.end + 1).map((point, index) => point.value === null ? null : { x: x(index), y: y(point.value) })
  ))
  const valueStep = labelStep(chartWidth / Math.max(1, windowMonths.length), '100,0%', valueFontSize)
  const actualForAnchor = visibleSeries.find((curve) => curve.kind === 'actual')
  let anchorIndex = windowMonths.length - 1
  if (actualForAnchor) {
    for (let index = windowMonths.length - 1; index >= 0; index -= 1) {
      if (actualForAnchor.points[range.start + index]?.value !== null && actualForAnchor.points[range.start + index]?.value !== undefined) {
        anchorIndex = index
        break
      }
    }
  }
  const valueColumns: LabelColumn[] = showValues
    ? windowMonths.flatMap((_, index) => {
      if ((anchorIndex - index) % valueStep !== 0) return []
      const items = visibleSeries.flatMap((curve) => {
        const value = curve.points[range.start + index]?.value
        if (value === null || value === undefined) return []
        if (index !== anchorIndex && isRepeatedActualValue(curve, range.start, index)) return []
        return [{ key: `${curve.id}:${index}`, text: formatPercent(value), color: curve.color, below: curve.kind === 'actual', rank: CURVE_KIND_RANK[curve.kind] ?? 3 }]
      })
      // Ordem fixa na pilha: linha de base em cima, previsto no meio, realizado embaixo das curvas.
      return [{ x: x(index), items: items.sort((a, b) => a.rank - b.rank) }]
    })
    : []
  const measurementIndex = measurementMonth ? windowMonths.indexOf(measurementMonth) : -1
  const measurementMarker = measurementIndex >= 0
    ? { x: x(measurementIndex), top: margin.top, bottom: H - margin.bottom, month: windowMonths[measurementIndex], fontSize: printMode ? 13 : 10, lines: seriesLines }
    : null
  const valueLabels = stackLabels(valueColumns, {
    fontSize: valueFontSize,
    bounds: { left: margin.left + 2, right: W - 4, top: 2, bottom: H - margin.bottom - 2 },
    lines: seriesLines,
  })

  return (
    <div ref={wrapRef} className="curvas-chart-wrap" style={{ height: H, minHeight: H }}>
      <svg
        ref={svgRef}
        className="curvas-chart"
        viewBox={`0 0 ${W} ${H}`}
        style={{ height: H, minHeight: H }}
        role="img"
        aria-label="Curvas S de andamento físico e financeiro"
        onPointerMove={pointerMove}
        onPointerLeave={() => { if (!dragRef.current) { setHoverIndex(null); setHoverY(null) } }}
        onPointerDown={pointerDown}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onDoubleClick={onResetZoom}
      >
        <rect x="0" y="0" width={W} height={H} fill="#f7f6f1" />
        {gridValues.map((value) => (
          <g key={`grid-${value}`}>
            <line className="curvas-grid-line" x1={margin.left} x2={W - margin.right} y1={y(value)} y2={y(value)} />
            <text className="curvas-axis-label" x={margin.left - 10} y={y(value) + 4} textAnchor="end">{Math.round(value * 100)}%</text>
          </g>
        ))}
        {windowMonths.map((month, index) => (
          <g key={month}>
            <line className="curvas-grid-line vertical" x1={monthX(index)} x2={monthX(index)} y1={margin.top} y2={H - margin.bottom} />
            <line className="curvas-axis-tick" x1={monthX(index)} x2={monthX(index)} y1={H - margin.bottom} y2={H - margin.bottom + 5} />
            {(index % labelStride === 0 || index === windowMonths.length - 1) && (
              <text className="curvas-axis-label curvas-axis-month" x={monthX(index)} y={H - margin.bottom + 18} textAnchor="end" transform={`rotate(-45 ${monthX(index)} ${H - margin.bottom + 18})`}>{formatMonth(month)}</text>
            )}
          </g>
        ))}
        <line className="curvas-axis-line" x1={margin.left} x2={W - margin.right} y1={H - margin.bottom} y2={H - margin.bottom} />
        {measurementMarker && <MeasurementMarker {...measurementMarker} avoid={valueLabels} />}
        {visibleSeries.map((curve) => {
          const dimmed = focusedId !== null && focusedId !== curve.id
          const points = curve.points.slice(range.start, range.end + 1)
          return (
            <g key={curve.id} className={dimmed ? 'curvas-series dimmed' : 'curvas-series'}>
              <path
                className="curvas-line"
                d={buildPath(points, (index) => x(index), y)}
                stroke={curve.color}
                strokeDasharray={curveDash(curve.style)}
                strokeWidth={focusedId === curve.id ? 3.7 : 2.4}
              />
              {showMarkers && points.map((point, index) => point.value === null ? null : (
                <circle key={`${curve.id}-point-${index}`} className="curvas-marker" cx={x(index)} cy={y(point.value)} r={focusedId === curve.id ? 4 : 3} fill={curve.color} />
              ))}
              <path
                className="curvas-hit-line"
                d={buildPath(points, (index) => x(index), y)}
                onClick={(event) => { event.stopPropagation(); onFocus(focusedId === curve.id ? null : curve.id) }}
              />
            </g>
          )
        })}
        {valueLabels.map((label) => {
          const curveId = label.key.slice(0, label.key.lastIndexOf(':'))
          return (
            <g key={label.key} className="curvas-point-label" opacity={focusedId !== null && focusedId !== curveId ? 0.16 : 1}>
              {label.leader && <line {...label.leader} stroke={label.color} strokeWidth={1.2} />}
              <rect x={label.x} y={label.y} width={label.width} height={label.height} rx={3} fill={label.color} />
              <text x={label.textX} y={label.textY} textAnchor="middle" fill="#ffffff" style={{ fontSize: valueFontSize }}>{label.text}</text>
            </g>
          )
        })}
        {hoverIndex !== null && (
          <g className="curvas-hover-indicator">
            <line className="curvas-crosshair" x1={x(hoverIndex)} x2={x(hoverIndex)} y1={18} y2={H - margin.bottom} />
            <rect x={hoverMonthPillX} y={0} width={hoverMonthPillWidth} height={18} rx={2} />
            <text x={hoverMonthPillX + hoverMonthPillWidth / 2} y={12} textAnchor="middle">{hoverMonthLabel}</text>
          </g>
        )}
        {dragBand && dragBand.start !== dragBand.end && (
          <rect className="curvas-brush" x={Math.min(x(dragBand.start), x(dragBand.end))} width={Math.abs(x(dragBand.end) - x(dragBand.start))} y={margin.top} height={innerChartPlotHeight} />
        )}
      </svg>
      {hoveredMonth && (
        <div
          className={`curvas-tooltip ${tooltipBelow ? 'below' : 'above'}`}
          style={{ left: tooltipLeft, top: tooltipTop }}
          role="status"
        >
          <strong>{formatMonth(hoveredMonth)}</strong>
          {visibleSeries.map((curve) => {
            const pointIndex = hoverIndex || 0
            const point = curve.points[range.start + pointIndex]
            const repeated = isRepeatedActualValue(curve, range.start, pointIndex)
            const actualCurve = curve.kind === 'planned'
              ? series.find((item) => item.kind === 'actual' && item.perspective === curve.perspective)
              : curve.kind === 'manual' && curve.comparisonRole !== 'reference' && curve.comparisonGroupId
                ? series.find((item) => (
                    item.origin === 'manual' &&
                    item.comparisonGroupId === curve.comparisonGroupId &&
                    item.comparisonRole === 'reference'
                  ))
                : undefined
            const actualValue = actualCurve?.points[range.start + pointIndex]?.value ?? null
            const delta = (curve.kind === 'planned' || curve.kind === 'manual')
              && curve.comparisonRole !== 'reference'
              && point?.value !== null
              && point?.value !== undefined
              && actualValue !== null
              ? actualValue - point.value
              : null
            return (
              <div key={curve.id} className="curvas-tooltip-row">
                <i style={{ backgroundColor: curve.color }} />
                <span>{curve.displayLabel}</span>
                {!repeated && (
                  <b>
                    {formatPercent(point?.value ?? null)}
                    {delta !== null && <small className={delta < 0 ? 'negative' : 'positive'}>({formatSignedPercent(delta)})</small>}
                  </b>
                )}
              </div>
            )
          })}
          {hoveredDeltas.length > 0 && (
            <div className="curvas-tooltip-delta">
              <span>Realizado − previsto</span>
              <div>
                {hoveredDeltas.map(({ perspective, delta }) => (
                  <b key={perspective} className={delta < 0 ? 'negative' : 'positive'}>
                    {perspective === 'physical' ? 'Físico' : 'Financeiro'} {formatSignedPercent(delta)}
                  </b>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {!visibleSeries.length && <div className="curvas-empty-overlay">Selecione ao menos uma curva com dados para visualizar o gráfico.</div>}
    </div>
  )
}

function CurveSettingsModal({
  curves,
  comparisonGroups,
  onChange,
  onComparisonGroupsChange,
  onClose,
  onNewManual,
}: {
  curves: CurveDefinition[]
  comparisonGroups: CurveComparisonGroup[]
  onChange: (next: CurveDefinition[]) => void
  onComparisonGroupsChange: (next: CurveComparisonGroup[]) => void
  onClose: () => void
  onNewManual: () => void
}) {
  const [newGroupName, setNewGroupName] = useState('')

  function update(id: string, patch: Partial<CurveDefinition>) {
    const current = curves.find((curve) => curve.id === id)
    const targetGroupId = patch.comparisonGroupId ?? current?.comparisonGroupId
    const nextRole = patch.comparisonRole ?? current?.comparisonRole
    onChange(curves.map((curve) => {
      if (curve.id === id) return { ...curve, ...patch }
      if (
        nextRole === 'reference' &&
        targetGroupId &&
        curve.origin === 'manual' &&
        curve.comparisonGroupId === targetGroupId &&
        curve.comparisonRole === 'reference'
      ) return { ...curve, comparisonRole: 'comparison' }
      return curve
    }))
  }

  function addComparisonGroup() {
    const label = newGroupName.trim()
    if (!label) return
    const id = `comparison-group-${Date.now()}`
    onComparisonGroupsChange([...comparisonGroups, { id, label }])
    setNewGroupName('')
  }

  function move(id: string, direction: -1 | 1) {
    const index = curves.findIndex((curve) => curve.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= curves.length) return
    const next = [...curves]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    onChange(next)
  }

  return (
    <div className="curvas-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="curvas-modal curvas-settings-modal" role="dialog" aria-modal="true" aria-label="Configurar curvas" onClick={(event) => event.stopPropagation()}>
        <div className="curvas-modal-header">
          <div>
            <h3>Configurar curvas</h3>
            <p>As alterações ficam disponíveis para todos os usuários deste projeto.</p>
          </div>
          <button type="button" className="curvas-icon-button" onClick={onClose} aria-label="Fechar configurações"><X size={18} /></button>
        </div>
        <div className="curvas-comparison-groups">
          <div>
            <strong>Grupos de comparação</strong>
            <span>As curvas de cada grupo são comparadas somente com o seu “Realizado do grupo”.</span>
          </div>
          <label>
            <input
              aria-label="Nome do novo grupo"
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addComparisonGroup() } }}
              placeholder="Ex.: Caixa, SFH, Engenharia"
            />
          </label>
          <button type="button" className="curvas-secondary-button" disabled={!newGroupName.trim()} onClick={addComparisonGroup}><Plus size={14} /> Novo grupo</button>
        </div>
        <div className="curvas-settings-columns" aria-hidden="true">
          <span />
          <span />
          <span>Curva</span>
          <span>Cor</span>
          <span>Traço</span>
          <span>Grupo</span>
          <span>Papel no grupo</span>
          <span>Ordem</span>
          <span />
        </div>
        <div className="curvas-settings-list">
          {curves.map((curve, index) => (
            <div key={curve.id} className="curvas-setting-row">
              <label className="curvas-setting-visible">
                <input type="checkbox" checked={curve.visible} onChange={(event) => update(curve.id, { visible: event.target.checked })} />
                {curve.visible ? <Eye size={15} /> : <EyeOff size={15} />}
              </label>
              <span className="curvas-setting-swatch" style={{ backgroundColor: curve.color }} />
              <div className="curvas-setting-name">
                <strong>{curve.label}</strong>
                <small>{curve.origin === 'prevision' ? 'Prevision · somente leitura' : curve.calculation ? 'Calculada automaticamente · somente leitura' : 'Curva manual · editável'}</small>
              </div>
              <label className="curvas-color-input" title="Escolher cor">
                <Palette size={14} />
                <input type="color" value={curve.color} onChange={(event) => update(curve.id, { color: event.target.value })} />
              </label>
              <select value={curve.style} onChange={(event) => update(curve.id, { style: event.target.value as CurveStyle })} aria-label={`Traço de ${curve.label}`}>
                {CURVE_STYLES.map((style) => <option key={style.value} value={style.value}>{style.label}</option>)}
              </select>
              {curve.origin === 'manual' ? (
                <>
                  <select
                    value={curve.comparisonGroupId || ''}
                    disabled={Boolean(curve.calculation)}
                    onChange={(event) => update(curve.id, {
                      comparisonGroupId: event.target.value || undefined,
                      comparisonRole: event.target.value ? curve.comparisonRole || 'comparison' : 'comparison',
                    })}
                    aria-label={`Grupo de comparação de ${curve.label}`}
                  >
                    <option value="">Sem grupo</option>
                    {comparisonGroups.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}
                  </select>
                  <select
                    value={curve.comparisonRole || 'comparison'}
                    disabled={!curve.comparisonGroupId || Boolean(curve.calculation)}
                    onChange={(event) => update(curve.id, { comparisonRole: event.target.value as CurveComparisonRole })}
                    aria-label={`Papel de ${curve.label} no grupo`}
                  >
                    <option value="comparison">{curve.calculation ? 'Curva projetada' : 'Curva comparada'}</option>
                    <option value="reference">Realizado do grupo</option>
                  </select>
                </>
              ) : (
                <>
                  <span className="curvas-setting-auto">Prevision</span>
                  <span className="curvas-setting-auto">Automático</span>
                </>
              )}
              <div className="curvas-setting-order">
                <button type="button" className="curvas-icon-button" disabled={index === 0} onClick={() => move(curve.id, -1)} aria-label="Mover curva para cima"><ArrowUp size={14} /></button>
                <button type="button" className="curvas-icon-button" disabled={index === curves.length - 1} onClick={() => move(curve.id, 1)} aria-label="Mover curva para baixo"><ArrowDown size={14} /></button>
              </div>
              {curve.origin === 'manual' && !curve.calculation && <button type="button" className="curvas-remove-button" onClick={() => onChange(curves.filter((item) => item.id !== curve.id))}>Excluir</button>}
            </div>
          ))}
        </div>
        <div className="curvas-modal-footer">
          <button type="button" className="curvas-secondary-button" onClick={onNewManual}><Plus size={14} /> Nova curva manual</button>
          <button type="button" className="curvas-primary-button" onClick={onClose}><Check size={14} /> Concluir</button>
        </div>
      </div>
    </div>
  )
}

function ManualCurveModal({
  onClose,
  onCreate,
}: {
  onClose: () => void
  onCreate: (label: string, perspective: CurvePerspective, color: string, style: CurveStyle) => void
}) {
  const [label, setLabel] = useState('Curva manual')
  const [perspective, setPerspective] = useState<CurvePerspective>('physical')
  const [color, setColor] = useState('#0f766e')
  const [style, setStyle] = useState<CurveStyle>('dotted')
  return (
    <div className="curvas-modal-backdrop" role="presentation" onClick={onClose}>
      <div className="curvas-modal curvas-manual-modal" role="dialog" aria-modal="true" aria-label="Nova curva manual" onClick={(event) => event.stopPropagation()}>
        <div className="curvas-modal-header">
          <div><h3>Nova curva manual</h3><p>Use a tabela para preencher os pontos que não vêm do Prevision.</p></div>
          <button type="button" className="curvas-icon-button" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="curvas-manual-form">
          <label><span>Nome</span><input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Ex.: Cenário aprovado" /></label>
          <label><span>Perspectiva</span><select value={perspective} onChange={(event) => setPerspective(event.target.value as CurvePerspective)}><option value="physical">Físico</option><option value="monetary">Financeiro</option></select></label>
          <label><span>Cor</span><input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
          <label><span>Traço</span><select value={style} onChange={(event) => setStyle(event.target.value as CurveStyle)}>{CURVE_STYLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        </div>
        <div className="curvas-modal-footer"><button type="button" className="curvas-secondary-button" onClick={onClose}>Cancelar</button><button type="button" className="curvas-primary-button" disabled={!label.trim()} onClick={() => onCreate(label.trim(), perspective, color, style)}><Plus size={14} /> Criar curva</button></div>
      </div>
    </div>
  )
}

export function CurvasView({ projectId, projectName, records, baselineCurves = [], loading = false, allowedImportedEnterprises = null }: Props) {
  const [storedCurves, setStoredCurves] = useState<CurveDefinition[] | null>(null)
  const [globalCurves, setGlobalCurves] = useState<CurveDefinition[]>([])
  const [globalConfigState, setGlobalConfigState] = useState<'loading' | 'ready'>('loading')
  const [importedEnterpriseFilter, setImportedEnterpriseFilter] = useState('all')
  const [comparisonGroups, setComparisonGroups] = useState<CurveComparisonGroup[]>([])
  const [storedBaselineId, setStoredBaselineId] = useState<string | null>(null)
  const [selectedBaselineId, setSelectedBaselineId] = useState<string | null>(null)
  const [configState, setConfigState] = useState<'idle' | 'loading' | 'ready'>('idle')
  const [configError, setConfigError] = useState('')
  const [importMessage, setImportMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [showMarkers, setShowMarkers] = useState(true)
  const [showValues, setShowValues] = useState(false)
  const [tableOpen, setTableOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [range, setRange] = useState<Range>({ start: 0, end: 0 })
  const [activePage, setActivePage] = useState<'curva_s' | 'mensal'>('curva_s')
  const [reportPerspective, setReportPerspective] = useState<CurvePerspective>('physical')
  const [chartHeight, setChartHeight] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('curvas_chart_height_v2')
      if (saved) {
        const val = Number(saved)
        if (!Number.isNaN(val) && val >= 180 && val <= 450) return val
      }
    } catch {}
    return 230
  })
  const [heightMenuOpen, setHeightMenuOpen] = useState(false)
  const heightMenuRef = useRef<HTMLDivElement>(null)
  const printMenuRef = useRef<HTMLDivElement>(null)
  const [isPrintingAll, setIsPrintingAll] = useState(false)
  const [printMode, setPrintMode] = useState(false)
  const [printMenuOpen, setPrintMenuOpen] = useState(false)
  const saveTimerRef = useRef<number | null>(null)
  const globalSaveTimerRef = useRef<number | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  function handleChartHeightChange(newHeight: number) {
    const clamped = Math.max(180, Math.min(450, Math.round(newHeight)))
    setChartHeight(clamped)
    try {
      localStorage.setItem('curvas_chart_height_v2', String(clamped))
    } catch {}
  }

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (heightMenuRef.current && !heightMenuRef.current.contains(event.target as Node)) {
        setHeightMenuOpen(false)
      }
      if (printMenuRef.current && !printMenuRef.current.contains(event.target as Node)) {
        setPrintMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    // Ctrl+P também passa pelo layout de impressão (largura fixa A4 e letras maiores).
    const handleBeforePrint = () => flushSync(() => setPrintMode(true))
    const handleAfterPrint = () => {
      setIsPrintingAll(false)
      setPrintMode(false)
    }
    window.addEventListener('beforeprint', handleBeforePrint)
    window.addEventListener('afterprint', handleAfterPrint)
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [])

  function handlePrint(mode: 'current' | 'all' = 'current') {
    setPrintMenuOpen(false)
    setHeightMenuOpen(false)
    setPrintMode(true)
    if (mode === 'all') {
      setIsPrintingAll(true)
      setTimeout(() => {
        window.print()
        setTimeout(() => setIsPrintingAll(false), 800)
      }, 120)
    } else {
      setIsPrintingAll(false)
      setTimeout(() => window.print(), 120)
    }
  }

  useEffect(() => {
    let cancelled = false
    setStoredCurves(null)
    setComparisonGroups([])
    setConfigError('')
    if (!projectId) {
      setConfigState('ready')
      return () => { cancelled = true }
    }
    setConfigState('loading')
    fetch(`/api/curve-config?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' })
      .then((response) => response.json().then((payload) => ({ response, payload })))
      .then(({ response, payload }) => {
        if (!response.ok) throw new Error(payload?.error || 'Não foi possível carregar a configuração.')
        if (!cancelled) {
          const sanitizedCurves = sanitizeCurves(payload?.config?.curves)
          if (Array.isArray(payload?.config?.comparisonGroups)) {
            const sanitizedGroups = sanitizeComparisonGroups(payload.config.comparisonGroups)
            setStoredCurves(ensureSfhProjection(sanitizedCurves, sanitizedGroups))
            setComparisonGroups(sanitizedGroups)
          } else {
            const migrated = migrateImportedComparisonGroups(sanitizedCurves)
            setStoredCurves(ensureSfhProjection(migrated.curves, migrated.groups))
            setComparisonGroups(migrated.groups)
          }
          setStoredBaselineId(payload?.config?.linha_base_id ? String(payload.config.linha_base_id) : null)
          setConfigState('ready')
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStoredCurves([])
          setComparisonGroups([])
          setStoredBaselineId(null)
          setConfigState('ready')
          setConfigError(error instanceof Error ? error.message : 'Não foi possível carregar a configuração.')
        }
      })
    return () => { cancelled = true }
  }, [projectId])

  useEffect(() => {
    let cancelled = false
    fetch('/api/curve-config?scope=global', { cache: 'no-store' })
      .then((response) => response.json().then((payload) => ({ response, payload })))
      .then(({ response, payload }) => {
        if (!response.ok) throw new Error(payload?.error || 'Não foi possível carregar as curvas importadas.')
        if (!cancelled) {
          setGlobalCurves(sanitizeCurves(payload?.config?.curves).filter((curve) => curve.id.startsWith('global-import-')))
          setGlobalConfigState('ready')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGlobalCurves([])
          setGlobalConfigState('ready')
        }
      })
    return () => { cancelled = true }
  }, [])

  const availableBaselines = useMemo(() => sanitizeBaselineCurves(baselineCurves).sort((left, right) => {
    if (left.ativa !== right.ativa) return left.ativa ? -1 : 1
    return String(right.criada_em || '').localeCompare(String(left.criada_em || ''))
  }), [baselineCurves])

  const activeBaseline = useMemo(
    () => availableBaselines.find((baseline) => baseline.ativa) || availableBaselines[0] || null,
    [availableBaselines],
  )

  useEffect(() => {
    if (!availableBaselines.length) {
      setSelectedBaselineId(null)
      return
    }
    const requested = storedBaselineId || selectedBaselineId
    const selected = availableBaselines.find((baseline) => baseline.id === requested)
    setSelectedBaselineId(selected?.id || activeBaseline?.id || availableBaselines[0].id)
  }, [activeBaseline, availableBaselines, projectId, selectedBaselineId, storedBaselineId])

  const selectedBaseline = useMemo(
    () => availableBaselines.find((baseline) => baseline.id === selectedBaselineId) || activeBaseline,
    [activeBaseline, availableBaselines, selectedBaselineId],
  )

  const definitions = useMemo(() => {
    const stored = storedCurves || []
    const storedById = new Map(stored.map((curve) => [curve.id, curve]))
    const defaults = DEFAULT_CURVES.map((curve) => {
      const stored = storedById.get(curve.id)
      if (!stored) return curve
      if (curve.id === 'physical-planned' && stored.color === '#2563eb') {
        return { ...curve, ...stored, color: '#16a34a' }
      }
      if (curve.id === 'physical-actual' && stored.color === '#16a34a') {
        return { ...curve, ...stored, color: '#2563eb' }
      }
      return { ...curve, ...stored }
    })
    const defaultIds = new Set(DEFAULT_CURVES.map((curve) => curve.id))
    const custom = stored.filter((curve) => !defaultIds.has(curve.id))
    const ordered = [...stored.map((curve) => curve.id), ...globalCurves.map((curve) => curve.id), ...defaults.map((curve) => curve.id), ...custom.map((curve) => curve.id)]
    const all = new Map([...defaults, ...custom, ...globalCurves].map((curve) => [curve.id, curve]))
    return [...new Set(ordered)].flatMap((id) => all.get(id) ? [all.get(id)!] : [])
  }, [globalCurves, storedCurves])

  const importedEnterprises = useMemo(() => [...new Set(
    globalCurves
      .map((curve) => curve.sourceProjectName)
      .filter((name): name is string => Boolean(name))
      .filter((name) => allowedImportedEnterprises === null || allowedImportedEnterprises.includes(name)),
  )].sort((left, right) => left.localeCompare(right)), [allowedImportedEnterprises, globalCurves])

  useEffect(() => {
    if (importedEnterpriseFilter !== 'all' && !importedEnterprises.includes(importedEnterpriseFilter)) {
      setImportedEnterpriseFilter('all')
    }
  }, [importedEnterpriseFilter, importedEnterprises])

  const filteredDefinitions = useMemo(() => {
    const visible = allowedImportedEnterprises === null
      ? definitions
      : definitions.filter((curve) =>
        curve.origin !== 'manual' || !curve.id.startsWith('global-import-') ||
        (curve.sourceProjectName ? allowedImportedEnterprises.includes(curve.sourceProjectName) : true),
      )
    if (importedEnterpriseFilter === 'all') return visible
    return visible.filter((curve) => curve.origin !== 'manual' || !curve.id.startsWith('global-import-') || curve.sourceProjectName === importedEnterpriseFilter)
  }, [allowedImportedEnterprises, definitions, importedEnterpriseFilter])

  const recordByPerspective = useMemo(() => {
    const result: Record<CurvePerspective, Map<string, Record<string, any>>> = { physical: new Map(), monetary: new Map() }
    records.forEach((record) => {
      const month = monthKey(record.data)
      if (!month) return
      result[normalizePerspective(record.perspectiva)].set(month, record)
    })
    return result
  }, [records])

  const months = useMemo(() => {
    const all = new Set<string>([...recordByPerspective.physical.keys(), ...recordByPerspective.monetary.keys()])
    filteredDefinitions.forEach((curve) => (curve.points || []).forEach((point) => all.add(point.date)))
    return [...all].sort()
  }, [filteredDefinitions, recordByPerspective])

  const selectedBaselinePoints = useMemo(
    () => new Map((selectedBaseline?.pontos || []).map((point) => [point.data, point])),
    [selectedBaseline],
  )
  const currentMonth = currentMonthKey()

  const series = useMemo<CurveSeries[]>(() => {
    // Nomes curtos e fixos; a perspectiva só entra quando físico e financeiro aparecem juntos.
    const previsionVisible = filteredDefinitions.filter((curve) => curve.origin === 'prevision' && curve.visible)
    const bothPerspectives = (['physical', 'monetary'] as CurvePerspective[]).every((perspective) => (
      recordByPerspective[perspective].size > 0 && previsionVisible.some((curve) => curve.perspective === perspective)
    ))
    const sourceSeries = filteredDefinitions.map((curve) => {
      const manualMap = new Map((curve.points || []).map((point) => [point.date, point.value]))
      const points = months.map((date) => ({
        date,
        value: curve.origin === 'manual'
          ? (manualMap.get(date) ?? null)
          : curve.kind === 'actual' && date >= currentMonth
            ? null
            : curve.kind === 'base'
              ? (selectedBaselinePoints.get(date)?.[curve.perspective === 'physical' ? 'fisico' : 'financeiro'] ?? getPrevisionValue(recordByPerspective[curve.perspective].get(date), curve.kind))
              : getPrevisionValue(recordByPerspective[curve.perspective].get(date), curve.kind),
      }))
      const kindLabel = curve.origin === 'prevision' ? PREVISION_KIND_LABEL[curve.kind] : undefined
      const displayLabel = kindLabel
        ? (bothPerspectives ? `${kindLabel} · ${curve.perspective === 'physical' ? 'Físico' : 'Financeiro'}` : kindLabel)
        : curve.sourceProjectName
          ? `${curve.sourceProjectName} · ${curve.label}`
          : curve.label
      return { ...curve, points, displayLabel }
    })
    return sourceSeries.map((curve) => {
      if (curve.calculation !== 'sfhProjection' || !curve.comparisonGroupId) return curve
      const actualCurve = sourceSeries.find((item) => (
        item.origin === 'manual' &&
        item.comparisonGroupId === curve.comparisonGroupId &&
        item.comparisonRole === 'reference'
      ))
      const plannedCurve = sourceSeries.find((item) => item.kind === 'planned' && item.perspective === 'physical')
      if (!actualCurve || !plannedCurve) {
        return { ...curve, points: months.map((date) => ({ date, value: null })) }
      }
      return {
        ...curve,
        points: projectedSfhPoints(months, actualCurve.points, plannedCurve.points, currentMonth),
      }
    })
  }, [currentMonth, filteredDefinitions, months, recordByPerspective, selectedBaselinePoints])

  const currentPlannedSeries = useMemo(() => {
    return series.find((curve) => curve.kind === 'planned' && curve.perspective === reportPerspective) ||
      series.find((curve) => curve.kind === 'planned')
  }, [series, reportPerspective])

  const currentActualSeries = useMemo(() => {
    return series.find((curve) => curve.kind === 'actual' && curve.perspective === reportPerspective) ||
      series.find((curve) => curve.kind === 'actual')
  }, [series, reportPerspective])

  // Último mês com previsto e realizado — o mesmo "último mês medido" do desvio acumulado.
  const lastMeasuredMonth = useMemo(() => {
    const planned = currentPlannedSeries?.points || []
    const actual = currentActualSeries?.points || []
    for (let index = actual.length - 1; index >= 0; index -= 1) {
      if (actual[index]?.value !== null && actual[index]?.value !== undefined && planned[index]?.value !== null && planned[index]?.value !== undefined) return actual[index].date
    }
    return null
  }, [currentActualSeries, currentPlannedSeries])

  useEffect(() => {
    setRange({ start: 0, end: Math.max(0, months.length - 1) })
  }, [projectId, months.length])

  const currentYearRange = useMemo(() => {
    const year = currentMonthKey().slice(0, 4)
    const start = months.findIndex((month) => month.startsWith(year))
    if (start < 0) return null
    let end = start
    while (end + 1 < months.length && months[end + 1].startsWith(year)) end += 1
    return { start, end }
  }, [months])

  function showCurrentYear() {
    if (currentYearRange) setRange(currentYearRange)
  }

  useEffect(() => {
    if (configState !== 'ready' || !projectId || !storedCurves) return
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(async () => {
      setSaving(true)
      try {
        const response = await fetch('/api/curve-config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            config: {
              curves: persistableCurves(storedCurves),
              comparisonGroups,
              linha_base_id: selectedBaselineId,
            },
          }),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok) throw new Error(payload?.error || 'Não foi possível salvar a configuração.')
        setConfigError('')
      } catch (error) {
        setConfigError(error instanceof Error ? error.message : 'Não foi possível salvar a configuração.')
      } finally {
        setSaving(false)
      }
    }, 450)
    return () => { if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current) }
  }, [comparisonGroups, configState, projectId, selectedBaselineId, storedCurves])

  useEffect(() => {
    if (globalConfigState !== 'ready') return
    if (globalSaveTimerRef.current !== null) window.clearTimeout(globalSaveTimerRef.current)
    globalSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await fetch('/api/curve-config?scope=global', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config: { curves: persistableCurves(globalCurves) } }),
        })
      } catch {
        // A failed background save is retried on the next edit or reload.
      }
    }, 450)
    return () => { if (globalSaveTimerRef.current !== null) window.clearTimeout(globalSaveTimerRef.current) }
  }, [globalConfigState, globalCurves])

  function updateDefinitions(next: CurveDefinition[]) {
    const nextWithProjection = persistableCurves(ensureSfhProjection(next, comparisonGroups))
    setGlobalCurves(nextWithProjection.filter((curve) => curve.id.startsWith('global-import-')))
    setStoredCurves(nextWithProjection.filter((curve) => !curve.id.startsWith('global-import-')))
  }

  function createManualCurve(label: string, perspective: CurvePerspective, color: string, style: CurveStyle) {
    const curve: CurveDefinition = {
      id: `manual-${Date.now()}`,
      label,
      perspective,
      kind: 'manual',
      color,
      style,
      visible: true,
      origin: 'manual',
      points: [],
    }
    updateDefinitions([...definitions, curve])
    setManualOpen(false)
    setTableOpen(true)
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setConfigError('')
    setImportMessage('')
    try {
      const imported = await importedCurveRows(await file.arrayBuffer())
      const existingById = new Map(definitions.map((curve) => [curve.id, curve]))
      const importedDefinitions = imported.curves.map(({ enterprise, label, perspective, metricLabel, points }, index) => {
        const id = `global-import-${identityKey(enterprise)}-${identityKey(label)}-${perspective}`
        const previous = existingById.get(id)
        return {
          id,
          label,
          perspective,
          kind: 'manual' as const,
          color: previous?.color || IMPORTED_CURVE_COLORS[index % IMPORTED_CURVE_COLORS.length],
          style: previous?.style || 'dotted',
          visible: previous?.visible !== false,
          origin: 'manual' as const,
          sourceProjectName: enterprise,
          metricLabel,
          comparisonGroupId: previous?.comparisonGroupId,
          comparisonRole: previous?.comparisonRole || 'comparison' as const,
          calculation: previous?.calculation,
          points,
        }
      })
      const importedById = new Map(importedDefinitions.map((curve) => [curve.id, curve]))
      const nextDefinitions = definitions.map((curve) => importedById.get(curve.id) || curve)
      importedDefinitions.forEach((curve) => {
        if (!nextDefinitions.some((item) => item.id === curve.id)) nextDefinitions.push(curve)
      })
      updateDefinitions(nextDefinitions)
      setTableOpen(true)
      setImportMessage(`${importedDefinitions.length} curva(s) importada(s) de ${file.name}${imported.invalidRows ? ` · ${imported.invalidRows} linha(s) ignorada(s)` : ''}.`)
    } catch (error) {
      setConfigError(error instanceof Error ? error.message : 'Não foi possível importar as curvas.')
    } finally {
      setImporting(false)
    }
  }

  function updateManualPoint(curveId: string, date: string, value: number | null) {
    updateDefinitions(definitions.map((curve) => {
      if (curve.id !== curveId || curve.origin !== 'manual') return curve
      const points = [...(curve.points || []).filter((point) => point.date !== date), { date, value }].sort((left, right) => left.date.localeCompare(right.date))
      return { ...curve, points }
    }))
  }

  const hasAnyData = series.some((curve) => curve.points.some((point) => point.value !== null))
  const canRenderCurves = Boolean(projectId || globalCurves.length)
  const settingsStyle = { ['--curve-color' as string]: '#173f38' } as CSSProperties

  return (
    <div className="curvas-view" style={settingsStyle}>
      <div className="curvas-heading-card">
        <div>
          <span className="curvas-eyebrow">Visualizador de curvas</span>
          <h3>Curvas S de andamento</h3>
          <p>{projectId ? `${projectName || 'Projeto selecionado'} · período completo disponível no Prevision` : globalCurves.length ? 'Curvas importadas independentes dos dados do Prevision' : 'Selecione um projeto ou importe curvas para começar.'}</p>
        </div>
        <div className="curvas-heading-actions">
          <div className="curvas-page-tabs">
            <button
              type="button"
              className={`curvas-page-tab-btn ${activePage === 'curva_s' ? 'active' : ''}`}
              onClick={() => setActivePage('curva_s')}
              title="Visualizar Curva S e Gráfico de Desvio Acumulado"
            >
              <TrendingUp size={14} />
              <span>Pág 1: Curva S & Desvio</span>
            </button>
            <button
              type="button"
              className={`curvas-page-tab-btn ${activePage === 'mensal' ? 'active' : ''}`}
              onClick={() => setActivePage('mensal')}
              title="Visualizar Barras de Previsto vs Realizado e Gráfico de Variação Mensal"
            >
              <BarChart3 size={14} />
              <span>Pág 2: Mensal & Variações</span>
            </button>
          </div>

          <div className="curvas-perspective-group">
            <span>Perspectiva:</span>
            <button
              type="button"
              className={`curvas-perspective-btn ${reportPerspective === 'physical' ? 'active' : ''}`}
              onClick={() => setReportPerspective('physical')}
            >
              Físico
            </button>
            <button
              type="button"
              className={`curvas-perspective-btn ${reportPerspective === 'monetary' ? 'active' : ''}`}
              onClick={() => setReportPerspective('monetary')}
            >
              Financeiro
            </button>
          </div>

          <label className="curvas-baseline-selector" title={selectedBaseline?.descricao || 'Selecione a linha de base que será exibida'}>
            <span>Linha de base</span>
            <select
              value={selectedBaselineId || ''}
              disabled={!availableBaselines.length}
              onChange={(event) => setSelectedBaselineId(event.target.value || null)}
              aria-label="Selecionar linha de base"
            >
              {!availableBaselines.length && <option value="">Nenhuma disponível</option>}
              {availableBaselines.map((baseline) => (
                <option key={baseline.id} value={baseline.id}>{baselineOptionLabel(baseline)}</option>
              ))}
            </select>
          </label>

          <button type="button" className={showMarkers ? 'curvas-toggle active' : 'curvas-toggle'} onClick={() => setShowMarkers((value) => !value)}><span className="curvas-toggle-dot" /> Marcadores</button>
          <button type="button" className={showValues ? 'curvas-toggle active' : 'curvas-toggle'} onClick={() => setShowValues((value) => !value)}>Valores</button>
          <button type="button" className={tableOpen ? 'curvas-toggle active' : 'curvas-toggle'} onClick={() => setTableOpen((value) => !value)}><Table2 size={14} /> {tableOpen ? 'Ocultar tabela' : 'Mostrar tabela'}</button>

          <div ref={heightMenuRef} className="curvas-height-group" style={{ position: 'relative' }}>
            <button
              type="button"
              className="curvas-secondary-button curvas-height-btn"
              onClick={() => setHeightMenuOpen((v) => !v)}
              title="Ajustar achatamento / altura dos gráficos (ideal para caber na folha A4)"
            >
              <SlidersHorizontal size={14} />
              <span>Altura: {chartHeight}px</span>
              <ChevronDown size={13} />
            </button>
            {heightMenuOpen && (
              <div className="curvas-height-menu">
                <div className="curvas-height-menu-header">
                  <strong>Altura dos Gráficos</strong>
                  <span>Ajuste vertical para caber na folha A4 paisagem</span>
                </div>
                <div className="curvas-height-presets">
                  <button
                    type="button"
                    className={chartHeight === 230 ? 'active' : ''}
                    onClick={() => handleChartHeightChange(230)}
                  >
                    <strong>Achatado A4 (230px)</strong>
                    <small>Recomendado: 2 gráficos cabem em 1 folha A4</small>
                  </button>
                  <button
                    type="button"
                    className={chartHeight === 290 ? 'active' : ''}
                    onClick={() => handleChartHeightChange(290)}
                  >
                    <strong>Médio (290px)</strong>
                    <small>Equilibrado para telas normais</small>
                  </button>
                  <button
                    type="button"
                    className={chartHeight === 360 ? 'active' : ''}
                    onClick={() => handleChartHeightChange(360)}
                  >
                    <strong>Alto (360px)</strong>
                    <small>Visualização expandida padrão</small>
                  </button>
                </div>
                <div className="curvas-height-slider-row">
                  <label htmlFor="chart-height-slider">Ajuste fino: <b>{chartHeight}px</b></label>
                  <input
                    id="chart-height-slider"
                    type="range"
                    min="180"
                    max="420"
                    step="10"
                    value={chartHeight}
                    onChange={(e) => handleChartHeightChange(Number(e.target.value))}
                  />
                </div>
              </div>
            )}
          </div>
          
          <div ref={printMenuRef} className="curvas-print-group" style={{ position: 'relative' }}>
            <button
              type="button"
              className="curvas-secondary-button curvas-print-btn"
              onClick={() => handlePrint('current')}
              title="Imprimir visualização em A4 Paisagem"
            >
              <Printer size={14} />
              <span>Imprimir / PDF</span>
            </button>
            <button
              type="button"
              className="curvas-secondary-button curvas-print-btn"
              style={{ padding: '0 6px', minWidth: 'auto' }}
              onClick={() => setPrintMenuOpen((v) => !v)}
              title="Opções de impressão"
            >
              <ChevronDown size={13} />
            </button>
            {printMenuOpen && (
              <div
                className="curvas-print-menu"
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: 4,
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                  zIndex: 50,
                  minWidth: 220,
                  padding: 4,
                }}
              >
                <button
                  type="button"
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '8px 10px',
                    fontSize: 12,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    borderRadius: 4,
                  }}
                  onClick={() => handlePrint('current')}
                >
                  Imprimir Página Atual (A4)
                </button>
                <button
                  type="button"
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '8px 10px',
                    fontSize: 12,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    borderRadius: 4,
                    fontWeight: 600,
                    color: '#173f38',
                  }}
                  onClick={() => handlePrint('all')}
                >
                  Imprimir Relatório Completo (2 Págs A4)
                </button>
              </div>
            )}
          </div>

          <input ref={importInputRef} className="curvas-import-input" type="file" accept=".xlsx,.xls,.csv,text/csv" onChange={handleImportFile} />
          <button type="button" className="curvas-secondary-button" disabled={importing} onClick={() => importInputRef.current?.click()}><Upload size={14} /> {importing ? 'Importando...' : 'Importar curvas'}</button>
          {importedEnterprises.length > 0 && <label className="curvas-enterprise-selector">
            <span>Empreendimento importado</span>
            <select value={importedEnterpriseFilter} onChange={(event) => setImportedEnterpriseFilter(event.target.value)} aria-label="Filtrar empreendimentos importados">
              <option value="all">Todos os importados</option>
              {importedEnterprises.map((enterprise) => <option key={enterprise} value={enterprise}>{enterprise}</option>)}
            </select>
          </label>}
          <button type="button" className="curvas-secondary-button" onClick={() => setSettingsOpen(true)}><Settings2 size={14} /> Configurar</button>
        </div>
      </div>

      {configError && <div className="curvas-feedback error"><CircleHelp size={15} /> {configError}</div>}
      {importMessage && <div className="curvas-feedback success"><Check size={15} /> {importMessage}</div>}
      {saving && <div className="curvas-saving"><span /> Salvando configuração compartilhada...</div>}

      {!canRenderCurves ? (
        <div className="curvas-empty-card">{globalConfigState === 'loading' ? 'Carregando biblioteca de curvas importadas...' : 'Escolha um projeto no seletor acima ou importe curvas para começar.'}</div>
      ) : (
        <>
          <div className="curvas-chart-layout">
            <aside className="curvas-legend-card" aria-label="Curvas exibidas">
              <div className="curvas-legend-intro"><strong>Curvas exibidas</strong><span>Clique para ligar/desligar · duplo clique para destacar uma curva</span></div>
              <div className="curvas-legend-list">
                {series.map((curve) => {
                  const available = curve.points.some((point) => point.value !== null)
                  return (
                    <button
                      key={curve.id}
                      type="button"
                      className={`curvas-legend-item ${curve.visible ? 'selected' : ''} ${focusedId === curve.id ? 'focused' : ''}`}
                      aria-pressed={curve.visible}
                      disabled={!available && curve.origin === 'prevision'}
                      onClick={() => updateDefinitions(definitions.map((item) => item.id === curve.id ? { ...item, visible: !item.visible } : item))}
                      onDoubleClick={() => setFocusedId((value) => value === curve.id ? null : curve.id)}
                      title={available ? 'Clique para alternar a curva' : 'Sem dados deste tipo para o projeto'}
                    >
                      <span className="curvas-legend-line" style={{ borderTopColor: curve.color, borderTopStyle: curve.style === 'solid' ? 'solid' : curve.style === 'dashed' ? 'dashed' : 'dotted' }} />
                      <span className="curvas-legend-copy"><strong>{curve.displayLabel}</strong><small>{curve.origin === 'prevision' ? 'Prevision' : curve.calculation ? 'Calculada' : curve.sourceProjectName ? `Importada · ${curve.metricLabel || (curve.perspective === 'monetary' ? 'Financeiro' : 'Físico')}` : 'Manual'} · {curveStyleLabel(curve.style)}</small></span>
                      {curve.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                  )
                })}
              </div>
            </aside>

            <div className="curvas-chart-card">
              <div className="curvas-chart-toolbar">
                <div>
                  <strong>{hasAnyData ? `${months.length} meses disponíveis` : 'Sem dados de curva'}</strong>
                  <span>{activePage === 'curva_s' ? 'Curva S e Gráfico de Desvio Acumulado · Arraste para zoom' : 'Avanço Mensal e Variação Realizado x Previsto'}</span>
                </div>
                <div className="curvas-range-buttons">
                  <button type="button" className="curvas-secondary-button" onClick={showCurrentYear} disabled={!currentYearRange} title="Mostra só os meses do ano corrente — menos meses, letra maior na impressão">
                    Ano corrente
                  </button>
                  <button type="button" className="curvas-secondary-button" onClick={() => setRange({ start: 0, end: Math.max(0, months.length - 1) })} disabled={!months.length}>
                    <RotateCcw size={14} /> Período completo
                  </button>
                </div>
              </div>

              {loading || configState === 'loading' ? (
                <div className="curvas-loading">Carregando curvas...</div>
              ) : months.length === 0 ? (
                <div className="curvas-empty-card">O projeto não possui pontos mensais de andamento disponíveis.</div>
              ) : (
                <>
                  {/* PÁGINA 1: CURVA S + DESVIO ACUMULADO */}
                  {(activePage === 'curva_s' || isPrintingAll) && (
                    <div className="curvas-page-content">
                      <div className="curvas-print-header">
                        <div className="curvas-print-brand">
                          <h2>CURVAS DE AVANÇO FÍSICO-FINANCEIRO (CURVA S)</h2>
                          <span>{projectName} · Curva S de Avanço & Desvio Acumulado</span>
                        </div>
                        <div className="curvas-print-meta">
                          <div><strong>Empreendimento:</strong> {projectName || 'Obra'}</div>
                          <div><strong>Linha de Base:</strong> {baselineDisplayName(selectedBaseline)}</div>
                          <div><strong>Período:</strong> {months.length ? `${formatMonth(months[range.start])} a ${formatMonth(months[range.end])}` : '—'}</div>
                          <div><strong>Data:</strong> {new Date().toLocaleDateString('pt-BR')}</div>
                        </div>
                      </div>
                      <div className="curvas-print-legend">
                        {series.filter((curve) => curve.visible && curve.points.some((point) => point.value !== null)).map((curve) => (
                          <span key={curve.id}>
                            <i style={{ borderTopColor: curve.color, borderTopStyle: curve.style === 'solid' ? 'solid' : curve.style === 'dashed' ? 'dashed' : 'dotted' }} />
                            {curve.displayLabel}
                          </span>
                        ))}
                      </div>
                      <CurveChart
                        months={months}
                        series={series}
                        range={range}
                        onZoom={setRange}
                        onResetZoom={() => setRange({ start: 0, end: Math.max(0, months.length - 1) })}
                        showMarkers={showMarkers}
                        showValues={showValues}
                        focusedId={focusedId}
                        onFocus={setFocusedId}
                        chartHeight={printMode ? 370 : chartHeight}
                        printMode={printMode}
                        measurementMonth={lastMeasuredMonth}
                      />
                      {/* Gráfico de linha demonstrando o desvio acumulado na linha do tempo */}
                      <CumulativeDeviationChart
                        months={months}
                        range={range}
                        plannedPoints={currentPlannedSeries?.points || []}
                        actualPoints={currentActualSeries?.points || []}
                        showValues={showValues}
                        perspectiveLabel={reportPerspective === 'physical' ? 'Físico' : 'Financeiro'}
                        accentColor={currentActualSeries?.color || '#2563eb'}
                        chartHeight={printMode ? 190 : Math.max(110, Math.round(chartHeight * 0.58))}
                        printMode={printMode}
                      />
                    </div>
                  )}

                  {/* Quebra de página no modo de impressão completa */}
                  {isPrintingAll && <div className="curvas-page-break" />}

                  {/* PÁGINA 2: AVANÇO MENSAL (BARRAS VERTICAIS) + VARIAÇÃO DO MÊS (LINHA) */}
                  {(activePage === 'mensal' || isPrintingAll) && (
                    <div className="curvas-page-content" style={{ marginTop: isPrintingAll ? 14 : 0 }}>
                      <div className="curvas-print-header">
                        <div className="curvas-print-brand">
                          <h2>AVANÇO MENSAL E VARIAÇÕES DE PRODUÇÃO</h2>
                          <span>{projectName} · Produção Mensal & Variação Previsto vs Realizado</span>
                        </div>
                        <div className="curvas-print-meta">
                          <div><strong>Empreendimento:</strong> {projectName || 'Obra'}</div>
                          <div><strong>Perspectiva:</strong> {reportPerspective === 'physical' ? 'Físico' : 'Financeiro'}</div>
                          <div><strong>Período:</strong> {months.length ? `${formatMonth(months[range.start])} a ${formatMonth(months[range.end])}` : '—'}</div>
                          <div><strong>Data:</strong> {new Date().toLocaleDateString('pt-BR')}</div>
                        </div>
                      </div>
                      <MonthlyAdvanceCharts
                        months={months}
                        range={range}
                        plannedSeries={currentPlannedSeries}
                        actualSeries={currentActualSeries}
                        recordByPerspective={recordByPerspective[reportPerspective]}
                        perspectiveLabel={reportPerspective === 'physical' ? 'Físico' : 'Financeiro'}
                        showValues={showValues}
                        chartHeight={printMode ? 370 : chartHeight}
                        printMode={printMode}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {tableOpen && (
            <div className="curvas-table-card">
              <div className="curvas-table-heading"><div><strong>Dados mensais das curvas</strong><span>Curvas do Prevision e calculadas ficam bloqueadas; curvas manuais podem ser preenchidas e copiadas para o Excel.</span></div><span className="curvas-table-project">{projectName}</span></div>
              <div className="curvas-table-scroll">
                <table className="curvas-data-table">
                  <thead><tr><th>Mês</th>{series.filter((curve) => curve.points.some((point) => point.value !== null) || curve.origin === 'manual').map((curve) => <th key={curve.id}><span className="curvas-table-title"><i style={{ backgroundColor: curve.color }} />{curve.displayLabel}</span></th>)}</tr></thead>
                  <tbody>{months.map((month, monthIndex) => <tr key={month}><td>{formatMonth(month)}</td>{series.filter((curve) => curve.points.some((point) => point.value !== null) || curve.origin === 'manual').map((curve) => { const value = curve.points[monthIndex]?.value ?? null; const repeated = isRepeatedActualValue(curve, 0, monthIndex); const editable = curve.origin === 'manual' && !curve.calculation; return <td key={curve.id} className={editable ? 'editable-cell' : 'locked-cell'}>{editable ? <ManualCurveCell label={`${curve.displayLabel} em ${formatMonth(month)}`} value={value} onCommit={(nextValue) => updateManualPoint(curve.id, month, nextValue)} /> : repeated ? <span className="curvas-unchanged-value" title="Sem alteração em relação ao mês anterior" /> : <span title={curve.calculation ? 'Calculada pelo saldo SFH e pelo previsto físico da obra' : 'Valor fornecido pelo Prevision'}>{formatPercent(value)}</span>}</td> })}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {settingsOpen && <CurveSettingsModal curves={definitions} comparisonGroups={comparisonGroups} onChange={updateDefinitions} onComparisonGroupsChange={setComparisonGroups} onClose={() => setSettingsOpen(false)} onNewManual={() => { setSettingsOpen(false); setManualOpen(true) }} />}
      {manualOpen && <ManualCurveModal onClose={() => setManualOpen(false)} onCreate={createManualCurve} />}
    </div>
  )
}
