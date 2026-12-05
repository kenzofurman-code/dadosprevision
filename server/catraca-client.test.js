import test from 'node:test'
import assert from 'node:assert/strict'
import { criarClienteCatraca } from './catraca-client.js'

const SSO = 'https://sso.autodoc.com.br/v1'
const GD4 = 'https://gd4.autodoc.com.br'
const WF = 'https://workforce-ng-api.autodoc.com.br/v1'
const ACESSAR = `${GD4}/dashboard/empresa/controle-de-acesso/painel-catraca-2/acessar`

function resposta(status, { json, text = '', location, cookies = [] } = {}) {
  const headers = new Map(location ? [['location', location]] : [])
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k) => headers.get(k.toLowerCase()) ?? null, getSetCookie: () => cookies },
    json: async () => json,
    text: async () => text,
  }
}

const tokens = (sufixo = '1') => ({ data: { accessToken: `acc-${sufixo}`, idToken: `id-${sufixo}`, refreshToken: `ref-${sufixo}`, expiresIn: 86400 } })

// Rotas padrão: login, renovação, GD4 com dois saltos até o tokenRedirect, sessão do CatracaView e API.
function rotasPadrao(extra = {}) {
  return {
    [`POST ${SSO}/auth`]: () => resposta(200, { json: tokens('1') }),
    [`POST ${SSO}/retrieve-new-token`]: () => resposta(200, { json: { data: { accessToken: 'acc-2', idToken: 'id-2' } } }),
    [`GET ${ACESSAR}`]: () => resposta(302, { location: '/dashboard/passo', cookies: ['gd4sess=abc; Path=/; HttpOnly'] }),
    [`GET ${GD4}/dashboard/passo`]: () => resposta(302, { location: 'https://catracaview-client.autodoc.com.br/?tokenRedirect=tk-unico' }),
    [`POST ${WF}/auth/redirect`]: () => resposta(200, { json: {}, cookies: ['idToken=wf-sessao; Path=/; HttpOnly; Secure'] }),
    [`GET ${WF}/devices?page=1`]: () => resposta(200, { json: { result: { data: [{ device_id: 'd1' }] } } }),
    ...extra,
  }
}

function ambiente(rotas) {
  const chamadas = []
  const esperas = []
  const fetchImpl = async (url, init = {}) => {
    const metodo = init.method ?? 'GET'
    chamadas.push({ chave: `${metodo} ${url}`, url, init })
    const r = rotas[`${metodo} ${url}`]
    if (!r) throw new Error(`sem rota ${metodo} ${url}`)
    return r(init)
  }
  return { chamadas, esperas, fetchImpl, dormir: async (ms) => { esperas.push(ms) } }
}

const novoCliente = (amb, extra = {}) =>
  criarClienteCatraca({ usuario: 'eu@empresa.com', senha: 'segredo-123', fetchImpl: amb.fetchImpl, dormir: amb.dormir, ...extra })

test('sem usuário ou senha não cria o cliente', () => {
  assert.throws(() => criarClienteCatraca({ usuario: '', senha: 'x' }), /AUTODOC_USUARIO\/AUTODOC_SENHA/)
  assert.throws(() => criarClienteCatraca({ usuario: 'x' }), /AUTODOC_USUARIO\/AUTODOC_SENHA/)
})

test('primeira entrada faz login, segue o GD4 e abre a sessão', async () => {
  const amb = ambiente(rotasPadrao())
  const cliente = novoCliente(amb)
  await cliente.entrar()
  assert.deepEqual(amb.chamadas.map((c) => c.chave), [
    `POST ${SSO}/auth`, `GET ${ACESSAR}`, `GET ${GD4}/dashboard/passo`, `POST ${WF}/auth/redirect`,
  ])
  assert.deepEqual(JSON.parse(amb.chamadas[0].init.body), { username: 'eu@empresa.com', password: 'segredo-123' })
  assert.match(amb.chamadas[1].init.headers.cookie, /accessToken=acc-1/)
  assert.match(amb.chamadas[1].init.headers.cookie, /idToken=id-1/)
  assert.match(amb.chamadas[1].init.headers.cookie, /refreshToken=ref-1/)
  assert.equal(amb.chamadas[1].init.redirect, 'manual')
  assert.match(amb.chamadas[2].init.headers.cookie, /gd4sess=abc/)
  assert.deepEqual(JSON.parse(amb.chamadas[3].init.body), { token: 'tk-unico' })

  await cliente.getApi('/devices?page=1')
  assert.equal(amb.chamadas[4].init.headers.cookie, 'idToken=wf-sessao')
})

