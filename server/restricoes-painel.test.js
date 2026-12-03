import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dataRestricao,
  prepararRestricoes,
  carregarRestricoes,
  semanasRestricoes,
  distribuirQuadroRestricoes,
  resumirPostitRestricao,
} from '../src/lib/restricoes.ts'

const row = (values = {}) => ({
  projeto_id: 'p1',
  projeto_nome: 'Qoya',
  id_prevision: '1',
  titulo: 'Liberar projeto',
  vencimento_em: '2026-11-04',
  ...values,
})

test('seis semanas usam intervalos exclusivos de sete dias, com vencidas e fora do horizonte separados', () => {
  const dates = [
    '2026-10-04',
    '2026-10-06',
    '2026-10-28',
    '2026-10-29',
    '2026-11-04',
    '2026-11-05',
    '2026-11-12',
    '2026-11-13',
    null,
    '2026-02-30',
  ]
  const cards = prepararRestricoes(
    dates.map((date, i) => row({ id_prevision: String(i), vencimento_em: date })),
    '2026-11-05',
  )
  const expected = [
    'vencidas',
    'vencidas',
    'vencidas',
    'vencidas',
    'vencidas',
    'semana1',
    'semana2',
    'semana2',
    'semData',
    'semData',
  ]
  for (let i = 0; i < dates.length; i++)
    assert.equal(cards.find((c) => c.codigo === String(i)).faixa, expected[i])
  assert.equal(cards.find((c) => c.codigo === '4').dias, -1)
  assert.equal(dataRestricao('2024-02-29T00:00:00Z'), '2024-02-29')
  assert.equal(dataRestricao('2026-02-30'), null)
  assert.throws(() => prepararRestricoes([], '2026-02-30'))
})

test('conclusão por data ou fase done prevalece sobre vencimento antigo e checklist pendente', () => {
  for (const completion of [{ concluido_em: '2026-11-01' }, { etapa_fase: 'done' }]) {
    const [card] = prepararRestricoes(
      [row({ ...completion, checklist_itens: [{ status: false, vencimento_em: '2026-10-01' }] })],
      '2026-11-05',
    )
    assert.equal(card.concluida, true)
    assert.equal(card.checklistAtrasados, 0)
  }
})

test('um card por projeto/id, sem multiplicar pelo checklist, com responsáveis e pendências próprias', () => {
  const source = row({
    usuarios: [{ nome: 'Ana' }],
    checklist_itens: JSON.stringify([
      {
        id_prevision: '1',
        descricao: 'Aprovar',
        status: false,
        vencimento_em: '2026-11-01',
        responsavel_nome: 'Bruno',
      },
      { id_prevision: '2', status: true, vencimento_em: '2026-10-01' },
      { id_prevision: '3', status: false, vencimento_em: '2026-11-05' },
    ]),
  })
  const cards = prepararRestricoes([source, source, row({ projeto_id: 'p2' })], '2026-11-05')
  assert.equal(cards.length, 2)
  assert.notEqual(cards[0].id, cards[1].id)
  assert.equal(cards[0].checklist.length, 3)
  assert.equal(cards[0].checklistAtrasados, 1)
  assert.deepEqual(cards[0].responsaveis, ['Ana'])
  assert.equal(cards[0].checklist[0].responsavel, 'Bruno')
})

test('card sem data preserva o prazo original e usa o checklist pendente para o alerta', () => {
  const [card] = prepararRestricoes(
    [
      row({
        vencimento_em: null,
        atraso_dias: 99,
        checklist_itens: [{ status: false, vencimento_em: '2026-11-01' }],
      }),
    ],
    '2026-11-05',
  )
  assert.equal(card.prazo, null)
  assert.equal(card.prazoControle, '2026-11-01')
  assert.equal(card.dias, -4)
  assert.equal(card.faixa, 'vencidas')
  assert.equal(card.checklistAtrasados, 1)
})

