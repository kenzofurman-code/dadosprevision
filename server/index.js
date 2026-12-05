import express from 'express'
import cors from 'cors'
import cron from 'node-cron'
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'
import {
  initDb,
  getProjects,
  getActivities,
  getActivityJobs,
  getGenericTable,
  getCffData,
  getAnalyticsData,
  getCurveConfig,
  saveCurveConfig,
  getGlobalCurveConfig,
  saveGlobalCurveConfig,
  getAppPreferences,
  saveAppPreferences,
  getRestrictions,
  getMegaObras,
  getMegaVinculos,
  salvarMegaVinculo,
  getMegaSummary,
  getMegaTable,
  getMegaCargasStatusDiario,
} from './db.js'
import { syncProjects, syncRestrictions } from './sync.js'
import {
  obterConfig, aplicarPadrao, salvarGrupo, excluirGrupo, atrelarEtapas,
  soltarEtapa, confirmarEtapa, previaCusto, importarCusto, obterMacro,
  obterRegras, salvarRegras, obterMicro, importarClassificacao, classificarInsumoObra,
} from './contratacoes-db.js'
import {
  repoDiario, consultarDiario, obrasDiario, resumoDiario, obterRelatorioDiario, indicadoresDiario,
} from './diario-db.js'
import {
  obterDadosCurvasFinanceiras, salvarParametrosCurvas,
  salvarVersaoCurvas, listarVersoesCurvas, obterVersaoCurvas, excluirVersaoCurvas,
  importarPagamentos, obterRealizadoProjecao, salvarVinculoEtapa, salvarMesesAtrasoEtapa,
} from './curvas-financeiras-db.js'
import { obterPainelTeorico, salvarMesBase } from './painel-teorico-db.js'
import { sincronizarIncc, sincronizarInccSeVazio } from './incc.js'
import { criarCliente } from './diario-client.js'
import { executarSincronizacaoDiario } from './diario-sync.js'
import { criarClienteCatraca } from './catraca-client.js'
import { executarSincronizacaoCatraca } from './catraca-sync.js'
import { repoCatraca } from './catraca-db.js'
import { resumoCatraca, dadosCatraca, validarDiaPainel, carregarDia } from './catraca-painel-db.js'
import { repoEquipes } from './catraca-equipes-db.js'
import { criarMestre, caminhoParaLog } from './catraca-mestre.js'
import { validarData } from './diario-consulta.js'

dotenv.config()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = Number(process.env.PORT) || 3000

app.use(cors())
app.use(express.json({ limit: '50mb' }))

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() })
})

// Projects
app.get('/api/projects', async (_req, res) => {
  try {
    const projects = await getProjects()
    res.json({ ok: true, projects })
  } catch (err) {
    console.error('Erro em /api/projects:', err)
    res.status(500).json({ error: err.message || 'Erro ao carregar projetos' })
  }
})

app.get('/api/curve-config', async (req, res) => {
  try {
    if (String(req.query.scope || '').trim() === 'global') {
      const config = await getGlobalCurveConfig()
      return res.json({ ok: true, config: config || { curves: [] } })
    }
    const projectId = String(req.query.projectId || '').trim()
    if (!projectId) return res.status(400).json({ error: 'projectId Ã© obrigatÃ³rio.' })
    const config = await getCurveConfig(projectId)
    return res.json({ ok: true, config })
  } catch (err) {
    console.error('Erro em /api/curve-config GET:', err)
    return res.status(500).json({ error: err.message || 'Erro ao carregar a configuraÃ§Ã£o das curvas.' })
  }
})

