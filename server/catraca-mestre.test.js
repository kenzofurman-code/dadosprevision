import test from 'node:test'
import assert from 'node:assert/strict'
import { criarMestre } from './catraca-mestre.js'
import { chaveMestre } from './catraca-equipes.js'

const SEGREDO = 'segredo-teste'
function montar({ segredo = SEGREDO } = {}) {
  const versoes = new Map([['d1', 1]])
  const chamadas = []
  const repo = {
    async obraConfig(d) { return versoes.has(d) ? { device_id: d, obra_nome: 'Pace', projeto_id: 'proj', link_versao: versoes.get(d) } : null },
    async novaVersaoLink(d) { versoes.set(d, versoes.get(d) + 1); return versoes.get(d) },
    async pendencias(d, hoje) { chamadas.push(['pendencias', d, hoje]); return [{ dia: '2026-12-03', sem_equipe: 2 }] },
    async listarEquipes() { return [{ id: 7, nome: 'Alvenaria', servico_id: 's1', servico_nome: 'Alvenaria' }, { id: 8, nome: 'Emboço', servico_id: null, servico_nome: null }] },
    async historico() { return [{ device_id: 'd1', person_id: 'a', desde: '2026-12-01', equipe_id: 7 }, { device_id: 'd1', person_id: 'x', desde: '2026-12-01', equipe_id: 7 }] },
    async servicosDoProjeto(p) { return p ? [{ id: 's1', nome: 'Alvenaria' }] : [] },
    async atribuir(a) { chamadas.push(['atribuir', a]); return { desde: a.dia } },
    async criarEquipe(d, c) { chamadas.push(['criarEquipe', d, c]); return { id: 9, ...c } },
    async arquivarEquipe(d, id) { chamadas.push(['arquivar', d, id]) },
    async equipeDoServico(d, s) { chamadas.push(['equipeDoServico', d, s]); return { id: 70, nome: 'Alvenaria', servico_id: s } },
  }
  const carregarDia = async (dia) => ({
    fechado: false,
    pessoas: [
      { device_id: 'd1', person_id: 'a', nome: 'Ana', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 300, estimada: false, em_andamento: true, equipe_id: 7, obra: 'Pace', pares: 1 },
      { device_id: 'd2', person_id: 'b', nome: 'Beto', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 300, estimada: false, em_andamento: false, equipe_id: null },
    ],
    dia,
  })
  const mestre = criarMestre({ segredo, repo, carregarDia, agora: () => new Date('2026-12-05T15:00:00Z') })
  return { mestre, chamadas, chave: chaveMestre(SEGREDO, 'd1', 1) }
}
const comStatus = (status) => (err) => err.status === status

test('sem segredo responde 503', async () => {
  const { mestre, chave } = montar({ segredo: '' })
  await assert.rejects(() => mestre.dia('d1', chave, '2026-12-05'), comStatus(503))
})

test('chave errada ou obra inexistente responde 404 "Link inválido."', async () => {
  const { mestre, chave } = montar()
  await assert.rejects(() => mestre.dia('d1', 'x'.repeat(32), '2026-12-05'), (e) => e.status === 404 && e.message === 'Link inválido.')
  await assert.rejects(() => mestre.dia('d9', chave, '2026-12-05'), comStatus(404))
})

test('dia traz só a obra do link, pendências, equipes com membros e serviços', async () => {
  const { mestre, chave, chamadas } = montar()
  const r = await mestre.dia('d1', chave, '2026-12-05')
  assert.deepEqual(r.obra, { device_id: 'd1', nome: 'Pace' })
  assert.equal(r.hoje, '2026-12-05')
  assert.deepEqual(r.pessoas.map((p) => p.person_id), ['a'])
  assert.deepEqual(Object.keys(r.pessoas[0]).sort(), ['empreiteira', 'em_andamento', 'equipe_id', 'estimada', 'funcao', 'minutos', 'nome', 'person_id'].sort())
  assert.deepEqual(r.pendencias, [{ dia: '2026-12-03', sem_equipe: 2 }])
  assert.deepEqual(chamadas[0], ['pendencias', 'd1', '2026-12-05'])
  assert.deepEqual(r.equipes.map((e) => [e.id, e.membros]), [[7, 2], [8, 0]])
  assert.deepEqual(r.servicos, [{ id: 's1', nome: 'Alvenaria' }])
})

test('dia no futuro responde 400', async () => {
  const { mestre, chave } = montar()
  await assert.rejects(() => mestre.dia('d1', chave, '2026-12-06'), comStatus(400))
})

test('novo link invalida a chave antiga', async () => {
  const { mestre, chave } = montar()
  const { caminho } = await mestre.novoLink('d1')
  assert.equal(caminho, `/mestre/d1/${chaveMestre(SEGREDO, 'd1', 2)}`)
  await assert.rejects(() => mestre.dia('d1', chave, '2026-12-05'), comStatus(404))
  assert.ok(await mestre.dia('d1', caminho.split('/').pop(), '2026-12-05'))
})

test('linkDaObra devolve o caminho atual; null sem segredo', async () => {
  const { mestre, chave } = montar()
  assert.deepEqual(await mestre.linkDaObra('d1'), { caminho: `/mestre/d1/${chave}` })
  assert.deepEqual(await montar({ segredo: '' }).mestre.linkDaObra('d1'), { caminho: null })
})

test('atribuir repassa por mestre e o dia validado; criar e arquivar ficam na obra do link', async () => {
  const { mestre, chave, chamadas } = montar()
  await mestre.atribuir('d1', chave, { person_id: 'a', equipe_id: 8, dia: '2026-12-04' })
  assert.deepEqual(chamadas.at(-1), ['atribuir', { deviceId: 'd1', personId: 'a', equipeId: 8, dia: '2026-12-04', por: 'mestre' }])
  await assert.rejects(() => mestre.atribuir('d1', chave, { person_id: 'a', equipe_id: 8, dia: '2026-13-40' }), comStatus(400))
  await assert.rejects(() => mestre.atribuir('d1', chave, { person_id: 'a', equipe_id: 8, dia: '2026-12-09' }), comStatus(400))
  await mestre.criarEquipe('d1', chave, { nome: 'Reboco', servico_id: 's1' })
  assert.deepEqual(chamadas.at(-1), ['criarEquipe', 'd1', { nome: 'Reboco', servicoId: 's1' }])
  await mestre.arquivar('d1', chave, '7')
  assert.deepEqual(chamadas.at(-1), ['arquivar', 'd1', '7'])
})

test('caminhoParaLog esconde a chave do mestre', async () => {
  const { caminhoParaLog } = await import('./catraca-mestre.js')
  assert.equal(caminhoParaLog('/api/mestre/d1/AbC123_-xyz/dia'), '/api/mestre/d1/…/dia')
  assert.equal(caminhoParaLog('/api/catraca/resumo'), '/api/catraca/resumo')
})

test('atribuir por serviço resolve a equipe do serviço na obra do link', async () => {
  const { mestre, chave, chamadas } = montar()
  await mestre.atribuir('d1', chave, { person_id: 'a', servico_id: 's1', dia: '2026-12-04' })
  assert.deepEqual(chamadas.at(-2), ['equipeDoServico', 'd1', 's1'])
  assert.deepEqual(chamadas.at(-1), ['atribuir', { deviceId: 'd1', personId: 'a', equipeId: 70, dia: '2026-12-04', por: 'mestre' }])
})
