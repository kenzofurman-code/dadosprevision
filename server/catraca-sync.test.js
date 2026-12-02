import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { sincronizarCatraca, executarSincronizacaoCatraca } from './catraca-sync.js'

const HTML = fs.readFileSync(new URL('./fixtures/gd4-colaboradores.html', import.meta.url), 'utf8')
const HTML_ULTIMA = HTML.replace(/<a [^>]*rel="next"[^>]*>\s*<\/a>/, '')
const LISTA = '/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1'
const PAG2 = 'https://gd4.autodoc.com.br/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1&page=2'
const DEVICES = '/devices?page=1&page_size=200&only_operational=true'
const AGORA = new Date('2026-12-02T12:00:00Z')
const JANELA = 'from=2026-12-01T03:00:00Z&to=2026-12-02T12:00:00Z'
const logs = (id, n, janela = JANELA) => `/devices/${id}/access-logs?page=${n}&page_size=50&${janela}`
const pessoas = (id, n) => `/devices/${id}/persons?page=${n}&page_size=50`

const dev = (id) => ({ device_id: id, patrimony: `CAT-${id}`, project_name: 'Obra' })
const passagens = (prefixo, n) => Array.from({ length: n }, (_, i) => ({ id: `${prefixo}-${i}`, device_id: 'd', created_at: '2026-12-02T10:00:00Z' }))
const pagina = (data, total, page = 1) => ({ data, total, page, page_size: 50 })

function clienteFalso(rotas, gd4 = { [LISTA]: HTML, [PAG2]: HTML_ULTIMA }, { falhaEntrar } = {}) {
  const chamadas = []
  const responder = (tabela, chave) => {
    chamadas.push(chave)
    const r = tabela[chave]
    if (r instanceof Error) throw r
    if (r === undefined) throw new Error(`sem rota ${chave}`)
    return typeof r === 'function' ? r() : r
  }
  return {
    chamadas,
    async entrar() { chamadas.push('entrar'); if (falhaEntrar) throw falhaEntrar },
    async getApi(c) { return responder(rotas, c) },
    async getGd4Html(c) { return responder(gd4, c) },
  }
}

function repoFalso() {
  const reg = { catracas: [], dias: [], passagens: [], pessoas: [], colaboradores: [], cargas: [] }
  return {
    reg,
    async iniciarCarga() { return 7 },
    async finalizarCarga(id, r) { reg.cargas.push({ id, ...r }) },
    async salvarCatraca(l) { reg.catracas.push(l.device_id) },
    async salvarCatracaDia(l) { reg.dias.push(`${l.device_id}@${l.data}`) },
    async salvarPassagens(ls) { reg.passagens.push(...ls.map((l) => l.id)); return ls.length },
    async salvarPessoas(ls) { reg.pessoas.push(...ls.map((l) => l.person_id)) },
    async salvarColaboradores(ls) { reg.colaboradores.push(...ls.map((l) => l.employee_id)) },
  }
}

const rotasUmaCatraca = (extra = {}) => ({
  [DEVICES]: { data: [dev('d1')] },
  [logs('d1', 1)]: pagina(passagens('a', 2), 2),
  [pessoas('d1', 1)]: pagina([{ person_id: 'pe1' }], 1),
  ...extra,
})

const rodar = (client, repo, extra = {}) => sincronizarCatraca({ client, repo, agora: () => AGORA, ...extra })

test('carga completa grava tudo e fica ok', async () => {
  const repo = repoFalso()
  const r = await rodar(clienteFalso(rotasUmaCatraca()), repo)
  assert.deepEqual(r, { status: 'ok', catracas: 1, passagens_novas: 2, pessoas: 1, colaboradores: 6, erros: [] })
  assert.deepEqual(repo.reg.dias, ['d1@2026-12-02'])
  assert.deepEqual(repo.reg.colaboradores, [901, 902, 903, 901, 902, 903])
  assert.deepEqual(repo.reg.cargas, [{ id: 7, ...r }])
})

test('falha no entrar vira erro e não chama a API', async () => {
  const client = clienteFalso(rotasUmaCatraca(), undefined, { falhaEntrar: new Error('Login no Autodoc recusado: NotAuthorizedException') })
  const repo = repoFalso()
  const r = await rodar(client, repo)
  assert.equal(r.status, 'erro')
  assert.deepEqual(client.chamadas, ['entrar'])
  assert.deepEqual(r.erros, [{ etapa: 'entrada', erro: 'Login no Autodoc recusado: NotAuthorizedException' }])
  assert.equal(repo.reg.cargas[0].status, 'erro')
})

test('falha ao listar catracas vira erro', async () => {
  const r = await rodar(clienteFalso({ [DEVICES]: new Error('CatracaView respondeu 500 em /devices') }), repoFalso())
  assert.equal(r.status, 'erro')
  assert.deepEqual(r.erros, [{ etapa: 'catracas', erro: 'CatracaView respondeu 500 em /devices' }])
})

test('falha numa catraca vira parcial e as outras seguem', async () => {
  const repo = repoFalso()
  const r = await rodar(clienteFalso(rotasUmaCatraca({
    [DEVICES]: { data: [dev('d0'), dev('d1')] },
    [logs('d0', 1)]: new Error('CatracaView respondeu 502 em /devices/d0/access-logs'),
  })), repo)
  assert.equal(r.status, 'parcial')
  assert.equal(r.catracas, 1)
  assert.deepEqual(r.erros, [{ catraca: 'CAT-d0', erro: 'CatracaView respondeu 502 em /devices/d0/access-logs' }])
  assert.deepEqual(repo.reg.passagens, ['a-0', 'a-1'])
})