app.put('/api/curve-config', async (req, res) => {
  try {
    if (String(req.query.scope || '').trim() === 'global') {
      const incoming = req.body?.config
      const curves = Array.isArray(incoming?.curves) ? incoming.curves.slice(0, 500) : []
      const config = { curves }
      await saveGlobalCurveConfig(config)
      return res.json({ ok: true, config })
    }
    const projectId = String(req.body?.projectId || '').trim()
    if (!projectId) return res.status(400).json({ error: 'projectId Ã© obrigatÃ³rio.' })
    const incoming = req.body?.config
    const curves = Array.isArray(incoming?.curves) ? incoming.curves.slice(0, 100) : []
    const comparisonGroups = Array.isArray(incoming?.comparisonGroups)
      ? incoming.comparisonGroups.slice(0, 50).flatMap((group) => {
          const id = String(group?.id || '').trim()
          const label = String(group?.label || '').trim()
          return id && label ? [{ id, label }] : []
        })
      : []
    const linhaBaseId = incoming?.linha_base_id ? String(incoming.linha_base_id) : null
    const config = { curves, comparisonGroups, linha_base_id: linhaBaseId }
    await saveCurveConfig(projectId, config)
    return res.json({ ok: true, config })
  } catch (err) {
    console.error('Erro em /api/curve-config PUT:', err)
    return res.status(500).json({ error: err.message || 'Erro ao salvar a configuraÃ§Ã£o das curvas.' })
  }
})

app.get('/api/app-preferences', async (_req, res) => {
  try {
    const config = await getAppPreferences()
    return res.json({ ok: true, config: config || { activeProjectIds: null, activeCurveEnterprises: null } })
  } catch (err) {
    console.error('Erro em /api/app-preferences GET:', err)
    return res.status(500).json({ error: err.message || 'Erro ao carregar as preferências.' })
  }
})

app.put('/api/app-preferences', async (req, res) => {
  try {
    const incoming = req.body?.config || {}
    const normalizeList = (value) => {
      if (!Array.isArray(value)) return null
      return value.slice(0, 500).map((item) => String(item || '').trim()).filter(Boolean)
    }
    const config = {
      activeProjectIds: normalizeList(incoming.activeProjectIds),
      activeCurveEnterprises: normalizeList(incoming.activeCurveEnterprises),
    }
    await saveAppPreferences(config)
    return res.json({ ok: true, config })
  } catch (err) {
    console.error('Erro em /api/app-preferences PUT:', err)
    return res.status(500).json({ error: err.message || 'Erro ao salvar as preferências.' })
  }
})

// Unified Data Query endpoint
app.get('/api/data', async (req, res) => {
  try {
    const type = String(req.query.type || '')
    const page = Math.max(0, Number(req.query.page) || 0)
    const pageSize = Math.min(200, Math.max(10, Number(req.query.limit) || 100))
    const projectId = String(req.query.projectId || '')
    const date = String(req.query.date || '')

    if (type === 'gestaoVista') {
      const data = await getActivities({ projectId, isGestaoVista: true })
      const milestones = await getGenericTable('marcos', {
        projectId,
        page: 0,
        pageSize: 5000,
      })
      return res.json({
        ok: true,
        type,
        records: data.records,
        milestones: milestones.records,
        hasMore: false,
      })
    }

    if (type === 'activities') {
      const data = await getActivities({ projectId, page, pageSize })
      return res.json({ ok: true, type, records: data.records, page, hasMore: data.hasMore })
    }

    if (type === 'activityJobs') {
      const data = await getActivityJobs({ projectId, page, pageSize })
      return res.json({ ok: true, type, records: data.records, page, hasMore: data.hasMore })
    }

    if (type === 'dashboardCff' || type === 'budgetItems') {
      const data = await getCffData({ projectId, page, pageSize })
      return res.json({ ok: true, type, records: data.records, summary: data.summary, page, hasMore: data.hasMore })
    }

    if (type === 'restrictions') {
      const data = await getRestrictions({ projectId, page, pageSize })
      return res.json({ ok: true, type, records: data.records, page, hasMore: data.hasMore })
    }

    if (
      [
        'budgets',
        'dashboard',
        'dashboardWeekly',
        'dashboardMonthly',
        'dashboardServices',
        'dashboardFloors',
        'dashboardStates',
      ].includes(type)
    ) {
      const data = await getAnalyticsData(type, { projectId, page, pageSize })
      return res.json({
        ok: true,
        type,
        records: data.records,
        ...(type === 'dashboardMonthly' ? { baselines: data.baselines || [] } : {}),
        page,
        hasMore: data.hasMore,
      })
    }

    const tableMap = {
      floors: 'pavimentos',
      services: 'servicos',
      milestones: 'marcos',
      baselines: 'linhas_base',
      responsibles: 'responsaveis',
      budgetWeights: 'pesos_orcamento',
      measurements: 'medicoes',
    }

    const tableName = tableMap[type]
    if (tableName) {
      const data = await getGenericTable(tableName, { projectId, page, pageSize, date })
      return res.json({ ok: true, type, records: data.records, page, hasMore: data.hasMore })
    }

    return res.status(400).json({ error: `Tipo de dado desconhecido: ${type}` })
  } catch (err) {
    console.error('Erro em /api/data:', err)
    res.status(500).json({ error: err.message || 'Erro ao consultar dados' })
  }
})

