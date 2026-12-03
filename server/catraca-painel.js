// Agregação pura do painel "Dados catracas": cartões por obra, pessoas do dia e empreiteiras.
// Só colaboradores (EMPLOYEE) entram nas horas e contagens; usuários e visitantes contam à parte (decisão do usuário).
import { calcularJornadas, diaFechado } from './catraca-horas.js'

export const SEM_CADASTRO = 'Sem cadastro no GD4'
const chave = (device, pessoa) => `${device}\u0000${pessoa}`
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR')

function distintosComEntrada(passagens, tipo) {
  const porCatraca = new Map()
  for (const p of passagens) {
    if (p.pessoa_tipo !== tipo || p.sentido !== 'entrada') continue
    if (!porCatraca.has(p.device_id)) porCatraca.set(p.device_id, new Set())
    porCatraca.get(p.device_id).add(p.person_id)
  }
  return (device) => porCatraca.get(device)?.size ?? 0
}

export function montarPainel({ dia, hoje, ultimaColeta, catracas, passagens, pessoas }) {
  const fechado = diaFechado(dia, { hoje, ultimaColeta })
  const obraDe = new Map(catracas.map((c) => [c.device_id, c.obra_nome]))
  const cadastro = new Map(pessoas.map((p) => [chave(p.device_id, p.person_id), p]))
  const nomeNaPassagem = new Map()
  for (const p of passagens) if (p.pessoa_nome && !nomeNaPassagem.has(chave(p.device_id, p.person_id))) nomeNaPassagem.set(chave(p.device_id, p.person_id), p.pessoa_nome)

  const colaboradores = passagens.filter((p) => p.pessoa_tipo === 'EMPLOYEE')
  const linhasPessoas = calcularJornadas(colaboradores, { dia, fechado, ultimaColeta }).map((j) => {
    const cad = cadastro.get(chave(j.device_id, j.person_id))
    return {
      device_id: j.device_id,
      obra: obraDe.get(j.device_id) ?? null,
      person_id: j.person_id,
      nome: nomeNaPassagem.get(chave(j.device_id, j.person_id)) ?? cad?.nome ?? null,
      empreiteira: cad?.empreiteira || SEM_CADASTRO,
      funcao: cad?.funcao ?? null,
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
    catracas: catracas.map((c) => ({ ...c, obra: c.obra_nome })),
  }
}
