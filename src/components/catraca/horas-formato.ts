// Instante ISO (UTC) → "dd/mm/aaaa HH:MM" no horário de Brasília (UTC−3 fixo, como a coleta).
export function fmtDataHoraBrasilia(v: unknown): string {
  const t = typeof v === 'string' ? Date.parse(v) : Number.NaN
  if (!Number.isFinite(t)) return '-'
  const d = new Date(t - 3 * 60 * 60 * 1000).toISOString()
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}`
}

// Minutos → "9h00". TypeScript só com sintaxe apagável, para o teste do servidor importar direto no Node.
export function fmtHoras(minutos: number | null | undefined): string {
  if (minutos === null || minutos === undefined || !Number.isFinite(minutos)) return '-'
  const total = Math.round(minutos)
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`
}