// ---------------------------------------------------------------------------
// Mega ERP Endpoints
// ---------------------------------------------------------------------------

app.get('/api/mega/obras', async (_req, res) => {
  try {
    const obras = await getMegaObras()
    res.json({ ok: true, obras })
  } catch (err) {
    console.error('Erro em /api/mega/obras:', err)
    res.status(500).json({ error: err.message || 'Erro ao carregar obras do Mega' })
  }
})

app.get('/api/mega/vinculos', async (_req, res) => {
  try {
    res.json({ ok: true, ...(await getMegaVinculos()) })
  } catch (err) {
    console.error('Erro em /api/mega/vinculos:', err)
    res.status(500).json({ error: err.message || 'Erro ao carregar vínculos do Mega' })
  }
})

app.put('/api/mega/vinculos/:obra', async (req, res) => {
  try {
    await salvarMegaVinculo(req.params.obra, req.body?.id_prevision)
    res.json({ ok: true })
  } catch (err) {
    if (!err.status) console.error('Erro em PUT /api/mega/vinculos:', err)
    res.status(err.status || 500).json({ error: err.message || 'Erro ao salvar vínculo' })
  }
})

app.get('/api/mega/summary', async (req, res) => {
  try {
    const obra = String(req.query.obra || '').trim()
    const summary = await getMegaSummary(obra)
    res.json({ ok: true, summary })
  } catch (err) {
    console.error('Erro em /api/mega/summary:', err)
    res.status(500).json({ error: err.message || 'Erro ao carregar resumo do Mega' })
  }
})

app.get('/api/mega/data', async (req, res) => {
  try {
    const table = String(req.query.table || '').trim()
    const obra = String(req.query.obra || '').trim()
    const projectId = String(req.query.projectId || '').trim()
    const page = Math.max(0, Number(req.query.page) || 0)
    const pageSize = Math.min(200, Math.max(10, Number(req.query.limit) || 50))
    const search = String(req.query.search || '').trim()

    if (!table) {
      return res.status(400).json({ error: 'Parâmetro table é obrigatório.' })
    }

    const result = await getMegaTable(table, { obra, projectId, page, pageSize, search })
    res.json({ ok: true, ...result })
  } catch (err) {
    console.error('Erro em /api/mega/data:', err)
    res.status(500).json({ error: err.message || 'Erro ao consultar tabela do Mega' })
  }
})

app.get('/api/mega/cargas/status-diario', async (req, res) => {
  try {
    const data = String(req.query.data || '').trim()
    const result = await getMegaCargasStatusDiario(data)
    res.json({ ok: true, ...result })
  } catch (err) {
    console.error('Erro em /api/mega/cargas/status-diario:', err)
    res.status(500).json({ error: err.message || 'Erro ao consultar status diário das cargas' })
  }
})

// ---- Gestão de Contratações --------------------------------------------
const exigirProjeto = (valor) => {
  const id = String(valor || '').trim()
  if (!id) throw Object.assign(new Error('projectId é obrigatório.'), { status: 400 })
  return id
}
const rota = (fn) => async (req, res) => {
  try {
    res.json({ ok: true, ...(await fn(req, res)) })
  } catch (err) {
    if (!err.status) console.error(`Erro em ${req.method} ${caminhoParaLog(req.path)}:`, err)
    res.status(err.status || 500).json({ error: err.message || 'Erro na Gestão de Contratações' })
  }
}

