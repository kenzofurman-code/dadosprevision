import test from 'node:test'
import assert from 'node:assert/strict'
import { diaBrasilia, janelaPadrao, janelasDoPeriodo } from './catraca-janela.js'

test('diaBrasilia usa o dia de Brasília mesmo quando já é amanhã em UTC', () => {
  assert.equal(diaBrasilia(new Date('2026-12-03T01:30:00Z')), '2026-12-02')
  assert.equal(diaBrasilia(new Date('2026-12-03T03:00:00Z')), '2026-12-03')
})

test('janelaPadrao vai de 00:00 de ontem em Brasília até agora', () => {
  assert.deepEqual(janelaPadrao(new Date('2026-12-02T12:00:00.123Z')), [{ from: '2026-12-01T03:00:00Z', to: '2026-12-02T12:00:00Z' }])
})

test('janelaPadrao às 22:30 de Brasília ainda considera ontem pelo dia de Brasília', () => {
  assert.deepEqual(janelaPadrao(new Date('2026-12-03T01:30:00Z')), [{ from: '2026-12-01T03:00:00Z', to: '2026-12-03T01:30:00Z' }])
})

test('janelasDoPeriodo gera um intervalo por dia, atravessa o mês e limita o último a agora', () => {
  assert.deepEqual(janelasDoPeriodo('2026-11-30', '2026-12-02', new Date('2026-12-02T15:00:00Z')), [
    { from: '2026-11-30T03:00:00Z', to: '2026-12-01T03:00:00Z' },
    { from: '2026-12-01T03:00:00Z', to: '2026-12-02T03:00:00Z' },
    { from: '2026-12-02T03:00:00Z', to: '2026-12-02T15:00:00Z' },
  ])
})

test('janelasDoPeriodo de um dia passado inteiro', () => {
  assert.deepEqual(janelasDoPeriodo('2026-11-24', '2026-11-24', new Date('2026-12-02T15:00:00Z')), [
    { from: '2026-11-24T03:00:00Z', to: '2026-11-25T03:00:00Z' },
  ])
})

test('janelasDoPeriodo rejeita período invertido, data inválida e futuro', () => {
  const agora = new Date('2026-12-02T15:00:00Z')
  assert.throws(() => janelasDoPeriodo('2026-12-02', '2026-12-01', agora), /período/i)
  assert.throws(() => janelasDoPeriodo('2026-13-01', '2026-13-02', agora), /inválida/i)
  assert.throws(() => janelasDoPeriodo('2026-02-30', '2026-03-01', agora), /inválida/i)
  assert.throws(() => janelasDoPeriodo('2026-12-03', '2026-12-04', agora), /futuro/i)
})
