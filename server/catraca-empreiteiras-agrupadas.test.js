// Testa a montagem das linhas da aba "Empreiteira × função/serviço" do painel (código do front, sem tipos no Node).
import test from 'node:test'
import assert from 'node:assert/strict'
import { empreiteirasDasLinhas, montarLinhasEmpreiteira } from '../src/components/catraca/empreiteiras-agrupadas.ts'

const linhas = [
  { device_id: 'd1', obra: 'Pace', empreiteira: 'ABC', funcao: 'Armador', pessoas: 5, minutos: 2100, estimada: false },
  { device_id: 'd1', obra: 'Pace', empreiteira: 'ABC', funcao: 'Ajudante', pessoas: 1, minutos: 390, estimada: true },
  { device_id: 'd1', obra: 'Pace', empreiteira: 'PB', funcao: 'Pedreiro', pessoas: 8, minutos: 3300, estimada: false },
  { device_id: 'd2', obra: 'Vila', empreiteira: 'ABC', funcao: 'Armador', pessoas: 2, minutos: 900, estimada: false },
]
const resumo = (ls) => ls.map((l) => [l.tipo, l.registro.obra ?? null, l.registro.empreiteira ?? null, l.registro.pessoas, l.registro.minutos])

test('lista de empreiteiras sem repetição e em ordem alfabética', () => {
  assert.deepEqual(empreiteirasDasLinhas([...linhas].reverse()), ['ABC', 'PB'])
})

test('sem agrupar: linhas como vieram e o total no fim', () => {
  assert.deepEqual(resumo(montarLinhasEmpreiteira(linhas, { empreiteira: '', agrupar: false })), [
    ['item', 'Pace', 'ABC', 5, 2100], ['item', 'Pace', 'ABC', 1, 390], ['item', 'Pace', 'PB', 8, 3300], ['item', 'Vila', 'ABC', 2, 900],
    ['total', null, null, 16, 6690],
  ])
})

test('agrupar põe um subtotal por obra e empreiteira antes das linhas dela', () => {
  const r = montarLinhasEmpreiteira(linhas, { empreiteira: '', agrupar: true })
  assert.deepEqual(resumo(r), [
    ['grupo', 'Pace', 'ABC', 6, 2490], ['item', 'Pace', 'ABC', 5, 2100], ['item', 'Pace', 'ABC', 1, 390],
    ['grupo', 'Pace', 'PB', 8, 3300], ['item', 'Pace', 'PB', 8, 3300],
    ['grupo', 'Vila', 'ABC', 2, 900], ['item', 'Vila', 'ABC', 2, 900],
    ['total', null, null, 16, 6690],
  ])
  assert.equal(r[0].registro.estimada, true)
})

test('filtrar por empreiteira mostra só ela e o total dela', () => {
  assert.deepEqual(resumo(montarLinhasEmpreiteira(linhas, { empreiteira: 'PB', agrupar: false })), [
    ['item', 'Pace', 'PB', 8, 3300], ['total', null, null, 8, 3300],
  ])
})

test('sem linhas não há total', () => {
  assert.deepEqual(montarLinhasEmpreiteira([], { empreiteira: '', agrupar: true }), [])
})