app.get('/api/contratacoes/macro', rota((req) => obterMacro(exigirProjeto(req.query.projectId))))
app.get('/api/contratacoes/regras', rota((req) => obterRegras(exigirProjeto(req.query.projectId))))
app.put('/api/contratacoes/regras', rota((req) => salvarRegras(exigirProjeto(req.body?.projectId), req.body?.regras)))
app.get('/api/contratacoes/micro', rota((req) => {
  const grupoId = Number(req.query.grupoId)
  if (!Number.isInteger(grupoId)) throw Object.assign(new Error('grupoId inválido.'), { status: 400 })
  return obterMicro(exigirProjeto(req.query.projectId), grupoId)
}))
app.get('/api/contratacoes/config', rota((req) => obterConfig(exigirProjeto(req.query.projectId))))
app.post('/api/contratacoes/aplicar-padrao', rota((req) =>
  aplicarPadrao(exigirProjeto(req.body?.projectId), { restaurar: Boolean(req.body?.restaurar) })))
app.post('/api/contratacoes/grupos', rota((req) =>
  salvarGrupo(exigirProjeto(req.body?.projectId), req.body?.grupo || {})))
app.delete('/api/contratacoes/grupos/:id', rota(async (req) => {
  await excluirGrupo(exigirProjeto(req.query.projectId), Number(req.params.id))
  return {}
}))
app.post('/api/contratacoes/grupos/:id/etapas', rota(async (req, res) => {
  const r = await atrelarEtapas(exigirProjeto(req.body?.projectId), Number(req.params.id),
    Array.isArray(req.body?.codigos) ? req.body.codigos : [], { mover: Boolean(req.body?.mover) })
  if (r.conflitos.length) res.status(409)
  return r
}))
app.delete('/api/contratacoes/etapas/:codigo', rota(async (req) => {
  const grupoId = req.query.grupoId ? Number(req.query.grupoId) : null
  await soltarEtapa(exigirProjeto(req.query.projectId), req.params.codigo, Number.isInteger(grupoId) ? grupoId : null)
  return {}
}))
app.post('/api/contratacoes/etapas/:codigo/confirmar', rota(async (req) => {
  const grupoId = Number(req.body?.grupoId)
  await confirmarEtapa(exigirProjeto(req.body?.projectId), req.params.codigo, Number.isInteger(grupoId) ? grupoId : null)
  return {}
}))
app.post('/api/contratacoes/insumos/importar', rota((req) =>
  importarClassificacao(Array.isArray(req.body?.matriz) ? req.body.matriz : [])))
app.post('/api/contratacoes/insumos/obra', rota((req) =>
  classificarInsumoObra(exigirProjeto(req.body?.projectId), req.body?.descricao, req.body?.tipo ?? null)))
app.post('/api/contratacoes/custo/previa', rota((req) =>
  previaCusto(exigirProjeto(req.body?.projectId), Array.isArray(req.body?.matriz) ? req.body.matriz : [])))
app.post('/api/contratacoes/custo/importar', rota((req) =>
  importarCusto(exigirProjeto(req.body?.projectId), {
    referencia: req.body?.referencia, arquivo: req.body?.arquivo,
    matriz: Array.isArray(req.body?.matriz) ? req.body.matriz : [],
  })))

// ---- Curvas de Competência e Financeira -----------------------------------
app.get('/api/curvas-financeiras/dados', rota((req) =>
  obterDadosCurvasFinanceiras(exigirProjeto(req.query.projectId))))

app.post('/api/curvas-financeiras/parametros', rota((req) =>
  salvarParametrosCurvas(exigirProjeto(req.body?.projectId), {
    parametrosObra: req.body?.parametrosObra,
    parametrosEtapa: req.body?.parametrosEtapa,
    parametrosEtapas: req.body?.parametrosEtapas,
  })))

app.post('/api/curvas-financeiras/vinculos', rota((req) =>
  salvarVinculoEtapa(exigirProjeto(req.body?.projectId), {
    codigo_origem: req.body?.codigo_origem,
    codigo_destino: req.body?.codigo_destino,
    remover: Boolean(req.body?.remover),
  })))