test('várias etapas vencidas geram um único card atrasado mesmo com prazo da mãe no futuro', () => {
  const cards = prepararRestricoes(
    [
      row({
        vencimento_em: '2026-11-24',
        checklist_itens: [
          { id_prevision: '1', descricao: 'Cotação', status: false, vencimento_em: '2026-10-02' },
          {
            id_prevision: '2',
            descricao: 'Negociação',
            status: false,
            vencimento_em: '2026-11-10',
          },
          {
            id_prevision: '3',
            descricao: 'Emissão OC',
            status: false,
            vencimento_em: '2026-11-16',
          },
        ],
      }),
    ],
    '2026-11-19',
  )
  assert.equal(cards.length, 1)
  assert.equal(cards.filter((c) => !c.concluida && c.dias !== null && c.dias < 0).length, 1)
  assert.equal(cards[0].checklistAtrasados, 3)
  assert.equal(cards[0].prazo, '2026-11-24')
  assert.equal(cards[0].prazoControle, '2026-10-02')
  assert.equal(cards[0].prazoCardAtrasado, false)
  assert.equal(cards[0].dias, -48)
  assert.equal(cards[0].faixa, 'vencidas')
  assert.deepEqual(
    cards[0].checklist.map((i) => i.dias),
    [-48, -9, -3],
  )
})

test('mãe e checklist atrasados contam uma vez; itens concluídos não definem a faixa', () => {
  const [card] = prepararRestricoes(
    [
      row({
        vencimento_em: '2026-11-10',
        checklist_itens: [
          { id_prevision: '1', status: true, vencimento_em: '2026-01-01' },
          { id_prevision: '2', status: false, vencimento_em: '2026-11-16' },
        ],
      }),
    ],
    '2026-11-19',
  )
  assert.equal(card.prazoCardAtrasado, true)
  assert.equal(card.checklistAtrasados, 1)
  assert.equal(card.prazoControle, '2026-11-10')
  assert.equal(card.dias, -9)
  assert.equal(card.faixa, 'vencidas')
})

test('checklist pendente antecipa o próximo alerta; sem nenhum prazo permanece sem data', () => {
  const [card] = prepararRestricoes(
    [
      row({
        vencimento_em: '2026-12-10',
        checklist_itens: [
          { status: false, vencimento_em: '2026-11-22' },
          { status: true, vencimento_em: '2026-11-01' },
        ],
      }),
    ],
    '2026-11-19',
  )
  assert.equal(card.prazoControle, '2026-11-22')
  assert.equal(card.faixa, 'semana1')
  const [undated] = prepararRestricoes(
    [row({ vencimento_em: null, checklist_itens: [{ status: false, vencimento_em: null }] })],
    '2026-11-19',
  )
  assert.equal(undated.prazoControle, null)
  assert.equal(undated.faixa, 'semData')
})