test('pedidos ao GD4 pedem HTML como navegador; à API pedem JSON', async () => {
  const amb = ambiente(rotasPadrao())
  const cliente = novoCliente(amb)
  await cliente.entrar()
  await cliente.getApi('/devices?page=1')
  for (const c of amb.chamadas.filter((x) => x.url.startsWith(GD4))) {
    assert.doesNotMatch(c.init.headers.accept, /json/)
    assert.match(c.init.headers.accept, /text\/html/)
    assert.match(c.init.headers['user-agent'], /Mozilla/)
  }
  assert.match(amb.chamadas.at(-1).init.headers.accept, /application\/json/)
})

test('segunda entrada renova pelo refreshToken sem logar', async () => {
  const amb = ambiente(rotasPadrao())
  const cliente = novoCliente(amb)
  await cliente.entrar()
  amb.chamadas.length = 0
  await cliente.entrar()
  const chaves = amb.chamadas.map((c) => c.chave)
  assert.ok(!chaves.includes(`POST ${SSO}/auth`))
  assert.equal(chaves[0], `POST ${SSO}/retrieve-new-token`)
  assert.deepEqual(JSON.parse(amb.chamadas[0].init.body), { refreshToken: 'ref-1' })
  assert.match(amb.chamadas[1].init.headers.cookie, /accessToken=acc-2/)
  assert.match(amb.chamadas[1].init.headers.cookie, /refreshToken=ref-1/)
})

test('renovação recusada cai para um único login', async () => {
  const amb = ambiente(rotasPadrao({ [`POST ${SSO}/retrieve-new-token`]: () => resposta(401, { json: {} }) }))
  const cliente = novoCliente(amb)
  await cliente.entrar()
  amb.chamadas.length = 0
  await cliente.entrar()
  const chaves = amb.chamadas.map((c) => c.chave)
  assert.deepEqual(chaves.slice(0, 2), [`POST ${SSO}/retrieve-new-token`, `POST ${SSO}/auth`])
  assert.equal(chaves.filter((c) => c === `POST ${SSO}/auth`).length, 1)
})

test('login recusado vira erro com o tipo, sem a senha', async () => {
  const amb = ambiente(rotasPadrao({
    [`POST ${SSO}/auth`]: () => resposta(400, { json: { data: { error: { type: 'FirstAccessException' } } } }),
  }))
  await assert.rejects(() => novoCliente(amb).entrar(), (err) => {
    assert.match(err.message, /FirstAccessException/)
    assert.doesNotMatch(err.message, /segredo-123|eu@empresa/)
    return true
  })
})

test('GD4 sem tokenRedirect vira erro claro', async () => {
  const amb = ambiente(rotasPadrao({
    [`GET ${ACESSAR}`]: () => resposta(302, { location: `${GD4}/login` }),
    [`GET ${GD4}/login`]: () => resposta(200, { text: '<form id="login"></form>' }),
  }))
  await assert.rejects(() => novoCliente(amb).entrar(), /GD4 não aceitou a sessão/)
})

test('laço de redirecionamento para depois de 10 saltos', async () => {
  const amb = ambiente(rotasPadrao({
    [`GET ${ACESSAR}`]: () => resposta(302, { location: `${GD4}/volta` }),
    [`GET ${GD4}/volta`]: () => resposta(302, { location: `${GD4}/volta` }),
  }))
  await assert.rejects(() => novoCliente(amb).entrar(), /GD4 não aceitou a sessão/)
  assert.ok(amb.chamadas.length <= 13)
})

test('CatracaView recusando o token vira erro com status', async () => {
  const amb = ambiente(rotasPadrao({ [`POST ${WF}/auth/redirect`]: () => resposta(401, { json: {} }) }))
  await assert.rejects(() => novoCliente(amb).entrar(), /CatracaView recusou o token de entrada: 401/)
})