app.post('/api/curvas-financeiras/atraso', rota((req) =>
  salvarMesesAtrasoEtapa(exigirProjeto(req.body?.projectId), {
    codigo_etapa: req.body?.codigo_etapa,
    meses: req.body?.meses,
  })))

app.get('/api/curvas-financeiras/realizado', rota((req) =>
  obterRealizadoProjecao(exigirProjeto(req.query.projectId), req.query.corte ? String(req.query.corte) : null)))
app.post('/api/curvas-financeiras/pagamentos', rota((req) =>
  importarPagamentos(exigirProjeto(req.body?.projectId), {
    arquivo: req.body?.arquivo,
    matriz: Array.isArray(req.body?.matriz) ? req.body.matriz : [],
  })))

const exigirVersaoId = (valor) => {
  const id = Number(valor)
  if (!Number.isInteger(id)) throw Object.assign(new Error('id da versão inválido.'), { status: 400 })
  return id
}
app.get('/api/curvas-financeiras/versoes', rota((req) =>
  listarVersoesCurvas(exigirProjeto(req.query.projectId))))
app.post('/api/curvas-financeiras/versoes', rota((req) =>
  salvarVersaoCurvas(exigirProjeto(req.body?.projectId), req.body?.nome)))
app.get('/api/curvas-financeiras/versoes/:id', rota((req) =>
  obterVersaoCurvas(exigirProjeto(req.query.projectId), exigirVersaoId(req.params.id))))
app.delete('/api/curvas-financeiras/versoes/:id', rota((req) =>
  excluirVersaoCurvas(exigirProjeto(req.query.projectId), exigirVersaoId(req.params.id))))

// ---- Painel 9: Teórico x Físico (INCC-DI) ----------------------------------
app.get('/api/painel-teorico', rota((req) => obterPainelTeorico(exigirProjeto(req.query.projectId))))
app.put('/api/painel-teorico/mes-base', rota((req) =>
  salvarMesBase(exigirProjeto(req.body?.projectId), req.body?.mes_base)))
app.post('/api/incc/sincronizar', rota(() => sincronizarIncc()))

// ---- Diário de Obra ------------------------------------------------------
const texto = (v) => String(v ?? '').trim()

app.get('/api/diario/obras', rota(async () => ({ obras: await obrasDiario() })))
app.get('/api/diario/summary', rota(async (req) => ({ summary: await resumoDiario(texto(req.query.obra)) })))
app.get('/api/diario/data', rota((req) => {
  const tabela = texto(req.query.table)
  if (!tabela) throw Object.assign(new Error('Parâmetro table é obrigatório.'), { status: 400 })
  return consultarDiario(tabela, {
    obra: texto(req.query.obra),
    search: texto(req.query.search),
    page: Number(req.query.page) || 0,
    pageSize: Number(req.query.limit) || 50,
  })
}))
app.get('/api/diario/relatorios/:id', rota(async (req) => {
  const detalhe = await obterRelatorioDiario(texto(req.params.id))
  if (!detalhe) throw Object.assign(new Error('Relatório não encontrado.'), { status: 404 })
  return detalhe
}))
app.get('/api/diario/indicadores', rota((req) => indicadoresDiario({
  obra: texto(req.query.obra),
  dataInicio: validarData(req.query.dataInicio, 'dataInicio'),
  dataFim: validarData(req.query.dataFim, 'dataFim'),
})))

// Painel "Dados catracas" (somente leitura no schema catraca).
app.get('/api/catraca/resumo', rota(async (req) => ({ resumo: await resumoCatraca(validarDiaPainel(req.query.dia)) })))
app.get('/api/catraca/data', rota((req) => {
  const tabela = texto(req.query.table)
  if (!tabela) throw Object.assign(new Error('Parâmetro table é obrigatório.'), { status: 400 })
  return dadosCatraca(tabela, {
    dia: validarDiaPainel(req.query.dia),
    obra: texto(req.query.obra),
    search: texto(req.query.search),
    page: Number(req.query.page) || 0,
    pageSize: Number(req.query.limit) || 50,
  })
}))

