// Cliente HTTP da coleta das catracas: login no Autodoc, entrada no CatracaView pelo GD4 e leituras da API e do GD4.
// Tokens e cookies vivem só neste closure (nunca em banco, arquivo ou log): quem guarda o cliente entre execuções
// guarda o refreshToken e evita logins novos, que podem derrubar a sessão do usuário no navegador.

const SSO = 'https://sso.autodoc.com.br/v1'
const GD4 = 'https://gd4.autodoc.com.br'
const WF = 'https://workforce-ng-api.autodoc.com.br/v1'
const ACESSAR = '/dashboard/empresa/controle-de-acesso/painel-catraca-2/acessar'
const MAX_SALTOS = 10

const SERVICO = { 'sso.autodoc.com.br': 'Autodoc', 'gd4.autodoc.com.br': 'GD4', 'workforce-ng-api.autodoc.com.br': 'CatracaView' }

// Caminho sem query e sem o prefixo /v1, para mensagens de erro sem segredos.
const caminhoLimpo = (url) => new URL(url).pathname.replace(/^\/v1(?=\/)/, '')
const servico = (url) => SERVICO[new URL(url).host] ?? new URL(url).host

export function criarClienteCatraca({
  usuario,
  senha,
  fetchImpl = fetch,
  dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  pausaMs = 0,
  timeoutMs = 60000,
} = {}) {
  if (!usuario || !senha) throw new Error('AUTODOC_USUARIO/AUTODOC_SENHA não configurados.')

  let tokens = null // { accessToken, idToken, refreshToken }
  const cookies = new Map() // host → Map(nome → valor)

  function guardarCookies(url, res) {
    const host = new URL(url).host
    const jar = cookies.get(host) ?? new Map()
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const par = c.split(';')[0]
      const i = par.indexOf('=')
      if (i > 0) jar.set(par.slice(0, i).trim(), par.slice(i + 1).trim())
    }
    cookies.set(host, jar)
  }

  function cabecalhoCookie(url) {
    const host = new URL(url).host
    const pares = [...(cookies.get(host) ?? new Map())].map(([k, v]) => `${k}=${v}`)
    if (host === new URL(GD4).host && tokens) {
      pares.unshift(`accessToken=${tokens.accessToken}`, `idToken=${tokens.idToken}`, `refreshToken=${tokens.refreshToken}`)
    }
    return pares.join('; ')
  }

  async function requisitar(url, { method = 'GET', corpo, redirect } = {}) {
    // Nunca manda tokens, cookies ou senha sem TLS (ex.: Location com http:// gerado atrás de proxy).
    if (new URL(url).protocol !== 'https:') throw new Error(`Endereço sem HTTPS recusado em ${servico(url)}.`)
    if (pausaMs > 0) await dormir(pausaMs)
    // O GD4 é Laravel: pedido que "aceita JSON" recebe 401 em vez do redirecionamento de login. Lá, pede HTML como navegador.
    const ehGd4 = new URL(url).origin === GD4
    const headers = ehGd4
      ? { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Mozilla/5.0 (compatible; dadosprevision-catraca)' }
      : { accept: 'application/json' }
    const cookie = cabecalhoCookie(url)
    if (cookie) headers.cookie = cookie
    if (corpo !== undefined) headers['content-type'] = 'application/json'
    try {
      return await fetchImpl(url, {
        method,
        headers,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        redirect,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new Error(`${servico(url)} não respondeu em ${caminhoLimpo(url)}`)
      }
      throw new Error(`${servico(url)} falhou em ${caminhoLimpo(url)}: ${err?.name ?? 'erro de rede'}`)
    }
  }

  const lerJson = async (res) => {
    try { return await res.json() } catch { return null }
  }

  async function autenticar() {
    if (tokens?.refreshToken) {
      const res = await requisitar(`${SSO}/retrieve-new-token`, { method: 'POST', corpo: { refreshToken: tokens.refreshToken } })
      const dados = res.ok ? (await lerJson(res))?.data : null
      if (dados?.accessToken && dados?.idToken) {
        tokens = { ...tokens, accessToken: dados.accessToken, idToken: dados.idToken, refreshToken: dados.refreshToken ?? tokens.refreshToken }
        return
      }
      tokens = null
    }
    const res = await requisitar(`${SSO}/auth`, { method: 'POST', corpo: { username: usuario, password: senha } })
    const json = await lerJson(res)
    const dados = json?.data
    if (!res.ok || !dados?.accessToken || !dados?.idToken || !dados?.refreshToken) {
      const tipo = json?.data?.error?.type ?? json?.error?.type ?? res.status
      throw new Error(`Login no Autodoc recusado: ${tipo}`)
    }
    tokens = { accessToken: dados.accessToken, idToken: dados.idToken, refreshToken: dados.refreshToken }
  }

  async function obterTokenRedirect() {
    let url = GD4 + ACESSAR
    for (let salto = 0; salto <= MAX_SALTOS; salto++) {
      const res = await requisitar(url, { redirect: 'manual' })
      guardarCookies(url, res)
      const local = res.headers.get('location')
      if (!local || res.status < 300 || res.status >= 400) break
      const destino = new URL(local, url)
      const token = destino.searchParams.get('tokenRedirect')
      if (token) return token
      url = destino.href
    }
    throw new Error('GD4 não aceitou a sessão (sem tokenRedirect).')
  }

  async function entrar() {
    await autenticar()
    const token = await obterTokenRedirect()
    const url = `${WF}/auth/redirect`
    cookies.delete(new URL(WF).host)
    const res = await requisitar(url, { method: 'POST', corpo: { token } })
    if (!res.ok) throw new Error(`CatracaView recusou o token de entrada: ${res.status}`)
    guardarCookies(url, res)
  }

  async function getApi(caminho) {
    const url = WF + caminho
    const res = await requisitar(url)
    if (!res.ok) throw new Error(`CatracaView respondeu ${res.status} em ${caminhoLimpo(url)}`)
    const json = await res.json()
    return json?.result ?? json
  }

  let ultimaPaginaGd4 = GD4

  // Links relativos (ex.: "?page=2") são resolvidos contra a última página lida, como no navegador.
  async function getGd4Html(caminhoOuUrl) {
    const url = new URL(caminhoOuUrl, ultimaPaginaGd4).href
    if (new URL(url).origin !== GD4) throw new Error('getGd4Html aceita só endereços HTTPS do GD4.')
    ultimaPaginaGd4 = url
    const res = await requisitar(url)
    guardarCookies(url, res)
    if (!res.ok) throw new Error(`GD4 respondeu ${res.status} em ${caminhoLimpo(url)}`)
    return res.text()
  }

  return { entrar, getApi, getGd4Html }
}
