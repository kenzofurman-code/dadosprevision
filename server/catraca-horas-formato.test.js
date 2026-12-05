import test from 'node:test'
import assert from 'node:assert/strict'
import { fmtHoras, fmtDataHoraBrasilia } from '../src/components/catraca/horas-formato.ts'

test('fmtDataHoraBrasilia converte instante UTC para dd/mm/aaaa HH:MM de Brasília', () => {
  assert.equal(fmtDataHoraBrasilia('2026-12-02T10:15:00.000Z'), '02/12/2026 07:15')
  assert.equal(fmtDataHoraBrasilia('2026-12-02T00:30:00Z'), '01/12/2026 21:30')
  assert.equal(fmtDataHoraBrasilia(null), '-')
  assert.equal(fmtDataHoraBrasilia('lixo'), '-')
})

test('fmtHoras mostra horas e minutos com dois dígitos', () => {
  assert.equal(fmtHoras(540), '9h00')
  assert.equal(fmtHoras(200), '3h20')
  assert.equal(fmtHoras(5), '0h05')
  assert.equal(fmtHoras(0), '0h00')
  assert.equal(fmtHoras(6000), '100h00')
})

test('fmtHoras sem valor mostra traço', () => {
  assert.equal(fmtHoras(null), '-')
  assert.equal(fmtHoras(undefined), '-')
  assert.equal(fmtHoras(Number.NaN), '-')
})