// Equipes das catracas: tela do mestre (link fixo por obra) e configuração da obra no painel.
const mestre = criarMestre({ segredo: process.env.EQUIPES_SEGREDO, repo: repoEquipes, carregarDia })
const exigirObra = (valor) => {
  const obra = texto(valor)
  if (!obra) throw Object.assign(new Error('Parâmetro obra é obrigatório.'), { status: 400 })
  return obra
}
app.get('/api/mestre/:device/:chave/dia', rota((req) => mestre.dia(req.params.device, req.params.chave, req.query.dia)))
app.post('/api/mestre/:device/:chave/equipes', rota((req) => mestre.criarEquipe(req.params.device, req.params.chave, req.body)))
app.post('/api/mestre/:device/:chave/atribuir', rota((req) => mestre.atribuir(req.params.device, req.params.chave, req.body)))
app.post('/api/mestre/:device/:chave/equipes/:id/arquivar', rota((req) => mestre.arquivar(req.params.device, req.params.chave, req.params.id)))
app.get('/api/catraca/obra-config', rota(async (req) => {
  const obra = exigirObra(req.query.obra)
  const config = await repoEquipes.obraConfig(obra)
  if (!config) throw Object.assign(new Error('Obra não encontrada.'), { status: 404 })
  const [projetos, { caminho }] = await Promise.all([repoEquipes.projetosPrevision(), mestre.linkDaObra(obra)])
  return { projeto_id: config.projeto_id, projetos, link: caminho }
}))
app.post('/api/catraca/obra-config', rota(async (req) => {
  const obra = exigirObra(req.body?.obra)
  if (!(await repoEquipes.obraConfig(obra))) throw Object.assign(new Error('Obra não encontrada.'), { status: 404 })
  await repoEquipes.ligarProjeto(obra, texto(req.body?.projeto_id) || null)
  return {}
}))
app.post('/api/catraca/obra-config/novo-link', rota(async (req) => ({ link: (await mestre.novoLink(exigirObra(req.body?.obra))).caminho })))

// Sync endpoint
app.post('/api/sync-prevision', async (req, res) => {
  try {
    const apiKey = process.env.PREVISION_API_KEY
    const restToken = process.env.PREVISION_REST_TOKEN || ''
    const projectId = req.body?.projectId ? String(req.body.projectId) : ''

    if (!apiKey) {
      return res.status(400).json({ error: 'PREVISION_API_KEY nao configurada no servidor.' })
    }

    const totals = req.body?.scope === 'restrictions'
      ? await syncRestrictions(apiKey, projectId)
      : await syncProjects(apiKey, restToken, projectId)
    return res.json({ ok: true, imported: totals.projects, totals })
  } catch (err) {
    console.error('Erro em /api/sync-prevision:', err)
    res.status(500).json({ error: err.message || 'Erro ao sincronizar com a Prevision' })
  }
})

// Static files (SPA React / Vite)
const distPath = path.join(__dirname, '../dist')
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath))
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'))
  })
}