test('limites das seis semanas e virada do ano não repetem nem omitem datas', () => {
  const ref = '2026-12-02'
  const weeks = semanasRestricoes(ref)
  assert.equal(weeks.length, 6)
  assert.equal(weeks[0].inicio, '2026-12-02')
  assert.equal(weeks[0].fim, '2026-12-08')
  assert.equal(weeks[5].inicio, '2027-01-06')
  assert.equal(weeks[5].fim, '2027-01-12')
  const offsets = [-1, 0, 6, 7, 13, 14, 20, 21, 27, 28, 34, 35, 41, 42]
  const dates = offsets.map((n) =>
    new Date(Date.parse(ref + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10),
  )
  const cards = prepararRestricoes(
    dates.map((d, i) => row({ id_prevision: String(i), vencimento_em: d })),
    ref,
  )
  const expected = [
    'vencidas',
    'semana1',
    'semana1',
    'semana2',
    'semana2',
    'semana3',
    'semana3',
    'semana4',
    'semana4',
    'semana5',
    'semana5',
    'semana6',
    'semana6',
    'apos6',
  ]
  offsets.forEach((_, i) =>
    assert.equal(cards.find((c) => c.codigo === String(i)).faixa, expected[i]),
  )
  assert.equal(semanasRestricoes('2024-02-27')[0].fim, '2024-03-04')
})

test('quadro distribui cada card uma vez, preservando vencidas, semanas, fora do horizonte e sem prazo', () => {
  const cards = prepararRestricoes(
    [
      row({
        id_prevision: '1',
        vencimento_em: '2026-12-01',
        checklist_itens: [
          { status: false, vencimento_em: '2026-11-01' },
          { status: false, vencimento_em: '2026-11-02' },
        ],
      }),
      row({ id_prevision: '2', vencimento_em: '2026-12-02' }),
      row({ id_prevision: '3', vencimento_em: '2027-01-12' }),
      row({ id_prevision: '4', vencimento_em: '2027-01-13' }),
      row({ id_prevision: '5', vencimento_em: null }),
      row({ id_prevision: '6', concluido_em: '2026-12-01' }),
    ],
    '2026-12-02',
  )
  const q = distribuirQuadroRestricoes([...cards, cards[0]], '2026-12-02')
  const all = [...q.vencidas, ...q.semanas.flatMap((s) => s.cards), ...q.apos6, ...q.semData]
  assert.equal(all.length, 5)
  assert.equal(new Set(all.map((c) => c.id)).size, 5)
  assert.equal(q.vencidas.length, 1)
  assert.equal(q.semanas[0].cards.length, 1)
  assert.equal(q.semanas[5].cards.length, 1)
  assert.equal(q.apos6.length, 1)
  assert.equal(q.semData.length, 1)
})

test('post-it contém só os cinco campos e usa prazo, etapa e responsável da tarefa pendente', () => {
  const [card] = prepararRestricoes(
    [
      row({
        vencimento_em: '2026-12-20',
        usuarios: [{ nome: 'Responsável do card' }],
        etapa_nome: 'A fazer',
        servico_nome: 'Pacote do cronograma',
        pavimento_nome: 'Torre A',
        checklist_itens: [
          {
            descricao: 'Tarefa concluída',
            status: true,
            vencimento_em: '2026-01-01',
            responsavel_nome: 'Outro',
          },
          {
            descricao: 'Cotação',
            status: false,
            vencimento_em: '2026-11-20',
            responsavel_nome: 'Responsável da cotação',
          },
          {
            descricao: 'Emissão',
            status: false,
            vencimento_em: '2026-12-10',
            responsavel_nome: 'Responsável da emissão',
          },
        ],
      }),
    ],
    '2026-12-02',
  )
  assert.deepEqual(resumirPostitRestricao(card), {
    obra: 'Qoya',
    atividade: 'Liberar projeto',
    prazo: '2026-11-20',
    responsavel: 'Responsável da cotação',
    etapa: 'Cotação',
  })
})

test('post-it sem checklist usa o prazo e responsável disponíveis sem adicionar campos', () => {
  const [card] = prepararRestricoes(
    [row({ etapa_nome: 'Negociação', usuarios: [{ nome: 'Ana' }] })],
    '2026-12-02',
  )
  assert.deepEqual(resumirPostitRestricao(card), {
    obra: 'Qoya',
    atividade: 'Liberar projeto',
    prazo: '2026-11-04',
    responsavel: 'Ana',
    etapa: 'Negociação',
  })
})

test('tarefas com o mesmo prazo compartilham um único post-it e seus responsáveis', () => {
  const [card] = prepararRestricoes(
    [
      row({
        vencimento_em: '2026-12-20',
        checklist_itens: [
          {
            descricao: 'Projeto',
            status: false,
            vencimento_em: '2026-12-03',
            responsavel_nome: 'Ana',
          },
          {
            descricao: 'Cotação',
            status: false,
            vencimento_em: '2026-12-03',
            responsavel_nome: 'Bruno',
          },
        ],
      }),
    ],
    '2026-12-02',
  )
  const resumo = resumirPostitRestricao(card)
  assert.equal(resumo.etapa, 'Projeto / Cotação')
  assert.equal(resumo.responsavel, 'Ana, Bruno')
  assert.equal(Object.keys(resumo).length, 5)
})

test('consulta todas as páginas; falha não publica contagem parcial', async (t) => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(String(url))
    return {
      ok: true,
      json: async () => ({
        records: [row({ id_prevision: String(requests.length) })],
        hasMore: requests.length === 1,
      }),
    }
  })
  assert.equal((await carregarRestricoes(new AbortController().signal)).length, 2)
  assert.match(requests[1], /page=1/)
  globalThis.fetch.mock.mockImplementation(async () => ({
    ok: true,
    json: async () => ({ records: [], hasMore: true }),
  }))
  await assert.rejects(carregarRestricoes(new AbortController().signal), /incompletos/)
  globalThis.fetch.mock.mockImplementation(async () => ({ ok: false }))
  await assert.rejects(carregarRestricoes(new AbortController().signal), /consultar/)
})
