import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import pool, { initDb, query } from './db.js'
import { repoCatraca } from './catraca-db.js'
import { repoEquipes } from './catraca-equipes-db.js'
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
  for (const t of ['equipe_membro', 'equipe', 'obra_config', 'passagem', 'pessoa_catraca', 'catraca_dia', 'catraca', 'colaborador', 'carga']) await query(`DELETE FROM catraca.${t}`)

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

// ---- Equipes (repositório) ----
const erro400 = (err) => err.status === 400

test('obraConfig e versão do link', opcoes, async () => {
  await query('DELETE FROM catraca.equipe_membro')
  await query('DELETE FROM catraca.equipe')
  await query('DELETE FROM catraca.obra_config')
  assert.deepEqual(await repoEquipes.obraConfig('teste-d1'), { device_id: 'teste-d1', obra_nome: 'Obra', projeto_id: null, link_versao: 1 })
  assert.equal(await repoEquipes.novaVersaoLink('teste-d1'), 2)
  assert.equal(await repoEquipes.novaVersaoLink('teste-d1'), 3)
  assert.equal(await repoEquipes.obraConfig('nao-existe'), null)
})

test('criar equipe valida o nome', opcoes, async () => {
  const e = await repoEquipes.criarEquipe('teste-d1', { nome: ' Alvenaria ' })
  assert.equal(e.nome, 'Alvenaria')
  await assert.rejects(() => repoEquipes.criarEquipe('teste-d1', { nome: '  ' }), erro400)
})

test('atribuir: primeira retroage, depois vale do dia olhado, mudanças futuras ficam', opcoes, async () => {
  const [a] = await repoEquipes.listarEquipes('teste-d1')
  const b = await repoEquipes.criarEquipe('teste-d1', { nome: 'Emboço' })
  const c = await repoEquipes.criarEquipe('teste-d1', { nome: 'Reboco' })
  const base = { deviceId: 'teste-d1', personId: 'teste-pe1', por: 'mestre' }
  assert.deepEqual(await repoEquipes.atribuir({ ...base, equipeId: a.id, dia: '2026-12-05' }), { desde: '2026-12-02' })
  await repoEquipes.atribuir({ ...base, equipeId: b.id, dia: '2026-12-10' })
  await repoEquipes.atribuir({ ...base, equipeId: c.id, dia: '2026-12-06' })
  const h = await repoEquipes.historico('teste-d1')
  assert.deepEqual(h.map((l) => [l.desde, l.equipe_id]), [['2026-12-02', a.id], ['2026-12-06', c.id], ['2026-12-10', b.id]])
})

test('atribuir recusa equipe de outra obra e pessoa que não passou', opcoes, async () => {
  const outra = await repoEquipes.criarEquipe('teste-d2', { nome: 'Outra' })
  const antes = await repoEquipes.historico('teste-d1')
  await assert.rejects(() => repoEquipes.atribuir({ deviceId: 'teste-d1', personId: 'teste-pe1', equipeId: outra.id, dia: '2026-12-11', por: 'mestre' }), erro400)
  const [a] = await repoEquipes.listarEquipes('teste-d1')
  await assert.rejects(() => repoEquipes.atribuir({ deviceId: 'teste-d1', personId: 'ninguem', equipeId: a.id, dia: '2026-12-11', por: 'mestre' }), erro400)
  assert.deepEqual(await repoEquipes.historico('teste-d1'), antes)
})

test('tirar da equipe quem nunca teve não grava; pendências contam quem está sem equipe', opcoes, async () => {
  await repoCatraca.salvarPassagens([mapearPassagem(log('teste-p9', { person_id: 'teste-pe2', created_at: '2026-12-03T12:00:00Z' }))])
  assert.deepEqual(await repoEquipes.atribuir({ deviceId: 'teste-d1', personId: 'teste-pe2', equipeId: null, dia: '2026-12-03', por: 'mestre' }), { desde: null })
  assert.equal((await repoEquipes.historico('teste-d1')).filter((l) => l.person_id === 'teste-pe2').length, 0)
  assert.deepEqual(await repoEquipes.pendencias('teste-d1', '2026-12-05'), [{ dia: '2026-12-03', sem_equipe: 1 }])
})

