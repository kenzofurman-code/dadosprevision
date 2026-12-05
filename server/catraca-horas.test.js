import test from 'node:test'
import assert from 'node:assert/strict'
import { calcularJornadas, diaFechado } from './catraca-horas.js'

const DIA = '2026-12-01'
// Horário de Brasília (HH:MM, pode passar de 24h) → ISO UTC.
function iso(hhmm, dia = DIA) {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(Date.parse(`${dia}T00:00:00Z`) + ((h + 3) * 60 + m) * 60000).toISOString()
}
const p = (sentido, hhmm, person_id = 'pe1', device_id = 'd1') => ({ device_id, person_id, sentido, ocorrida_em: iso(hhmm) })
const FECHADO = { dia: DIA, fechado: true, ultimaColeta: null }
const uma = (passagens, opcoes = FECHADO) => {
  const r = calcularJornadas(passagens, opcoes)
  assert.equal(r.length, 1)
  return r[0]
}

test('dois pares com almoço registrado = 9h', () => {
  const j = uma([p('entrada', '7:00'), p('saida', '12:00'), p('entrada', '13:00'), p('saida', '17:00')])
  assert.equal(j.minutos, 540)
  assert.equal(j.pares, 2)
  assert.equal(j.estimada, false)
})

test('um par atravessando o almoço desconta 1h', () => {
  assert.equal(uma([p('entrada', '7:00'), p('saida', '17:00')]).minutos, 540)
})

test('ida rápida de manhã e volta à tarde', () => {
  assert.equal(uma([p('entrada', '8:00'), p('saida', '8:20'), p('entrada', '14:00'), p('saida', '17:00')]).minutos, 200)
})

test('7h às 14h sem almoço não desconta', () => {
  assert.equal(uma([p('entrada', '7:00'), p('saida', '14:00')]).minutos, 420)
})

test('saída não registrada fecha às 15:00 com estimativa', () => {
  const j = uma([p('entrada', '7:00'), p('saida', '12:00'), p('entrada', '13:00')])
  assert.equal(j.minutos, 420)
  assert.equal(j.estimada, true)
  assert.equal(j.pares, 2)
})

test('par estimado atravessando o almoço também desconta', () => {
  const j = uma([p('entrada', '7:00')])
  assert.equal(j.minutos, 420)
  assert.equal(j.estimada, true)
})

test('entrada após 15:00 sem saída vale 0', () => {
  const j = uma([p('entrada', '16:00')])
  assert.equal(j.minutos, 0)
  assert.equal(j.estimada, true)
})

test('entradas repetidas ficam com a primeira', () => {
  assert.equal(uma([p('entrada', '7:00'), p('entrada', '7:01'), p('saida', '12:00')]).minutos, 300)
})

test('saídas repetidas ficam com a última', () => {
  assert.equal(uma([p('entrada', '7:00'), p('saida', '11:00'), p('saida', '11:05')]).minutos, 245)
})

test('saída sem entrada é ignorada e marca incompleta', () => {
  const j = uma([p('saida', '7:00'), p('entrada', '8:00'), p('saida', '12:00')])
  assert.equal(j.minutos, 240)
  assert.equal(j.incompleta, true)
})

test('bloqueio não entra na conta', () => {
  assert.equal(uma([p('entrada', '7:00'), p('bloqueio', '9:00'), p('saida', '10:00')]).minutos, 180)
})

test('ordem de entrada da lista não importa', () => {
  assert.equal(uma([p('saida', '12:00'), p('entrada', '7:00')]).minutos, 300)
})

test('dia aberto conta até a última coleta e marca em andamento', () => {
  const j = uma([p('entrada', '7:00')], { dia: DIA, fechado: false, ultimaColeta: iso('9:30') })
  assert.equal(j.minutos, 150)
  assert.equal(j.em_andamento, true)
  assert.equal(j.estimada, false)
})

test('dia aberto sem coleta conta 0', () => {
  const j = uma([p('entrada', '7:00')], { dia: DIA, fechado: false, ultimaColeta: null })
  assert.equal(j.minutos, 0)
  assert.equal(j.em_andamento, true)
})

test('passagem às 21:30 de Brasília é tratada no horário de Brasília', () => {
  const j = uma([p('entrada', '20:00'), p('saida', '21:30')])
  assert.equal(j.minutos, 90)
  assert.equal(j.ultima_saida, '2026-12-02T00:30:00.000Z')
})

test('agrupa por catraca e pessoa em ordem estável', () => {
  const r = calcularJornadas([
    p('entrada', '7:00', 'pe2', 'd2'), p('saida', '8:00', 'pe2', 'd2'),
    p('entrada', '7:00', 'pe1', 'd1'), p('saida', '9:00', 'pe1', 'd1'),
    p('entrada', '7:00', 'pe2', 'd1'), p('saida', '7:30', 'pe2', 'd1'),
  ], FECHADO)
  assert.deepEqual(r.map((j) => `${j.device_id}/${j.person_id}/${j.minutos}`), ['d1/pe1/120', 'd1/pe2/30', 'd2/pe2/60'])
})

test('primeira_entrada e ultima_saida em ISO; sem saída fica null', () => {
  const j = uma([p('entrada', '7:00'), p('saida', '12:00')])
  assert.equal(j.primeira_entrada, iso('7:00'))
  assert.equal(j.ultima_saida, iso('12:00'))
  assert.equal(uma([p('entrada', '7:00')]).ultima_saida, null)
})

test('diaFechado', () => {
  const hoje = '2026-12-02'
  assert.equal(diaFechado('2026-12-01', { hoje, ultimaColeta: null }), true)
  assert.equal(diaFechado(hoje, { hoje, ultimaColeta: iso('17:30', hoje) }), true)
  assert.equal(diaFechado(hoje, { hoje, ultimaColeta: iso('9:30', hoje) }), false)
  assert.equal(diaFechado(hoje, { hoje, ultimaColeta: null }), false)
  assert.equal(diaFechado(hoje, { hoje, ultimaColeta: iso('17:30', '2026-12-01') }), false)
})

test('trecho aberto que vale 0 min não conta como par', () => {
  assert.equal(uma([p('entrada', '7:00')], { dia: DIA, fechado: false, ultimaColeta: null }).pares, 0)
  assert.equal(uma([p('entrada', '16:00')]).pares, 0)
  assert.equal(uma([p('entrada', '7:00')], { dia: DIA, fechado: false, ultimaColeta: iso('9:30') }).pares, 1)
})

test('passagens sem person_id ficam fora do cálculo', () => {
  const r = calcularJornadas([
    { device_id: 'd1', person_id: null, sentido: 'entrada', ocorrida_em: iso('7:00') },
    { device_id: 'd1', person_id: null, sentido: 'saida', ocorrida_em: iso('9:00') },
  ], FECHADO)
  assert.deepEqual(r, [])
})
