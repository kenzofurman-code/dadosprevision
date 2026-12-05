import test from 'node:test'
import assert from 'node:assert/strict'
import {
  equipeNoDia, mapaEquipesNoDia, desdeDaAtribuicao, chaveMestre, conferirChave,
  contarPendencias, agruparPorEmpreiteiraFuncao, agruparPorEquipe,
} from './catraca-equipes.js'

const h = [
  { person_id: 'p1', desde: '2026-12-01', equipe_id: 1 },
  { person_id: 'p1', desde: '2026-12-08', equipe_id: 2 },
  { person_id: 'p2', desde: '2026-12-03', equipe_id: null },
]

test('equipeNoDia pega o maior desde <= dia', () => {
  assert.equal(equipeNoDia(h, 'p1', '2026-11-30'), null)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-01'), 1)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-07'), 1)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-08'), 2)
  assert.equal(equipeNoDia(h, 'p2', '2026-12-05'), null)
})

test('equipeNoDia não depende da ordem do histórico', () => {
  assert.equal(equipeNoDia([...h].reverse(), 'p1', '2026-12-09'), 2)
})

test('mapaEquipesNoDia ignora equipe nula', () => {
  assert.deepEqual([...mapaEquipesNoDia(h, '2026-12-05')], [['p1', 1]])
})

test('primeira atribuição retroage ao primeiro dia; depois vale do dia olhado', () => {
  assert.equal(desdeDaAtribuicao({ historicoDaPessoa: [], primeiroDia: '2026-11-20', dia: '2026-12-05' }), '2026-11-20')
  assert.equal(desdeDaAtribuicao({ historicoDaPessoa: [{ desde: '2026-11-20' }], primeiroDia: '2026-11-20', dia: '2026-12-03' }), '2026-12-03')
})

test('chave do mestre: estável, muda com versão e obra, confere em tempo constante', () => {
  const k = chaveMestre('segredo', 'dev1', 1)
  assert.equal(k.length, 32)
  assert.match(k, /^[A-Za-z0-9_-]+$/)
  assert.equal(chaveMestre('segredo', 'dev1', 1), k)
  assert.notEqual(chaveMestre('segredo', 'dev1', 2), k)
  assert.notEqual(chaveMestre('segredo', 'dev2', 1), k)
  assert.equal(conferirChave('segredo', 'dev1', 1, k), true)
  assert.equal(conferirChave('segredo', 'dev1', 2, k), false)
  assert.equal(conferirChave('segredo', 'dev1', 1, 'curta'), false)
  assert.equal(conferirChave('segredo', 'dev1', 1, undefined), false)
})

test('contarPendencias conta presenças sem equipe no dia', () => {
  const presencas = [
    { dia: '2026-12-02', person_id: 'p1' }, { dia: '2026-12-02', person_id: 'p3' },
    { dia: '2026-12-05', person_id: 'p1' }, { dia: '2026-12-05', person_id: 'p2' },
    { dia: '2026-12-06', person_id: 'p1' },
  ]
  assert.deepEqual(contarPendencias(presencas, h), [{ dia: '2026-12-02', sem_equipe: 1 }, { dia: '2026-12-05', sem_equipe: 1 }])
})

test('agrupamentos somam pessoas e minutos', () => {
  const ps = [
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 480, estimada: false, equipe_id: 1, equipe: 'Alvenaria', servico: 'Alvenaria' },
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 420, estimada: true, equipe_id: null, equipe: 'Sem equipe', servico: null },
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: null, minutos: 60, estimada: false, equipe_id: 1, equipe: 'Alvenaria', servico: 'Alvenaria' },
  ]
  assert.deepEqual(agruparPorEmpreiteiraFuncao(ps).map((l) => [l.funcao, l.pessoas, l.minutos, l.estimada]),
    [['Pedreiro', 2, 900, true], ['Sem função', 1, 60, false]])
  assert.deepEqual(agruparPorEquipe(ps).map((l) => [l.equipe, l.pessoas, l.minutos]),
    [['Alvenaria', 2, 540], ['Sem equipe', 1, 420]])
})

test('agruparPorEquipe põe "Sem equipe" por último mesmo com mais horas', () => {
  const ps = [
    { device_id: 'd', obra: 'Pace', minutos: 900, estimada: false, equipe_id: null, equipe: 'Sem equipe', servico: null },
    { device_id: 'd', obra: 'Pace', minutos: 60, estimada: false, equipe_id: 3, equipe: 'Emboço', servico: null },
  ]
  assert.deepEqual(agruparPorEquipe(ps).map((l) => l.equipe), ['Emboço', 'Sem equipe'])
})
