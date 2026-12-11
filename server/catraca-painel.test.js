import test from 'node:test'
import assert from 'node:assert/strict'
import { montarPainel } from './catraca-painel.js'

const DIA = '2026-12-01'
const HOJE = '2026-12-02'
function iso(hhmm, dia = DIA) {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(Date.parse(`${dia}T00:00:00Z`) + ((h + 3) * 60 + m) * 60000).toISOString()
}
let seq = 0
const pass = (person_id, sentido, hhmm, { device_id = 'd1', tipo = 'EMPLOYEE', nome = `Nome ${person_id}` } = {}) =>
  ({ id: `p${seq++}`, device_id, person_id, pessoa_nome: nome, pessoa_tipo: tipo, sentido, ocorrida_em: iso(hhmm) })
const catraca = (device_id, obra_nome, extra = {}) =>
  ({ device_id, obra_nome, patrimonio: `CAT-${device_id}`, online: true, ultimo_contato_em: iso('17:00'), disponibilidade_pct: 99, ...extra })
const pessoa = (person_id, empreiteira, device_id = 'd1') => ({ device_id, person_id, nome: `Cad ${person_id}`, empreiteira, funcao: 'Pedreiro' })

const rodar = (entrada) => montarPainel({ dia: DIA, hoje: HOJE, ultimaColeta: null, catracas: [catraca('d1', 'Obra A')], passagens: [], pessoas: [], ...entrada })

test('cartão conta colaboradores distintos e horas', () => {
  const r = rodar({
    passagens: [
      pass('a', 'entrada', '7:00'), pass('a', 'saida', '12:00'), pass('a', 'entrada', '13:00'), pass('a', 'saida', '17:00'),
      pass('b', 'entrada', '8:00'), pass('b', 'entrada', '8:00'), pass('b', 'saida', '8:20'), pass('b', 'entrada', '14:00'), pass('b', 'saida', '17:00'),
    ],
    pessoas: [pessoa('a', 'Emp X'), pessoa('b', 'Emp X')],
  })
  const [c] = r.cartoes
  assert.equal(c.colaboradores, 2)
  assert.equal(c.minutos_total, 740)
  assert.equal(c.media_minutos, 370)
  assert.equal(c.obra, 'Obra A')
})

test('visitantes e usuários contam à parte e ficam fora das horas', () => {
  const r = rodar({
    passagens: [
      pass('a', 'entrada', '7:00'), pass('a', 'saida', '9:00'),
      pass('v', 'entrada', '9:00', { tipo: 'VISITOR' }), pass('v', 'entrada', '10:00', { tipo: 'VISITOR' }), pass('u', 'entrada', '9:00', { tipo: 'USER' }),
    ],
  })
  const [c] = r.cartoes
  assert.equal(c.colaboradores, 1)
  assert.equal(c.visitantes, 1)
  assert.equal(c.usuarios, 1)
  assert.equal(c.minutos_total, 120)
  assert.deepEqual(r.pessoas.map((x) => x.person_id), ['a'])
})

test('top 3 empreiteiras por pessoas, empate desfeito por minutos', () => {
  const ps = []
  const cad = []
  const add = (id, emp, saida) => { ps.push(pass(id, 'entrada', '7:00'), pass(id, 'saida', saida)); cad.push(pessoa(id, emp)) }
  add('a1', 'A', '8:00'); add('a2', 'A', '8:00'); add('a3', 'A', '8:00')
  add('b1', 'B', '8:00'); add('b2', 'B', '8:00')
  add('c1', 'C', '10:00'); add('c2', 'C', '10:00')
  add('d1', 'D', '8:00')
  const r = rodar({ passagens: ps, pessoas: cad })
  assert.deepEqual(r.cartoes[0].top_empreiteiras, [
    { empreiteira: 'A', pessoas: 3, minutos: 180 },
    { empreiteira: 'C', pessoas: 2, minutos: 360 },
    { empreiteira: 'B', pessoas: 2, minutos: 120 },
  ])
})

test('pessoa sem cadastro vira Sem cadastro no GD4 com nome da passagem', () => {
  const r = rodar({ passagens: [pass('x', 'entrada', '7:00', { nome: 'Fulano Passagem' }), pass('x', 'saida', '8:00')] })
  assert.equal(r.pessoas[0].nome, 'Fulano Passagem')
  assert.equal(r.pessoas[0].empreiteira, 'Sem cadastro no GD4')
  assert.equal(r.cartoes[0].top_empreiteiras[0].empreiteira, 'Sem cadastro no GD4')
})

