// Agregação pura do painel "Dados catracas": cartões por obra, pessoas do dia e empreiteiras.
// Só colaboradores (EMPLOYEE) entram nas horas e contagens; usuários e visitantes contam à parte (decisão do usuário).
import { calcularJornadas, diaFechado } from './catraca-horas.js'
import { SEM_EQUIPE, agruparPorEmpreiteiraFuncao, agruparPorEmpreiteiraServico, agruparPorEquipe, mapaEquipesNoDia } from './catraca-equipes.js'

export const SEM_CADASTRO = 'Sem cadastro no GD4'

// Catracas instaladas com o sentido trocado (ex.: Qoya, observado em 2026-12-02). Configuração CATRACA_SENTIDO_INVERTIDO:
// "PATRIMONIO" inverte sempre; "PATRIMONIO:AAAA-MM-DD" inverte só antes desse dia (data em que foi corrigida na obra).
// A correção é feita na leitura: o banco guarda o que a catraca mandou.
export function lerInversoes(texto) {
  const regras = new Map()
  for (const item of String(texto ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [patrimonio, ate = null] = item.split(':').map((s) => s.trim())
    if (ate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(ate)) throw new Error(`CATRACA_SENTIDO_INVERTIDO: data inválida em "${item}" (use PATRIMONIO:AAAA-MM-DD).`)
    regras.set(patrimonio, ate)
  }
  return regras
}

const TROCA = { entrada: 'saida', saida: 'entrada' }

export function aplicarInversao(passagens, patrimonioPorDevice, inversoes) {
  if (!inversoes.size) return passagens
  return passagens.map((p) => {
    const patrimonio = patrimonioPorDevice.get(p.device_id)
    if (!inversoes.has(patrimonio) || !TROCA[p.sentido]) return p
    const ate = inversoes.get(patrimonio)
    if (ate && Date.parse(p.ocorrida_em instanceof Date ? p.ocorrida_em.toISOString() : p.ocorrida_em) >= Date.parse(`${ate}T03:00:00Z`)) return p
    return { ...p, sentido: TROCA[p.sentido] }
  })
}
const chave = (device, pessoa) => `${device}\u0000${pessoa}`
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR')

function distintosComEntrada(passagens, tipo) {
  const porCatraca = new Map()
  for (const p of passagens) {
    if (p.pessoa_tipo !== tipo || p.sentido !== 'entrada' || p.person_id == null) continue
    if (!porCatraca.has(p.device_id)) porCatraca.set(p.device_id, new Set())
    porCatraca.get(p.device_id).add(p.person_id)
  }
  return (device) => porCatraca.get(device)?.size ?? 0
}

export function montarPainel({ dia, hoje, ultimaColeta, catracas, passagens: brutas, pessoas, inversoes = new Map(), listaEquipes = [], historico = [] }) {
  const fechado = diaFechado(dia, { hoje, ultimaColeta })
  const passagens = aplicarInversao(brutas, new Map(catracas.map((c) => [c.device_id, c.patrimonio])), inversoes)
  const obraDe = new Map(catracas.map((c) => [c.device_id, c.obra_nome]))
  const cadastro = new Map(pessoas.map((p) => [chave(p.device_id, p.person_id), p]))
  const nomeNaPassagem = new Map()
  for (const p of passagens) if (p.pessoa_nome && !nomeNaPassagem.has(chave(p.device_id, p.person_id))) nomeNaPassagem.set(chave(p.device_id, p.person_id), p.pessoa_nome)

  const equipePorId = new Map(listaEquipes.map((e) => [Number(e.id), e]))
  // Pessoa é (device_id, person_id): o histórico de outra catraca não classifica.
  const equipesPorCatraca = new Map()
  const equipeDaPessoa = (device, pessoa) => {
    if (!equipesPorCatraca.has(device)) equipesPorCatraca.set(device, mapaEquipesNoDia(historico.filter((l) => l.device_id === device), dia))
    return equipePorId.get(Number(equipesPorCatraca.get(device).get(pessoa))) ?? null
  }

  const colaboradores = passagens.filter((p) => p.pessoa_tipo === 'EMPLOYEE')
  const linhasPessoas = calcularJornadas(colaboradores, { dia, fechado, ultimaColeta }).map((j) => {
    const cad = cadastro.get(chave(j.device_id, j.person_id))
    const equipe = equipeDaPessoa(j.device_id, j.person_id)
    return {
      device_id: j.device_id,
      obra: obraDe.get(j.device_id) ?? null,
      person_id: j.person_id,
      nome: nomeNaPassagem.get(chave(j.device_id, j.person_id)) ?? cad?.nome ?? null,
      empreiteira: cad?.empreiteira || SEM_CADASTRO,
      funcao: cad?.funcao ?? null,
      equipe_id: equipe ? Number(equipe.id) : null,
      equipe: equipe?.nome ?? SEM_EQUIPE,
      servico: equipe?.servico_nome ?? null,
      primeira_entrada: j.primeira_entrada,
      ultima_saida: j.ultima_saida,
      pares: j.pares,
      minutos: j.minutos,
      estimada: j.estimada,
      incompleta: j.incompleta,
      em_andamento: j.em_andamento,
    }
  }).sort((a, b) => comparar(a.obra, b.obra) || comparar(a.nome, b.nome))

  const porEmpreiteira = new Map()
  for (const l of linhasPessoas) {
    const k = chave(l.device_id, l.empreiteira)
    const e = porEmpreiteira.get(k) ?? { device_id: l.device_id, obra: l.obra, empreiteira: l.empreiteira, pessoas: 0, minutos: 0, estimada: false }
    e.pessoas++
    e.minutos += l.minutos
    e.estimada ||= l.estimada
    porEmpreiteira.set(k, e)
  }
  const empreiteiras = [...porEmpreiteira.values()].sort((a, b) => comparar(a.obra, b.obra) || b.minutos - a.minutos)

  const nColaboradores = distintosComEntrada(passagens, 'EMPLOYEE')
  const nVisitantes = distintosComEntrada(passagens, 'VISITOR')
  const nUsuarios = distintosComEntrada(passagens, 'USER')

  const cartoes = catracas.map((c) => {
    const daObra = linhasPessoas.filter((l) => l.device_id === c.device_id)
    const comPar = daObra.filter((l) => l.pares > 0)
    const minutos = daObra.reduce((s, l) => s + l.minutos, 0)
    return {
      device_id: c.device_id,
      obra: c.obra_nome,
      patrimonio: c.patrimonio,
      online: c.online ?? null,
      ultimo_contato_em: c.ultimo_contato_em ?? null,
      colaboradores: nColaboradores(c.device_id),
      na_obra_agora: fechado ? null : daObra.filter((l) => l.em_andamento).length,
      estimadas: daObra.filter((l) => l.estimada).length,
      minutos_total: minutos,
      media_minutos: comPar.length ? Math.round(minutos / comPar.length) : null,
      top_empreiteiras: empreiteiras
        .filter((e) => e.device_id === c.device_id)
        .sort((a, b) => b.pessoas - a.pessoas || b.minutos - a.minutos)
        .slice(0, 3)
        .map(({ empreiteira, pessoas: n, minutos: m }) => ({ empreiteira, pessoas: n, minutos: m })),
      visitantes: nVisitantes(c.device_id),
      usuarios: nUsuarios(c.device_id),
    }
  }).sort((a, b) => comparar(a.obra, b.obra))

  return {
    fechado,
    cartoes,
    pessoas: linhasPessoas,
    empreiteiras,
    empreiteira_funcao: agruparPorEmpreiteiraFuncao(linhasPessoas),
    empreiteira_servico: agruparPorEmpreiteiraServico(linhasPessoas),
    equipes: agruparPorEquipe(linhasPessoas),
    catracas: catracas.map((c) => ({ ...c, obra: c.obra_nome })),
  }
}