test('getApi desembrulha result', async () => {
  const amb = ambiente(rotasPadrao())
  const cliente = novoCliente(amb)
  await cliente.entrar()
  assert.deepEqual(await cliente.getApi('/devices?page=1'), { data: [{ device_id: 'd1' }] })
})

test('getGd4Html aceita caminho ou URL absoluta e manda os cookies do GD4', async () => {
  const lista = `${GD4}/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1`
  const amb = ambiente(rotasPadrao({
    [`GET ${lista}`]: () => resposta(200, { text: '<table></table>' }),
    [`GET ${lista}&page=2`]: () => resposta(200, { text: '<p>2</p>' }),
  }))
  const cliente = novoCliente(amb)
  await cliente.entrar()
  assert.equal(await cliente.getGd4Html('/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1'), '<table></table>')
  assert.equal(await cliente.getGd4Html(`${lista}&page=2`), '<p>2</p>')
  const ultima = amb.chamadas.at(-1).init.headers.cookie
  assert.match(ultima, /gd4sess=abc/)
  assert.match(ultima, /accessToken=acc-1/)
})

test('redirecionamento para http não recebe os tokens', async () => {
  const amb = ambiente(rotasPadrao({ [`GET ${ACESSAR}`]: () => resposta(302, { location: 'http://gd4.autodoc.com.br/dashboard/passo' }) }))
  await assert.rejects(() => novoCliente(amb).entrar(), /HTTPS/)
  assert.ok(!amb.chamadas.some((c) => c.url.startsWith('http:')))
})

test('getGd4Html recusa http e outro host sem fazer a requisição', async () => {
  const amb = ambiente(rotasPadrao())
  const cliente = novoCliente(amb)
  await cliente.entrar()
  const antes = amb.chamadas.length
  await assert.rejects(() => cliente.getGd4Html('http://gd4.autodoc.com.br/dashboard/x'), /HTTPS|GD4/)
  await assert.rejects(() => cliente.getGd4Html('https://outro.exemplo.com/x'), /GD4/)
  assert.equal(amb.chamadas.length, antes)
})

test('getGd4Html resolve link relativo contra a última página do GD4', async () => {
  const lista = `${GD4}/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1`
  const amb = ambiente(rotasPadrao({
    [`GET ${lista}`]: () => resposta(200, { text: 'p1' }),
    [`GET ${GD4}/dashboard/empresa/colaborador/listar?page=2`]: () => resposta(200, { text: 'p2' }),
  }))
  const cliente = novoCliente(amb)
  await cliente.entrar()
  await cliente.getGd4Html('/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1')
  assert.equal(await cliente.getGd4Html('?page=2'), 'p2')
})

test('erros HTTP não vazam tokens, cookies nem a query', async () => {
  const amb = ambiente(rotasPadrao({ [`GET ${WF}/devices?page=1`]: () => resposta(500, { json: {} }) }))
  const cliente = novoCliente(amb)
  await cliente.entrar()
  await assert.rejects(() => cliente.getApi('/devices?page=1'), (err) => {
    assert.match(err.message, /respondeu 500 em \/devices$/)
    assert.doesNotMatch(err.message, /acc-1|id-1|ref-1|wf-sessao|segredo|page=/)
    return true
  })
})

test('timeout vira mensagem própria sem vazar segredos', async () => {
  const erro = Object.assign(new Error('aborted'), { name: 'TimeoutError' })
  const cliente = criarClienteCatraca({ usuario: 'u', senha: 'segredo-123', fetchImpl: async () => { throw erro } })
  await assert.rejects(() => cliente.entrar(), (err) => {
    assert.match(err.message, /não respondeu em \/auth/)
    assert.doesNotMatch(err.message, /segredo/)
    return true
  })
})

test('cada requisição leva AbortSignal de timeout', async () => {
  const amb = ambiente(rotasPadrao())
  await novoCliente(amb).entrar()
  for (const c of amb.chamadas) assert.ok(c.init.signal instanceof AbortSignal)
})

test('pausaMs dorme antes de cada requisição', async () => {
  const amb = ambiente(rotasPadrao())
  await novoCliente(amb, { pausaMs: 200 }).entrar()
  assert.deepEqual(amb.esperas, [200, 200, 200, 200])
})
