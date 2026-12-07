// SQL das equipes das catracas (tabelas catraca.obra_config, catraca.equipe e catraca.equipe_membro).
import { query } from './db.js'
import { diaBrasilia } from './catraca-janela.js'
import { contarPendencias, desdeDaAtribuicao } from './catraca-equipes.js'

const erro400 = (msg) => Object.assign(new Error(msg), { status: 400 })
const DIA_MS = 24 * 60 * 60 * 1000
const somarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10)
const COLUNAS_EQUIPE = 'id, device_id, nome, servico_id, servico_nome, arquivada_em'
// Dia de Brasília (UTC−3 fixo, como o resto das catracas).
const DIA_SQL = "to_char((ocorrida_em AT TIME ZONE 'UTC') - interval '3 hours', 'YYYY-MM-DD')"

async function obraConfig(deviceId) {
  const { rows: [r] } = await query(
    `SELECT c.device_id, c.obra_nome, o.projeto_id, COALESCE(o.link_versao, 1) AS link_versao
       FROM catraca.catraca c LEFT JOIN catraca.obra_config o ON o.device_id = c.device_id
      WHERE c.device_id = $1`,
    [deviceId],
  )
  return r ?? null
}

async function ligarProjeto(deviceId, projetoId) {
  await query(
    `INSERT INTO catraca.obra_config (device_id, projeto_id) VALUES ($1, $2)
     ON CONFLICT (device_id) DO UPDATE SET projeto_id = EXCLUDED.projeto_id, atualizado_em = now()`,
    [deviceId, projetoId || null],
  )
}

async function novaVersaoLink(deviceId) {
  const { rows: [r] } = await query(
    `INSERT INTO catraca.obra_config (device_id, link_versao) VALUES ($1, 2)
     ON CONFLICT (device_id) DO UPDATE SET link_versao = catraca.obra_config.link_versao + 1, atualizado_em = now()
     RETURNING link_versao`,
    [deviceId],
  )
  return r.link_versao
}

async function listarEquipes(deviceId, { incluirArquivadas = false } = {}) {
  const { rows } = await query(
    `SELECT ${COLUNAS_EQUIPE} FROM catraca.equipe
      WHERE device_id = $1 AND ($2 OR arquivada_em IS NULL) ORDER BY nome, id`,
    [deviceId, incluirArquivadas],
  )
  return rows
}

// Inclui arquivadas: arquivar só tira da lista de escolha; os dias em que a pessoa esteve na equipe continuam dela.
async function listarEquipesTodas() {
  const { rows } = await query(`SELECT ${COLUNAS_EQUIPE} FROM catraca.equipe ORDER BY nome, id`)
  return rows
}

async function criarEquipe(deviceId, { nome, servicoId = null }) {
  const limpo = String(nome ?? '').trim()
  if (!limpo) throw erro400('Informe o nome da equipe.')
  let servicoNome = null
  if (servicoId) {
    const { rows: [s] } = await query(
      `SELECT s.nome FROM catraca.obra_config o JOIN servicos s ON s.projeto_id = o.projeto_id
        WHERE o.device_id = $1 AND s.id_prevision = $2`,
      [deviceId, String(servicoId)],
    )
    if (!s) throw erro400('Serviço não pertence ao projeto desta obra.')
    servicoNome = s.nome
  }
  const { rows: [e] } = await query(
    `INSERT INTO catraca.equipe (device_id, nome, servico_id, servico_nome) VALUES ($1, $2, $3, $4) RETURNING ${COLUNAS_EQUIPE}`,
    [deviceId, limpo, servicoId ? String(servicoId) : null, servicoNome],
  )
  return e
}

// Equipe que representa o serviço (macroetapa) nesta obra: reaproveita a ativa mais antiga ligada a ele ou cria uma
// com o nome do serviço. O serviço precisa ser do projeto ligado à obra.
async function equipeDoServico(deviceId, servicoId) {
  const id = String(servicoId ?? '')
  const { rows: [s] } = id ? await query(
    `SELECT s.nome FROM catraca.obra_config o JOIN servicos s ON s.projeto_id = o.projeto_id
      WHERE o.device_id = $1 AND s.id_prevision = $2`,
    [deviceId, id],
  ) : { rows: [] }
  if (!s) throw erro400('Serviço não pertence ao projeto desta obra.')
  const { rows: [existente] } = await query(
    `SELECT ${COLUNAS_EQUIPE} FROM catraca.equipe
      WHERE device_id = $1 AND servico_id = $2 AND arquivada_em IS NULL ORDER BY id LIMIT 1`,
    [deviceId, id],
  )
  if (existente) return existente
  const { rows: [e] } = await query(
    `INSERT INTO catraca.equipe (device_id, nome, servico_id, servico_nome) VALUES ($1, $2, $3, $2) RETURNING ${COLUNAS_EQUIPE}`,
    [deviceId, s.nome, id],
  )
  return e
}

