import { measurementMarkerLayout } from '../../lib/curvas-labels'
import type { MeasurementMarkerInput } from '../../lib/curvas-labels'

/** Linha tracejada mais escura no mês da última medição, com o texto "Última medição" na vertical. */
export function MeasurementMarker(props: MeasurementMarkerInput) {
  const { x, top, bottom, fontSize } = props
  const { text, textX, textY, atBottom } = measurementMarkerLayout(props)
  return (
    <g className="curvas-current-month" pointerEvents="none">
      <line x1={x} x2={x} y1={top} y2={bottom} stroke="#334155" strokeWidth={1.6} strokeDasharray="6 3" />
      <text
        x={textX}
        y={textY}
        transform={`rotate(-90 ${textX} ${textY})`}
        textAnchor={atBottom ? 'start' : 'end'}
        fill="#334155"
        fontWeight={800}
        style={{ fontSize }}
      >
        {text}
      </text>
    </g>
  )
}
