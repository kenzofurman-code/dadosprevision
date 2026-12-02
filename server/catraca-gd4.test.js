import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parsearListaColaboradores, COLUNAS_COLABORADOR } from './catraca-gd4.js'

const html = fs.readFileSync(new URL('./fixtures/gd4-colaboradores.html', import.meta.url), 'utf8')

test('extrai as três linhas com employee_id do link colaborador/form/<id>', () => {
  const { colaboradores } = parsearListaColaboradores(html)
  assert.deepEqual(colaboradores.map((c) => c.employee_id), [901, 902, 903])
})

test('lê nome, empreiteira, status, obras e registro com entidades decodificadas', () => {
  const [a, , c] = parsearListaColaboradores(html).colaboradores
  assert.equal(a.nome, "Fulano Exemplo D'Ávila")
  assert.equal(a.empreiteira, 'Construtora Ficticia & Filhos')
  assert.equal(a.status, 'OK')
  assert.equal(a.obras_vinculadas, 'Obra Alfa, Obra Beta')
  assert.equal(a.registro, '000123')
  assert.equal(c.registro, null)
})

test('separa função e CBO', () => {
  const [a, b, c] = parsearListaColaboradores(html).colaboradores
  assert.deepEqual([a.funcao, a.cbo], ['Pedreiro', '715210'])
  assert.deepEqual([b.funcao, b.cbo], ['Servente de Obras', '717020'])
  assert.deepEqual([c.funcao, c.cbo], ['Encarregado', null])
})

test('converte Ativo/Inativo e facial em boolean', () => {
  const [a, b] = parsearListaColaboradores(html).colaboradores
  assert.equal(a.ativo, true)
  assert.equal(a.facial, true)
  assert.equal(b.ativo, false)
  assert.equal(b.facial, false)
})

test('não guarda CPF', () => {
  const resultado = parsearListaColaboradores(html)
  assert.doesNotMatch(JSON.stringify(resultado), /\d{3}\.\d{3}|\*\*\*/)
})

test('cada colaborador tem exatamente as colunas de COLUNAS_COLABORADOR', () => {
  for (const c of parsearListaColaboradores(html).colaboradores) assert.deepEqual(Object.keys(c), COLUNAS_COLABORADOR)
})

test('devolve o link da próxima página com &amp; decodificado', () => {
  assert.equal(
    parsearListaColaboradores(html).proxima,
    'https://gd4.autodoc.com.br/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1&page=2',
  )
})

test('última página devolve proxima null', () => {
  const ultima = html.replace(/<a [^>]*rel="next"[^>]*>\s*<\/a>/, '<span class="gd4-pagination__disabled"></span>')
  assert.equal(parsearListaColaboradores(ultima).proxima, null)
})

test('HTML sem tabela devolve lista vazia', () => {
  assert.deepEqual(parsearListaColaboradores('<html><form id="login"></form></html>'), { colaboradores: [], proxima: null })
})
