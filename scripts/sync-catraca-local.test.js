import test from 'node:test'
import assert from 'node:assert/strict'
import { lerPeriodo } from './sync-catraca-local.mjs'

const AGORA = new Date('2026-12-03T01:30:00Z') // 22:30 de 02/12 em Brasília

test('sem argumentos não há período', () => {
  assert.equal(lerPeriodo([], AGORA), null)
})

test('--de e --ate viram o período', () => {
  assert.deepEqual(lerPeriodo(['--de', '2026-11-01', '--ate', '2026-12-02'], AGORA), { de: '2026-11-01', ate: '2026-12-02' })
})

test('--de sem --ate vai até hoje em Brasília', () => {
  assert.deepEqual(lerPeriodo(['--de', '2026-11-01'], AGORA), { de: '2026-11-01', ate: '2026-12-02' })
})

test('--ate sem --de é erro', () => {
  assert.throws(() => lerPeriodo(['--ate', '2026-12-02'], AGORA), /--de/)
})

test('formato fora de AAAA-MM-DD é erro', () => {
  assert.throws(() => lerPeriodo(['--de', '01/11/2026'], AGORA), /AAAA-MM-DD/)
})
