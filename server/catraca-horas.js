// Horas úteis por pessoa por dia, a partir das passagens da catraca (regra decidida pelo usuário em 2026-12-02).
// Pura: o painel e o futuro resumo do WhatsApp usam a mesma função. Horários de Brasília = UTC−3 fixo.

const MIN = 60000

// Instante (ms) de HH:MM de Brasília no dia D.
const horaBrasilia = (dia, h, m = 0) => Date.parse(`${dia}T00:00:00Z`) + ((h + 3) * 60 + m) * MIN
const ms = (v) => (v == null ? null : v instanceof Date ? v.getTime() : Date.parse(v))
const iso = (t) => (t == null ? null : new Date(t).toISOString())

// Dia "fechado para estimativa": anterior a hoje, ou hoje com a última coleta às 17:00 ou depois.
export function diaFechado(dia, { hoje, ultimaColeta }) {
  if (dia < hoje) return true
  if (dia > hoje) return false
  const coleta = ms(ultimaColeta)
  return coleta != null && coleta >= horaBrasilia(dia, 17)
}

// Entradas seguidas: fica a primeira. Saídas seguidas: fica a última.
function juntarRepetidas(eventos) {
  const juntos = []
  for (const e of eventos) {
    const anterior = juntos.at(-1)
    if (anterior && anterior.sentido === e.sentido) {
      if (e.sentido === 'saida') juntos[juntos.length - 1] = e
      continue
    }
    juntos.push(e)
  }
  return juntos
}

function minutosDoPar(dia, inicio, fim) {
  let minutos = Math.max(0, fim - inicio) / MIN
  if (inicio < horaBrasilia(dia, 11) && fim > horaBrasilia(dia, 14)) minutos -= 60
  return Math.max(0, minutos)
}

function jornadaDaPessoa(eventos, { dia, fechado, ultimaColeta }) {
  const lista = juntarRepetidas(
    eventos
      .filter((e) => e.sentido === 'entrada' || e.sentido === 'saida')
      .map((e) => ({ sentido: e.sentido, t: ms(e.ocorrida_em) }))
      .sort((a, b) => a.t - b.t),
  )
  const j = { minutos: 0, pares: 0, primeira_entrada: null, ultima_saida: null, estimada: false, incompleta: false, em_andamento: false }
  let total = 0
  let aberta = null
  for (const e of lista) {
    if (e.sentido === 'entrada') {
      aberta = e.t
      if (j.primeira_entrada == null) j.primeira_entrada = iso(e.t)
      continue
    }
    if (aberta == null) {
      j.incompleta = true
      continue
    }
    total += minutosDoPar(dia, aberta, e.t)
    j.pares++
    j.ultima_saida = iso(e.t)
    aberta = null
  }
  if (aberta != null) {
    let fim
    if (fechado) {
      fim = Math.max(aberta, horaBrasilia(dia, 15))
      j.estimada = true
    } else {
      const coleta = ms(ultimaColeta)
      fim = coleta != null && coleta > aberta ? coleta : aberta
      j.em_andamento = true
    }
    const minutos = minutosDoPar(dia, aberta, fim)
    total += minutos
    if (minutos > 0) j.pares++ // trecho aberto de 0 min não é par (não entra na média)
  }
  j.minutos = Math.round(total)
  return j
}

export function calcularJornadas(passagens, { dia, fechado, ultimaColeta = null }) {
  const grupos = new Map()
  for (const p of passagens) {
    if (p.person_id == null) continue // sem identificação não dá para formar jornada
    const chave = `${p.device_id}\u0000${p.person_id}`
    if (!grupos.has(chave)) grupos.set(chave, { device_id: p.device_id, person_id: p.person_id, eventos: [] })
    grupos.get(chave).eventos.push(p)
  }
  return [...grupos.values()]
    .sort((a, b) => String(a.device_id).localeCompare(String(b.device_id)) || String(a.person_id).localeCompare(String(b.person_id)))
    .map((g) => ({ device_id: g.device_id, person_id: g.person_id, ...jornadaDaPessoa(g.eventos, { dia, fechado, ultimaColeta }) }))
}
