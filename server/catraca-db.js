// Acesso ao banco da coleta das catracas (schema `catraca`): cargas e upserts. Só constantes entram no SQL.
import { query, withTransaction } from './db.js'
import { montarUpsert } from './diario-consulta.js'
import { COLUNAS_CATRACA, COLUNAS_CATRACA_DIA } from './catraca-map.js'

const UPSERT_CATRACA = montarUpsert('catraca.catraca', COLUNAS_CATRACA, 'device_id', {
  jsonb: ['raw'],
  extras: [['atualizado_em', 'now()']],
})
const UPSERT_CATRACA_DIA = montarUpsert('catraca.catraca_dia', COLUNAS_CATRACA_DIA, 'device_id, data', {
  extras: [['coletado_em', 'now()']],
})

const valores = (colunas, linha) => colunas.map((c) => (c === 'raw' ? JSON.stringify(linha.raw) : linha[c]))

// Upsert em lote via jsonb_to_recordset. `tipos` define colunas e tipos SQL; `chave` são as colunas do conflito.
function montarUpsertLote(tabela, tipos, chave, extra) {
  const colunas = Object.keys(tipos)
  const atualizacoes = [...colunas.filter((c) => !chave.includes(c)).map((c) => `${c} = EXCLUDED.${c}`), `${extra} = now()`]
  return {
    chave,
    sql: `INSERT INTO ${tabela} (${colunas.join(', ')}, ${extra})
      SELECT ${colunas.map((c) => `x.${c}`).join(', ')}, now()
      FROM jsonb_to_recordset($1::jsonb) AS x(${colunas.map((c) => `${c} ${tipos[c]}`).join(', ')})
      ON CONFLICT (${chave.join(', ')}) DO UPDATE SET ${atualizacoes.join(', ')}
      RETURNING (xmax = 0) AS novo`,
  }
}

const LOTE_PASSAGEM = montarUpsertLote('catraca.passagem', {
  id: 'text', device_id: 'text', project_id: 'text', log_id: 'text', entity_id: 'text', person_id: 'text',
  pessoa_nome: 'text', pessoa_tipo: 'text', evento: 'int', portal_id: 'text', sentido: 'text', ocorrida_em: 'timestamptz', raw: 'jsonb',
}, ['id'], 'coletado_em')

const LOTE_PESSOA = montarUpsertLote('catraca.pessoa_catraca', {
  device_id: 'text', person_id: 'text', nome: 'text', tipo: 'int', employee_id: 'bigint', person_device_id: 'text',
  bloqueado: 'boolean', tem_foto: 'boolean', status: 'text', registro_sincronizado_em: 'timestamptz',
  registro_tentativas: 'int', foto_sincronizada_em: 'timestamptz', foto_tentativas: 'int',
}, ['device_id', 'person_id'], 'atualizado_em')

const LOTE_COLABORADOR = montarUpsertLote('catraca.colaborador', {
  employee_id: 'bigint', nome: 'text', empreiteira: 'text', funcao: 'text', cbo: 'text', status: 'text',
  ativo: 'boolean', facial: 'boolean', obras_vinculadas: 'text', registro: 'text',
}, ['employee_id'], 'atualizado_em')

// Um mesmo lote não pode ter a chave repetida (ON CONFLICT não atualiza a mesma linha duas vezes): fica a última.
function semRepetidos(linhas, chave) {
  const porChave = new Map()
  for (const l of linhas) porChave.set(chave.map((c) => l[c]).join('\u0000'), l)
  return [...porChave.values()]
}

async function gravarLote(lote, linhas) {
  if (!linhas.length) return 0
  const unicas = semRepetidos(linhas, lote.chave)
  return withTransaction(async (q) => {
    const { rows } = await q(lote.sql, [JSON.stringify(unicas)])
    return rows.filter((r) => r.novo).length
  })
}

export const repoCatraca = {
  async iniciarCarga() {
    const { rows } = await query('INSERT INTO catraca.carga DEFAULT VALUES RETURNING id')
    return rows[0].id
  },

  async finalizarCarga(id, r) {
    await query(
      `UPDATE catraca.carga
          SET finalizada_em = now(), status = $2, catracas = $3, passagens_novas = $4, pessoas = $5, colaboradores = $6,
              erros = $7::jsonb
        WHERE id = $1`,
      [id, r.status, r.catracas, r.passagens_novas, r.pessoas, r.colaboradores, JSON.stringify(r.erros)],
    )
  },

  async salvarCatraca(linha) {
    await query(UPSERT_CATRACA, valores(COLUNAS_CATRACA, linha))
  },

  async salvarCatracaDia(linha) {
    await query(UPSERT_CATRACA_DIA, valores(COLUNAS_CATRACA_DIA, linha))
  },

  salvarPassagens: (linhas) => gravarLote(LOTE_PASSAGEM, linhas),
  salvarPessoas: (linhas) => gravarLote(LOTE_PESSOA, linhas),
  salvarColaboradores: (linhas) => gravarLote(LOTE_COLABORADOR, linhas),
}