test('nome cai para o cadastro quando a passagem não traz', () => {
  const r = rodar({ passagens: [pass('a', 'entrada', '7:00', { nome: null }), pass('a', 'saida', '8:00', { nome: null })], pessoas: [pessoa('a', 'E')] })
  assert.equal(r.pessoas[0].nome, 'Cad a')
  assert.equal(r.pessoas[0].funcao, 'Pedreiro')
})

test('catraca sem passagens e sem dado do dia aparece zerada', () => {
  const r = rodar({ catracas: [catraca('d1', 'Obra A', { online: null, ultimo_contato_em: null, disponibilidade_pct: null })] })
  const [c] = r.cartoes
  assert.equal(c.colaboradores, 0)
  assert.equal(c.minutos_total, 0)
  assert.equal(c.media_minutos, null)
  assert.equal(c.online, null)
  assert.deepEqual(c.top_empreiteiras, [])
  assert.equal(c.visitantes, 0)
})

test('dia aberto mostra na_obra_agora; dia fechado mostra estimadas e na_obra_agora null', () => {
  const passagens = [pass('a', 'entrada', '7:00'), pass('b', 'entrada', '7:00'), pass('b', 'saida', '9:00')]
  const fechado = rodar({ passagens })
  assert.equal(fechado.fechado, true)
  assert.equal(fechado.cartoes[0].na_obra_agora, null)
  assert.equal(fechado.cartoes[0].estimadas, 1)

  const aberto = montarPainel({ dia: HOJE, hoje: HOJE, ultimaColeta: iso('9:30', HOJE), catracas: [catraca('d1', 'Obra A')], pessoas: [],
    passagens: passagens.map((x) => ({ ...x, ocorrida_em: x.ocorrida_em.replace('2026-12-01', '2026-12-02') })) })
  assert.equal(aberto.fechado, false)
  assert.equal(aberto.cartoes[0].na_obra_agora, 1)
  assert.equal(aberto.cartoes[0].estimadas, 0)
})

test('empreiteiras soma minutos por obra e marca estimada', () => {
  const r = rodar({
    passagens: [pass('a', 'entrada', '7:00'), pass('a', 'saida', '9:00'), pass('b', 'entrada', '13:00')],
    pessoas: [pessoa('a', 'E'), pessoa('b', 'E')],
  })
  assert.deepEqual(r.empreiteiras, [{ device_id: 'd1', obra: 'Obra A', empreiteira: 'E', pessoas: 2, minutos: 240, estimada: true }])
})

test('cartões ordenados por obra e catracas com obra', () => {
  const r = rodar({ catracas: [catraca('d2', 'Qoya'), catraca('d1', 'Alberi')] })
  assert.deepEqual(r.cartoes.map((c) => c.obra), ['Alberi', 'Qoya'])
  assert.deepEqual(r.catracas.map((c) => c.obra).sort(), ['Alberi', 'Qoya'])
})

test('pessoas ordenadas por obra e nome', () => {
  const r = rodar({
    catracas: [catraca('d1', 'B'), catraca('d2', 'A')],
    passagens: [
      pass('z', 'entrada', '7:00', { nome: 'Zeca' }), pass('m', 'entrada', '7:00', { nome: 'Ana' }),
      pass('k', 'entrada', '7:00', { device_id: 'd2', nome: 'Caio' }),
    ],
  })
  assert.deepEqual(r.pessoas.map((x) => `${x.obra}/${x.nome}`), ['A/Caio', 'B/Ana', 'B/Zeca'])
})

import { lerInversoes, aplicarInversao } from './catraca-painel.js'

test('lerInversoes aceita patrimônio com ou sem data de fim', () => {
  const m = lerInversoes(' 000322 , 000294:2026-12-15 ,, ')
  assert.deepEqual([...m], [['000322', null], ['000294', '2026-12-15']])
  assert.equal(lerInversoes('').size, 0)
  assert.equal(lerInversoes(undefined).size, 0)
})

test('lerInversoes rejeita data inválida', () => {
  assert.throws(() => lerInversoes('000322:15/12/2026'), /CATRACA_SENTIDO_INVERTIDO/)
})

test('aplicarInversao troca entrada e saída só nas catracas listadas e antes da data de fim', () => {
  const passagens = [
    { device_id: 'q', sentido: 'entrada', ocorrida_em: '2026-12-01T10:00:00Z' },
    { device_id: 'q', sentido: 'saida', ocorrida_em: '2026-12-01T20:00:00Z' },
    { device_id: 'q', sentido: 'bloqueio', ocorrida_em: '2026-12-01T20:00:00Z' },
    { device_id: 'q', sentido: 'entrada', ocorrida_em: '2026-12-15T10:00:00Z' },
    { device_id: 'p', sentido: 'entrada', ocorrida_em: '2026-12-01T10:00:00Z' },
  ]
  const r = aplicarInversao(passagens, new Map([['q', '000322'], ['p', '000295']]), new Map([['000322', '2026-12-15']]))
  assert.deepEqual(r.map((x) => x.sentido), ['saida', 'entrada', 'bloqueio', 'entrada', 'entrada'])
  assert.equal(passagens[0].sentido, 'entrada')
})

