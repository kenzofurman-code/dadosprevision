// Orquestra a coleta das catracas: entrada no Autodoc → catracas → passagens e pessoas de cada catraca → colaboradores do GD4.
// `client` fala com a Autodoc e `repo` com o banco; ambos são injetados para permitir teste sem rede nem Postgres.
import { diaBrasilia, janelaPadrao, janelasDoPeriodo } from './catraca-janela.js'
import { mapearCatraca, mapearCatracaDia, mapearPassagem, mapearPessoa } from './catraca-map.js'
import { parsearListaColaboradores } from './catraca-gd4.js'

const DEVICES = '/devices?page=1&page_size=200&only_operational=true'
const LISTA_GD4 = '/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1'
const PAGE_SIZE = 50
const MAX_PAGINAS = 1000

// Percorre as páginas da API até a página vazia ou até cobrir o `total`, entregando cada página a `gravar`.
async function paginar(client, montarCaminho, gravar) {
  for (let page = 1; page <= MAX_PAGINAS; page++) {
    const r = await client.getApi(montarCaminho(page))
    const dados = Array.isArray(r?.data) ? r.data : []
    if (!dados.length) return
    await gravar(dados)
    // Sem `total` numérico, segue até a página vazia em vez de parar na primeira (não perde dados em silêncio).
    if (typeof r.total === 'number' && page * (r.page_size ?? PAGE_SIZE) >= r.total) return
  }
  throw new Error(`Paginação passou de ${MAX_PAGINAS} páginas em ${montarCaminho(1).split('?')[0]}`)
}

export async function sincronizarCatraca({ client, repo, log = () => {}, agora = () => new Date(), periodo = null }) {
  const cargaId = await repo.iniciarCarga()
  const resumo = { catracas: 0, passagens_novas: 0, pessoas: 0, colaboradores: 0, erros: [] }
  const momento = agora()
  let fatal = false

  async function etapaFatal(etapa, fn) {
    try {
      return await fn()
    } catch (err) {
      fatal = true
      resumo.erros.push({ etapa, erro: err.message })
      return null
    }
  }

  async function coletarCatraca(device, janelas) {
    await repo.salvarCatraca(mapearCatraca(device))
    await repo.salvarCatracaDia(mapearCatracaDia(device, diaBrasilia(momento)))
    const id = device.device_id
    for (const { from, to } of janelas) {
      await paginar(client, (page) => `/devices/${id}/access-logs?page=${page}&page_size=${PAGE_SIZE}&from=${from}&to=${to}`,
        async (dados) => { resumo.passagens_novas += await repo.salvarPassagens(dados.map(mapearPassagem)) })
    }
    await paginar(client, (page) => `/devices/${id}/persons?page=${page}&page_size=${PAGE_SIZE}`,
      async (dados) => { await repo.salvarPessoas(dados.map((p) => mapearPessoa(id, p))); resumo.pessoas += dados.length })
    resumo.catracas++
    log(`[Catraca] ${device.patrimony ?? id} (${device.project_name ?? 'sem obra'}) coletada`)
  }

  async function coletarColaboradores() {
    const vistos = new Set()
    let endereco = LISTA_GD4
    for (let n = 0; endereco && !vistos.has(endereco) && n < MAX_PAGINAS; n++) {
      vistos.add(endereco)
      const { colaboradores, proxima } = parsearListaColaboradores(await client.getGd4Html(endereco))
      if (colaboradores.length) await repo.salvarColaboradores(colaboradores)
      resumo.colaboradores += colaboradores.length
      endereco = proxima
    }
    if (!resumo.colaboradores) throw new Error('GD4 não devolveu nenhum colaborador (sessão recusada ou página mudou).')
    log(`[Catraca] GD4: ${resumo.colaboradores} colaboradores`)
  }

  const janelas = await etapaFatal('periodo', async () =>
    periodo ? janelasDoPeriodo(periodo.de, periodo.ate, momento) : janelaPadrao(momento))
  if (!fatal) await etapaFatal('entrada', () => client.entrar())
  const resposta = fatal ? null : await etapaFatal('catracas', () => client.getApi(DEVICES))
  if (!fatal && !Array.isArray(resposta?.data)) {
    fatal = true
    resumo.erros.push({ etapa: 'catracas', erro: 'Lista de catracas em formato inesperado.' })
  }

  if (!fatal) {
    for (const device of resposta.data) {
      try {
        await coletarCatraca(device, janelas)
      } catch (err) {
        resumo.erros.push({ catraca: device.patrimony ?? device.device_id, erro: err.message })
      }
    }
    try {
      await coletarColaboradores()
    } catch (err) {
      resumo.erros.push({ etapa: 'colaboradores', erro: err.message })
    }
  }

  const status = fatal ? 'erro' : resumo.erros.length ? 'parcial' : 'ok'
  await repo.finalizarCarga(cargaId, { ...resumo, status })
  return { status, ...resumo }
}

let emExecucao = false

// Evita duas coletas ao mesmo tempo dentro do mesmo processo (cron sobreposto).
export async function executarSincronizacaoCatraca(deps) {
  if (emExecucao) return { ignorado: true }
  emExecucao = true
  try {
    return await sincronizarCatraca(deps)
  } finally {
    emExecucao = false
  }
}
