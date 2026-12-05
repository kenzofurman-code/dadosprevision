import test from 'node:test'
import assert from 'node:assert/strict'
import { validarDiaPainel, intervaloDoDia, montarConsultaPassagens, paginarEmMemoria } from './catraca-painel-db.js'

test('validarDiaPainel aceita data válida e usa hoje de Brasília quando vazio', () => {
  const agora = new Date('2026-12-03T01:30:00Z')
  assert.equal(validarDiaPainel('2026-11-24', agora), '2026-11-24')
  assert.equal(validarDiaPainel('', agora), '2026-12-02')
  assert.equal(validarDiaPainel(undefined, agora), '2026-12-02')
})

test('validarDiaPainel rejeita formato e data inexistente com status 400', () => {
  for (const ruim of ['abc', '2026-02-30', '02/12/2026', '2026-13-01']) {
    assert.throws(() => validarDiaPainel(ruim), (err) => {
      assert.equal(err.status, 400)
      assert.match(err.message, /Parâmetro dia inválido/)
      return true
    })
  }
})

test('intervaloDoDia cobre 21:30 de Brasília', () => {
  assert.deepEqual(intervaloDoDia('2026-12-01'), ['2026-12-01T03:00:00Z', '2026-12-02T03:00:00Z'])
  assert.deepEqual(intervaloDoDia('2026-11-30'), ['2026-11-30T03:00:00Z', '2026-12-01T03:00:00Z'])
})

test('montarConsultaPassagens filtra intervalo, obra e busca por parâmetro', () => {
  const { contagem, dados } = montarConsultaPassagens({ dia: '2026-12-01', obra: 'd1', search: 'Fulano', page: 2, pageSize: 20 })
  assert.deepEqual(contagem.params, ['2026-12-01T03:00:00Z', '2026-12-02T03:00:00Z', 'd1', '%fulano%'])
  assert.doesNotMatch(dados.sql + contagem.sql, /fulano/i)
  assert.match(dados.sql, /ocorrida_em >= \$1 AND p\.ocorrida_em < \$2/)
  assert.match(dados.sql, /ORDER BY p\.ocorrida_em DESC, p\.id/)
  assert.deepEqual(dados.params.slice(-2), [20, 40])
})

test('montarConsultaPassagens sem obra nem busca usa só o intervalo', () => {
  const { contagem } = montarConsultaPassagens({ dia: '2026-12-01' })
  assert.deepEqual(contagem.params, ['2026-12-01T03:00:00Z', '2026-12-02T03:00:00Z'])
})

test('montarConsultaPassagens limita pageSize a 200', () => {
  const { dados } = montarConsultaPassagens({ dia: '2026-12-01', pageSize: 5000 })
  assert.equal(dados.params.at(-2), 200)
})

test('paginarEmMemoria busca sem acento e sem caixa nos campos e pagina', () => {
  const linhas = [{ nome: 'José', e: 'X' }, { nome: 'Ana', e: 'Jose Ltda' }, { nome: 'Bia', e: 'Y' }]
  const r = paginarEmMemoria(linhas, { search: 'JOSE', campos: ['nome', 'e'], page: 0, pageSize: 1 })
  assert.equal(r.total, 2)
  assert.deepEqual(r.records, [{ nome: 'José', e: 'X' }])
  assert.equal(r.hasMore, true)
  const p2 = paginarEmMemoria(linhas, { search: 'jose', campos: ['nome', 'e'], page: 1, pageSize: 1 })
  assert.equal(p2.hasMore, false)
  assert.equal(paginarEmMemoria(linhas, { campos: ['nome'] }).total, 3)
})

test('busca de passagens é só pelo nome e escapa curingas', () => {
  const { contagem } = montarConsultaPassagens({ dia: '2026-12-01', search: '50%_x' })
  assert.equal(contagem.params.at(-1), '%50\\%\\_x%')
  assert.match(contagem.sql, /LOWER\(COALESCE\(p\.pessoa_nome, ''\)\) LIKE \$3 ESCAPE '\\'/)
  assert.doesNotMatch(contagem.sql, /p\.sentido|p\.pessoa_tipo/)
})
