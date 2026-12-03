import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import pool, { initDb, query } from './db.js'
import { repoCatraca } from './catraca-db.js'
import { resumoCatraca, dadosCatraca } from './catraca-painel-db.js'
import { mapearCatraca, mapearCatracaDia, mapearPassagem, mapearPessoa } from './catraca-map.js'

// Só roda contra um banco descartável: nunca apaga dados de um banco real (mesma guarda do teste do Diário).
const hostLocal = !process.env.PGHOST || ['localhost', '127.0.0.1'].includes(process.env.PGHOST)
const pular = process.env.CATRACA_TEST_DB !== '1' || !String(process.env.PGDATABASE || '').includes('teste')
  || Boolean(process.env.DATABASE_URL) || !hostLocal
const opcoes = { skip: pular && 'defina CATRACA_TEST_DB=1, PGDATABASE com "teste", PGHOST local e sem DATABASE_URL' }

after(() => pool.end())

const device = {
  device_id: 'teste-d1', device_project_id: 'dp', patrimony: 'CAT-01', type: 1, project_id: 1, project_name: 'Obra',
  is_online: true, entered_today: 5, exited_today: 2, blocked_today: 0, availability_pct: 99.1,
}
const log = (id, extra = {}) => ({
  id, device_id: 'teste-d1', project_id: 1, person_id: 'teste-pe1', person_name: 'Fulano', person_type: 'EMPLOYEE',
  event: 7, direction: 'entrada', created_at: '2026-12-02T10:00:00Z', ...extra,
})

test('grava carga, catraca, dia, passagens, pessoas e colaboradores (SQL real)', opcoes, async () => {
  await initDb()
  for (const t of ['passagem', 'pessoa_catraca', 'catraca_dia', 'catraca', 'colaborador', 'carga']) await query(`DELETE FROM catraca.${t}`)

  const id = await repoCatraca.iniciarCarga()
  await repoCatraca.salvarCatraca(mapearCatraca(device))
  await repoCatraca.salvarCatracaDia(mapearCatracaDia(device, '2026-12-02'))
  assert.equal(await repoCatraca.salvarPassagens([mapearPassagem(log('teste-p1')), mapearPassagem(log('teste-p2'))]), 2)
  await repoCatraca.salvarPessoas([mapearPessoa('teste-d1', { person_id: 'teste-pe1', name: 'Fulano', employee_id: 901 })])
  await repoCatraca.salvarColaboradores([{
    employee_id: 901, nome: 'Fulano', empreiteira: 'Emp', funcao: 'Pedreiro', cbo: '715210', status: 'OK',
    ativo: true, facial: true, obras_vinculadas: 'Obra', registro: '1',
  }])
  await repoCatraca.finalizarCarga(id, { status: 'ok', catracas: 1, passagens_novas: 2, pessoas: 1, colaboradores: 1, erros: [] })

  const { rows: [carga] } = await query('SELECT status, passagens_novas, finalizada_em FROM catraca.carga WHERE id = $1', [id])
  assert.equal(carga.status, 'ok')
  assert.equal(carga.passagens_novas, 2)
  assert.ok(carga.finalizada_em)

  const { rows: junta } = await query(`
    SELECT c.empreiteira FROM catraca.passagem p
      JOIN catraca.pessoa_catraca pc ON pc.device_id = p.device_id AND pc.person_id = p.person_id
      JOIN catraca.colaborador c ON c.employee_id = pc.employee_id`)
  assert.deepEqual(junta.map((r) => r.empreiteira), ['Emp', 'Emp'])
})

test('regravar a mesma passagem não duplica e conta zero novas', opcoes, async () => {
  assert.equal(await repoCatraca.salvarPassagens([mapearPassagem(log('teste-p1', { direction: 'saida' }))]), 0)
  const { rows } = await query("SELECT count(*)::int AS n, max(sentido) AS s FROM catraca.passagem WHERE id = 'teste-p1'")
  assert.deepEqual(rows[0], { n: 1, s: 'saida' })
})

test('catraca_dia é sobrescrita no mesmo dia', opcoes, async () => {
  await repoCatraca.salvarCatracaDia(mapearCatracaDia({ ...device, entered_today: 9 }, '2026-12-02'))
  const { rows } = await query("SELECT count(*)::int AS n, max(entradas_api) AS e FROM catraca.catraca_dia WHERE device_id = 'teste-d1'")
  assert.deepEqual(rows[0], { n: 1, e: 9 })
})

test('passagem com person_id nulo grava', opcoes, async () => {
  assert.equal(await repoCatraca.salvarPassagens([mapearPassagem(log('teste-p3', { person_id: null, person_name: null }))]), 1)
})

test('lista vazia não vai ao banco e conta zero', opcoes, async () => {
  assert.equal(await repoCatraca.salvarPassagens([]), 0)
})

test('resumoCatraca e dadosCatraca leem o dia gravado', opcoes, async () => {
  const resumo = await resumoCatraca('2026-12-02')
  assert.equal(resumo.cartoes.length, 1)
  assert.equal(resumo.cartoes[0].obra, 'Obra')
  assert.equal(resumo.ultimaCarga.status, 'ok')
  const pessoas = await dadosCatraca('pessoas', { dia: '2026-12-02' })
  assert.deepEqual(pessoas.records.map((r) => r.empreiteira), ['Emp'])
  const passagens = await dadosCatraca('passagens', { dia: '2026-12-02', search: 'fulano' })
  assert.ok(passagens.total >= 1)
  await assert.rejects(() => dadosCatraca('xyz', { dia: '2026-12-02' }), (err) => err.status === 400)
})