// Start server and cron
async function start() {
  try {
    await initDb()

    // Cron job for automatic sync (Default: Every day at 20:00)
    const schedule = process.env.CRON_SYNC_SCHEDULE || '0 20 * * *'
    if (cron.validate(schedule)) {
      cron.schedule(schedule, async () => {
        console.log(`[CRON] Executando sincronizacao automatica (${new Date().toISOString()})...`)
        const apiKey = process.env.PREVISION_API_KEY
        const restToken = process.env.PREVISION_REST_TOKEN || ''
        if (apiKey) {
          await syncProjects(apiKey, restToken).catch((err) =>
            console.error('[CRON] Erro na sincronizacao automatica:', err),
          )
        }
      })
      console.log(`Agendador CRON ativo com regra: ${schedule}`)
    }

    // Diário de Obra: só agenda se houver token. Padrão 21:00 (depois da sincronização da Prevision, às 20:00).
    const tokenDiario = process.env.TOKEN_DIARIO
    const scheduleDiario = process.env.CRON_SCHEDULE_DIARIO || '0 21 * * *'
    if (tokenDiario && cron.validate(scheduleDiario)) {
      cron.schedule(scheduleDiario, () => {
        console.log(`[CRON] Sincronizando Diário de Obra (${new Date().toISOString()})...`)
        executarSincronizacaoDiario({ client: criarCliente({ token: tokenDiario }), repo: repoDiario, log: console.log })
          .then((r) => console.log(`[CRON] Diário: ${r.ignorado ? 'já em execução' : `${r.status}, ${r.novos} novos, ${r.alterados} alterados, ${r.removidos} removidos, ${r.erros.length} erros`}`))
          .catch((err) => console.error('[CRON] Erro na sincronização do Diário:', err.message))
      })
      console.log(`Agendador do Diário de Obra ativo com regra: ${scheduleDiario}`)
    } else if (!tokenDiario) {
      console.log('TOKEN_DIARIO não definido: sincronização do Diário de Obra desativada.')
    } else {
      console.warn(`CRON_SCHEDULE_DIARIO inválido ("${scheduleDiario}"): sincronização do Diário de Obra não agendada.`)
    }

    // Catracas (Autodoc): só agenda com usuário e senha. Horário de Brasília explícito (09:30 e 17:30, antes dos resumos).
    // O cliente é criado uma vez, fora do cron, para o refreshToken ficar em memória e evitar logins novos.
    const usuarioAutodoc = process.env.AUTODOC_USUARIO
    const senhaAutodoc = process.env.AUTODOC_SENHA
    const scheduleCatraca = process.env.CRON_SCHEDULE_CATRACA || '30 9,17 * * *'
    if (usuarioAutodoc && senhaAutodoc && cron.validate(scheduleCatraca)) {
      const clienteCatraca = criarClienteCatraca({ usuario: usuarioAutodoc, senha: senhaAutodoc })
      cron.schedule(scheduleCatraca, () => {
        console.log(`[CRON] Coletando catracas (${new Date().toISOString()})...`)
        executarSincronizacaoCatraca({ client: clienteCatraca, repo: repoCatraca, log: console.log })
          .then((r) => console.log(`[CRON] Catracas: ${r.ignorado ? 'já em execução' : `${r.status}, ${r.passagens_novas} passagens novas, ${r.colaboradores} colaboradores, ${r.erros.length} erros`}`))
          .catch((err) => console.error('[CRON] Erro na coleta das catracas:', err.message))
      }, { timezone: 'America/Sao_Paulo' })
      console.log(`Agendador das catracas ativo com regra: ${scheduleCatraca} (America/Sao_Paulo)`)
    } else if (!usuarioAutodoc || !senhaAutodoc) {
      console.log('AUTODOC_USUARIO/AUTODOC_SENHA não definidos: coleta das catracas desativada.')
    } else {
      console.warn(`CRON_SCHEDULE_CATRACA inválido ("${scheduleCatraca}"): coleta das catracas não agendada.`)
    }

    // INCC-DI (Painel 9): busca na subida se a tabela estiver vazia e todo dia (padrão 07:00).
    const logIncc = (r) => r && console.log(`[INCC] ${r.meses_gravados} meses gravados, último ${r.ultimo_mes}`)
    sincronizarInccSeVazio().then(logIncc).catch((err) => console.error('[INCC] Erro na carga inicial:', err.message))
    const scheduleIncc = process.env.CRON_SCHEDULE_INCC || '0 7 * * *'
    if (cron.validate(scheduleIncc)) {
      cron.schedule(scheduleIncc, () => {
        sincronizarIncc().then(logIncc).catch((err) => console.error('[CRON] Erro ao atualizar INCC-DI:', err.message))
      })
      console.log(`Agendador do INCC-DI ativo com regra: ${scheduleIncc}`)
    } else {
      console.warn(`CRON_SCHEDULE_INCC inválido ("${scheduleIncc}"): INCC-DI não agendado.`)
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Servidor Dados Prevision rodando em http://0.0.0.0:${PORT}`)
    })
  } catch (err) {
    console.error('Falha fatal ao iniciar servidor:', err)
    process.exit(1)
  }
}

start()