test('falha no GD4 vira parcial e as catracas ficam gravadas', async () => {
  const repo = repoFalso()
  const r = await rodar(clienteFalso(rotasUmaCatraca(), { [LISTA]: new Error('GD4 respondeu 500 em /dashboard') }), repo)
  assert.equal(r.status, 'parcial')
  assert.deepEqual(r.erros, [{ etapa: 'colaboradores', erro: 'GD4 respondeu 500 em /dashboard' }])
  assert.deepEqual(repo.reg.catracas, ['d1'])
})

test('GD4 sem nenhum colaborador vira parcial (sessão provavelmente recusada)', async () => {
  const r = await rodar(clienteFalso(rotasUmaCatraca(), { [LISTA]: '<form id="login"></form>' }), repoFalso())
  assert.equal(r.status, 'parcial')
  assert.match(r.erros[0].erro, /nenhum colaborador/)
})

test('pagina passagens até cobrir o total', async () => {
  const repo = repoFalso()
  const client = clienteFalso(rotasUmaCatraca({
    [logs('d1', 1)]: pagina(passagens('p1', 50), 120, 1),
    [logs('d1', 2)]: pagina(passagens('p2', 50), 120, 2),
    [logs('d1', 3)]: pagina(passagens('p3', 20), 120, 3),
  }))
  const r = await rodar(client, repo)
  assert.equal(r.passagens_novas, 120)
  assert.ok(!client.chamadas.includes(logs('d1', 4)))
})

test('para na página vazia antes do total', async () => {
  const client = clienteFalso(rotasUmaCatraca({
    [logs('d1', 1)]: pagina(passagens('p1', 50), 200, 1),
    [logs('d1', 2)]: pagina([], 200, 2),
  }))
  const r = await rodar(client, repoFalso())
  assert.equal(r.status, 'ok')
  assert.equal(r.passagens_novas, 50)
})

test('sem total na resposta segue até a página vazia', async () => {
  const semTotal = (data, page) => ({ data, page, page_size: 50 })
  const r = await rodar(clienteFalso(rotasUmaCatraca({
    [logs('d1', 1)]: semTotal(passagens('p1', 50), 1),
    [logs('d1', 2)]: semTotal(passagens('p2', 50), 2),
    [logs('d1', 3)]: semTotal([], 3),
  })), repoFalso())
  assert.equal(r.passagens_novas, 100)
})

test('teto de páginas vira erro na catraca', async () => {
  const rotas = rotasUmaCatraca()
  for (let n = 1; n <= 1001; n++) rotas[logs('d1', n)] = pagina([{ id: `x${n}`, device_id: 'd1' }], 999999, n)
  const r = await rodar(clienteFalso(rotas), repoFalso())
  assert.equal(r.status, 'parcial')
  assert.match(r.erros[0].erro, /1000 páginas/)
})

test('período manual consulta um intervalo por dia', async () => {
  const j1 = 'from=2026-11-30T03:00:00Z&to=2026-12-01T03:00:00Z'
  const j2 = 'from=2026-12-01T03:00:00Z&to=2026-12-02T03:00:00Z'
  const client = clienteFalso(rotasUmaCatraca({
    [logs('d1', 1, j1)]: pagina(passagens('n30', 1), 1),
    [logs('d1', 1, j2)]: pagina(passagens('d01', 1), 1),
  }))
  const repo = repoFalso()
  await rodar(client, repo, { periodo: { de: '2026-11-30', ate: '2026-12-01' } })
  assert.deepEqual(repo.reg.passagens, ['n30-0', 'd01-0'])
  assert.ok(!client.chamadas.includes(logs('d1', 1)))
})

test('período inválido vira erro sem chamar a Autodoc', async () => {
  const client = clienteFalso(rotasUmaCatraca())
  const r = await rodar(client, repoFalso(), { periodo: { de: '2026-12-05', ate: '2026-12-01' } })
  assert.equal(r.status, 'erro')
  assert.deepEqual(client.chamadas, [])
})

test('erros gravados têm só etapa/catraca e a mensagem', async () => {
  const r = await rodar(clienteFalso(rotasUmaCatraca({ [pessoas('d1', 1)]: new Error('CatracaView respondeu 403 em /devices/d1/persons') })), repoFalso())
  for (const e of r.erros) {
    assert.ok(Object.keys(e).every((k) => ['catraca', 'etapa', 'erro'].includes(k)))
    assert.equal(typeof e.erro, 'string')
  }
})

test('execução dupla é ignorada', async () => {
  let liberar
  const travado = new Promise((resolve) => { liberar = resolve })
  const client = clienteFalso(rotasUmaCatraca())
  client.entrar = async () => { await travado }
  const primeira = executarSincronizacaoCatraca({ client, repo: repoFalso(), agora: () => AGORA })
  assert.deepEqual(await executarSincronizacaoCatraca({ client, repo: repoFalso(), agora: () => AGORA }), { ignorado: true })
  liberar()
  assert.equal((await primeira).status, 'ok')
})