test('arquivar tira da lista mas mantém com incluirArquivadas', opcoes, async () => {
  const e = await repoEquipes.criarEquipe('teste-d1', { nome: 'Temporária' })
  await repoEquipes.arquivarEquipe('teste-d1', e.id)
  assert.ok(!(await repoEquipes.listarEquipes('teste-d1')).some((x) => x.id === e.id))
  assert.ok((await repoEquipes.listarEquipes('teste-d1', { incluirArquivadas: true })).some((x) => x.id === e.id))
  const outra = (await repoEquipes.listarEquipes('teste-d2'))[0]
  await assert.rejects(() => repoEquipes.arquivarEquipe('teste-d1', outra.id), erro400)
  await assert.rejects(() => repoEquipes.atribuir({ deviceId: 'teste-d1', personId: 'teste-pe1', equipeId: e.id, dia: '2026-12-12', por: 'mestre' }), erro400)
})

test('arquivar equipe não apaga a equipe dos dias em que a pessoa estava nela', opcoes, async () => {
  const z = await repoEquipes.criarEquipe('teste-d1', { nome: 'Fundação' })
  await repoEquipes.atribuir({ deviceId: 'teste-d1', personId: 'teste-pe1', equipeId: z.id, dia: '2026-12-02', por: 'mestre' })
  await repoEquipes.arquivarEquipe('teste-d1', z.id)
  const pessoas = await dadosCatraca('pessoas', { dia: '2026-12-02', obra: 'teste-d1' })
  const pe1 = pessoas.records.find((r) => r.person_id === 'teste-pe1')
  assert.equal(pe1.equipe, 'Fundação')
  assert.equal(pe1.equipe_id, z.id)
})

// ---- Serviços como destino (tela do mestre por serviço) ----
test('serviços do projeto trazem as datas; equipeDoServico cria uma vez e reaproveita', opcoes, async () => {
  await query("DELETE FROM projetos WHERE id_prevision IN ('teste-proj', 'teste-proj2')")
  await query("INSERT INTO projetos (id_prevision, nome_projeto) VALUES ('teste-proj', 'Projeto teste'), ('teste-proj2', 'Outro projeto')")
  await query(`INSERT INTO servicos (projeto_id, id_prevision, nome, posicao, data_inicio, data_fim)
    VALUES ('teste-proj', 'teste-s1', 'Estrutura', 1, '2026-11-01', '2026-12-20'), ('teste-proj2', 'teste-s9', 'Alheio', 1, NULL, NULL)`)
  await repoEquipes.ligarProjeto('teste-d1', 'teste-proj')
  assert.deepEqual(await repoEquipes.servicosDoProjeto('teste-proj'),
    [{ id: 'teste-s1', nome: 'Estrutura', data_inicio: '2026-11-01', data_fim: '2026-12-20' }])

  const e1 = await repoEquipes.equipeDoServico('teste-d1', 'teste-s1')
  assert.equal(e1.nome, 'Estrutura')
  assert.equal(e1.servico_id, 'teste-s1')
  const e2 = await repoEquipes.equipeDoServico('teste-d1', 'teste-s1')
  assert.equal(e2.id, e1.id)
  await assert.rejects(() => repoEquipes.equipeDoServico('teste-d1', 'teste-s9'), erro400)
  await assert.rejects(() => repoEquipes.equipeDoServico('teste-d1', ''), erro400)
})

test('equipeDoServico reaproveita equipe já ligada ao serviço e ignora a arquivada', opcoes, async () => {
  const antiga = (await repoEquipes.listarEquipes('teste-d1')).find((e) => e.servico_id === 'teste-s1')
  await repoEquipes.arquivarEquipe('teste-d1', antiga.id)
  const nova = await repoEquipes.equipeDoServico('teste-d1', 'teste-s1')
  assert.notEqual(nova.id, antiga.id)
  assert.equal((await repoEquipes.equipeDoServico('teste-d1', 'teste-s1')).id, nova.id)
})