test('aplicarInversao sem data de fim inverte sempre', () => {
  const r = aplicarInversao([{ device_id: 'q', sentido: 'saida', ocorrida_em: '2030-01-01T10:00:00Z' }], new Map([['q', '000322']]), new Map([['000322', null]]))
  assert.equal(r[0].sentido, 'entrada')
})

test('montarPainel aplica a inversão da catraca antes de calcular as horas', () => {
  const r = rodar({
    catracas: [catraca('d1', 'Qoya', { patrimonio: '000322' })],
    passagens: [pass('a', 'saida', '7:00'), pass('a', 'entrada', '17:00')],
    inversoes: new Map([['000322', null]]),
  })
  assert.equal(r.pessoas[0].minutos, 540)
  assert.equal(r.cartoes[0].colaboradores, 1)
})

test('média ignora quem só tem trecho aberto de 0 min', () => {
  const HOJE_DIA = HOJE
  const iso2 = (hhmm) => iso(hhmm, HOJE_DIA)
  const r = montarPainel({ dia: HOJE_DIA, hoje: HOJE_DIA, ultimaColeta: null, catracas: [catraca('d1', 'Obra A')], pessoas: [],
    passagens: [
      { id: 'x1', device_id: 'd1', person_id: 'a', pessoa_nome: 'A', pessoa_tipo: 'EMPLOYEE', sentido: 'entrada', ocorrida_em: iso2('7:00') },
      { id: 'x2', device_id: 'd1', person_id: 'a', pessoa_nome: 'A', pessoa_tipo: 'EMPLOYEE', sentido: 'saida', ocorrida_em: iso2('9:00') },
      { id: 'x3', device_id: 'd1', person_id: 'b', pessoa_nome: 'B', pessoa_tipo: 'EMPLOYEE', sentido: 'entrada', ocorrida_em: iso2('8:00') },
    ] })
  assert.equal(r.cartoes[0].media_minutos, 120)
  assert.equal(r.cartoes[0].colaboradores, 2)
})

test('colaborador sem person_id não vira pessoa nem conta como entrada', () => {
  const r = rodar({ passagens: [pass(null, 'entrada', '7:00'), pass(null, 'entrada', '8:00'), pass('a', 'entrada', '7:00'), pass('a', 'saida', '9:00')] })
  assert.equal(r.cartoes[0].colaboradores, 1)
  assert.deepEqual(r.pessoas.map((x) => x.person_id), ['a'])
})

test('pessoas ganham equipe pelo histórico da própria catraca; tabelas por equipe e por empreiteira × função', () => {
  const r = rodar({
    passagens: [pass('a', 'entrada', '7:00'), pass('a', 'saida', '11:00'), pass('z', 'entrada', '8:00'), pass('z', 'saida', '10:00')],
    pessoas: [pessoa('a', 'Emp X')],
    listaEquipes: [{ id: 7, device_id: 'd1', nome: 'Alvenaria', servico_nome: 'Alvenaria' }],
    historico: [
      { device_id: 'd1', person_id: 'a', desde: '2026-11-25', equipe_id: 7 },
      { device_id: 'd2', person_id: 'z', desde: '2026-11-25', equipe_id: 7 },
    ],
  })
  const porPessoa = Object.fromEntries(r.pessoas.map((p) => [p.person_id, p]))
  assert.equal(porPessoa.a.equipe, 'Alvenaria')
  assert.equal(porPessoa.a.equipe_id, 7)
  assert.equal(porPessoa.a.servico, 'Alvenaria')
  assert.equal(porPessoa.z.equipe, 'Sem equipe')
  assert.equal(porPessoa.z.equipe_id, null)
  assert.equal(porPessoa.z.empreiteira, 'Sem cadastro no GD4')
  assert.deepEqual(r.equipes.map((e) => [e.equipe, e.pessoas, e.minutos]), [['Alvenaria', 1, 240], ['Sem equipe', 1, 120]])
  assert.deepEqual(r.empreiteira_funcao.map((e) => [e.empreiteira, e.funcao, e.pessoas]), [['Emp X', 'Pedreiro', 1], ['Sem cadastro no GD4', 'Sem função', 1]])
  assert.deepEqual(r.empreiteira_servico.map((e) => [e.empreiteira, e.servico, e.pessoas]), [['Emp X', 'Alvenaria', 1], ['Sem cadastro no GD4', 'Sem serviço', 1]])
})
