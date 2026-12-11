// Leitura do painel "Dados catracas" (somente leitura no schema `catraca`): resumo do dia e tabelas paginadas.
import { query } from './db.js'
import { diaBrasilia } from './catraca-janela.js'
import { aplicarInversao, lerInversoes, montarPainel } from './catraca-painel.js'
import { repoEquipes } from './catraca-equipes-db.js'

const DIA_MS = 24 * 60 * 60 * 1000
const erro400 = (msg) => Object.assign(new Error(msg), { status: 400 })
const normalizar = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function validarDiaPainel(valor, agora = new Date()) {
  const dia = String(valor ?? '').trim()
  if (!dia) return diaBrasilia(agora)
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(`${dia}T00:00:00Z`))
    && new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) === dia
  if (!ok) throw erro400('Parâmetro dia inválido (use AAAA-MM-DD).')
  return dia
}

export function intervaloDoDia(dia) {
  const inicio = Date.parse(`${dia}T03:00:00Z`)
  const semMs = (t) => new Date(t).toISOString().replace('.000Z', 'Z')
  return [semMs(inicio), semMs(inicio + DIA_MS)]
}

const limitar = (pageSize) => Math.min(200, Math.max(1, Math.trunc(Number(pageSize)) || 50))
const paginaValida = (page) => Math.max(0, Math.trunc(Number(page)) || 0)

export function montarConsultaPassagens({ dia, obra = '', search = '', page = 0, pageSize = 50 }) {
  const params = intervaloDoDia(dia)
  const condicoes = ['p.ocorrida_em >= $1 AND p.ocorrida_em < $2']
  if (obra) {
    params.push(obra)
    condicoes.push(`p.device_id = $${params.length}`)
  }
  const termo = String(search || '').trim().toLowerCase()
  if (termo) {
    // Só pelo nome: sentido e tipo aparecem traduzidos na tela (e invertidos em algumas catracas), então não se busca por eles.
    params.push(`%${termo.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    condicoes.push(`LOWER(COALESCE(p.pessoa_nome, '')) LIKE $${params.length} ESCAPE '\\'`)
  }
  const from = `FROM catraca.passagem p LEFT JOIN catraca.catraca c ON c.device_id = p.device_id WHERE ${condicoes.join(' AND ')}`
  const tamanho = limitar(pageSize)
  const n = params.length
  return {
    contagem: { sql: `SELECT COUNT(*)::int AS total ${from}`, params: [...params] },
    dados: {
      sql: `SELECT p.id, p.ocorrida_em, c.obra_nome AS obra, c.patrimonio, p.device_id, p.pessoa_nome, p.pessoa_tipo, p.sentido, p.evento
        ${from} ORDER BY p.ocorrida_em DESC, p.id LIMIT $${n + 1} OFFSET $${n + 2}`,
      params: [...params, tamanho, paginaValida(page) * tamanho],
    },
  }
}

export function paginarEmMemoria(linhas, { search = '', campos = [], page = 0, pageSize = 50 } = {}) {
  const termo = normalizar(search).trim()
  const filtradas = termo ? linhas.filter((l) => campos.some((c) => normalizar(l[c]).includes(termo))) : linhas
  const tamanho = limitar(pageSize)
  const pagina = paginaValida(page)
  const records = filtradas.slice(pagina * tamanho, (pagina + 1) * tamanho)
  return { records, total: filtradas.length, page: pagina, pageSize: tamanho, hasMore: (pagina + 1) * tamanho < filtradas.length }
}

export async function carregarDia(dia) {
  const [inicio, fim] = intervaloDoDia(dia)
  const [catracas, passagens, cargas, historico, listaEquipes] = await Promise.all([
    query(
      `SELECT c.device_id, c.obra_nome, c.patrimonio, d.online, d.ultimo_contato_em, d.disponibilidade_pct
         FROM catraca.catraca c LEFT JOIN catraca.catraca_dia d ON d.device_id = c.device_id AND d.data = $1`,
      [dia],
    ),
    query(
      `SELECT id, device_id, person_id, pessoa_nome, pessoa_tipo, sentido, ocorrida_em
         FROM catraca.passagem WHERE ocorrida_em >= $1 AND ocorrida_em < $2`,
      [inicio, fim],
    ),
    query(
      `SELECT (SELECT row_to_json(x) FROM (SELECT id, iniciada_em, finalizada_em, status, passagens_novas
                 FROM catraca.carga ORDER BY id DESC LIMIT 1) x) AS ultima_carga,
              (SELECT max(finalizada_em) FROM catraca.carga WHERE status IN ('ok', 'parcial')) AS ultima_coleta`,
    ),
    repoEquipes.historico(null),
    repoEquipes.listarEquipesTodas(),
  ])
  const ids = [...new Set(passagens.rows.map((p) => p.person_id).filter(Boolean))]
  const pessoas = ids.length
    ? (await query(
      `SELECT pc.device_id, pc.person_id, pc.nome, co.empreiteira, co.funcao
         FROM catraca.pessoa_catraca pc LEFT JOIN catraca.colaborador co ON co.employee_id = pc.employee_id
        WHERE pc.person_id = ANY($1::text[])`,
      [ids],
    )).rows
    : []
  const { ultima_carga: ultimaCarga, ultima_coleta: ultimaColeta } = cargas.rows[0] ?? {}
  const painel = montarPainel({
    dia, hoje: diaBrasilia(new Date()), ultimaColeta: ultimaColeta ?? null,
    catracas: catracas.rows, passagens: passagens.rows, pessoas,
    inversoes: lerInversoes(process.env.CATRACA_SENTIDO_INVERTIDO),
    historico, listaEquipes,
  })
  return { ...painel, ultimaCarga: ultimaCarga ?? null }
}

export async function resumoCatraca(dia) {
  const { fechado, cartoes, ultimaCarga } = await carregarDia(dia)
  return { dia, fechado, ultimaCarga, cartoes }
}

const EM_MEMORIA = {
  pessoas: ['nome', 'empreiteira', 'funcao', 'equipe', 'obra'],
  empreiteiras: ['empreiteira', 'obra'],
  empreiteira_funcao: ['empreiteira', 'funcao', 'obra'],
  empreiteira_servico: ['empreiteira', 'servico', 'obra'],
  equipes: ['equipe', 'servico', 'obra'],
  catracas: ['obra', 'patrimonio'],
}

export async function dadosCatraca(tabela, { dia, obra = '', search = '', page = 0, pageSize = 50 }) {
  if (tabela === 'passagens') {
    const { contagem, dados } = montarConsultaPassagens({ dia, obra, search, page, pageSize })
    const [{ rows: [{ total }] }, { rows }] = await Promise.all([query(contagem.sql, contagem.params), query(dados.sql, dados.params)])
    const corrigidas = aplicarInversao(rows, new Map(rows.map((r) => [r.device_id, r.patrimonio])), lerInversoes(process.env.CATRACA_SENTIDO_INVERTIDO))
    const tamanho = dados.params.at(-2)
    const pagina = paginaValida(page)
    return { records: corrigidas, total, page: pagina, pageSize: tamanho, hasMore: (pagina + 1) * tamanho < total }
  }
  const campos = EM_MEMORIA[tabela]
  if (!campos) throw erro400(`Tabela de catracas desconhecida: ${tabela}`)
  const painel = await carregarDia(dia)
  const linhas = obra ? painel[tabela].filter((l) => l.device_id === obra) : painel[tabela]
  return paginarEmMemoria(linhas, { search, campos, page, pageSize })
}