async function arquivarEquipe(deviceId, equipeId) {
  const { rowCount } = await query(
    'UPDATE catraca.equipe SET arquivada_em = COALESCE(arquivada_em, now()) WHERE id = $1 AND device_id = $2',
    [Number(equipeId), deviceId],
  )
  if (!rowCount) throw erro400('Equipe inválida para esta obra.')
}

async function historico(deviceId = null) {
  const { rows } = await query(
    `SELECT device_id, person_id, to_char(desde, 'YYYY-MM-DD') AS desde, equipe_id
       FROM catraca.equipe_membro WHERE $1::text IS NULL OR device_id = $1 ORDER BY device_id, person_id, desde`,
    [deviceId],
  )
  return rows
}

async function atribuir({ deviceId, personId, equipeId, dia, por }) {
  const { rows: [p] } = await query(
    `SELECT min(${DIA_SQL}) AS primeiro FROM catraca.passagem
      WHERE device_id = $1 AND person_id = $2 AND pessoa_tipo = 'EMPLOYEE'`,
    [deviceId, String(personId ?? '')],
  )
  if (!p?.primeiro) throw erro400('Pessoa não passou nesta catraca.')
  if (equipeId != null) {
    const { rows: [e] } = await query(
      'SELECT 1 FROM catraca.equipe WHERE id = $1 AND device_id = $2 AND arquivada_em IS NULL',
      [Number(equipeId), deviceId],
    )
    if (!e) throw erro400('Equipe inválida para esta obra.')
  }
  const { rows: daPessoa } = await query(
    'SELECT desde FROM catraca.equipe_membro WHERE device_id = $1 AND person_id = $2',
    [deviceId, personId],
  )
  if (equipeId == null && daPessoa.length === 0) return { desde: null }
  const desde = desdeDaAtribuicao({ historicoDaPessoa: daPessoa, primeiroDia: p.primeiro, dia })
  await query(
    `INSERT INTO catraca.equipe_membro (device_id, person_id, desde, equipe_id, alterado_por) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (device_id, person_id, desde)
     DO UPDATE SET equipe_id = EXCLUDED.equipe_id, alterado_por = EXCLUDED.alterado_por, alterado_em = now()`,
    [deviceId, personId, desde, equipeId == null ? null : Number(equipeId), por],
  )
  return { desde }
}

async function pendencias(deviceId, hoje = diaBrasilia(new Date())) {
  // Início do dia de Brasília = 03:00Z (não importa catraca-painel-db, que importa este arquivo).
  const inicio = `${somarDias(hoje, -13)}T03:00:00Z`
  const fim = `${somarDias(hoje, 1)}T03:00:00Z`
  const [{ rows: presencas }, h] = await Promise.all([
    query(
      `SELECT DISTINCT ${DIA_SQL} AS dia, person_id FROM catraca.passagem
        WHERE device_id = $1 AND pessoa_tipo = 'EMPLOYEE' AND person_id IS NOT NULL AND ocorrida_em >= $2 AND ocorrida_em < $3`,
      [deviceId, inicio, fim],
    ),
    historico(deviceId),
  ])
  return contarPendencias(presencas, h)
}

async function servicosDoProjeto(projetoId) {
  if (!projetoId) return []
  const { rows } = await query(
    `SELECT id_prevision AS id, nome, to_char(data_inicio, 'YYYY-MM-DD') AS data_inicio, to_char(data_fim, 'YYYY-MM-DD') AS data_fim
       FROM servicos WHERE projeto_id = $1 ORDER BY posicao, nome`,
    [projetoId],
  )
  return rows
}

async function projetosPrevision() {
  const { rows } = await query('SELECT id_prevision AS id, nome_projeto AS nome FROM projetos ORDER BY nome_projeto')
  return rows
}

export const repoEquipes = {
  obraConfig, ligarProjeto, novaVersaoLink, listarEquipes, listarEquipesTodas, criarEquipe, equipeDoServico, arquivarEquipe,
  historico, atribuir, pendencias, servicosDoProjeto, projetosPrevision,
}
