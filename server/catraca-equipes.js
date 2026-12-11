// Regras puras das equipes das catracas: equipe da pessoa num dia, data da atribuição, chave do link do mestre,
// pendências e agrupamentos de horas. Datas são texto AAAA-MM-DD (dia de Brasília) e comparam como string.
import { createHmac, timingSafeEqual } from 'node:crypto'

export const SEM_EQUIPE = 'Sem equipe'
const SEM_FUNCAO = 'Sem função'
const SEM_SERVICO = 'Sem serviço'
const comparar = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR')

export function equipeNoDia(historico, personId, dia) {
  let melhor = null
  for (const l of historico) {
    if (l.person_id !== personId || l.desde > dia) continue
    if (!melhor || l.desde > melhor.desde) melhor = l
  }
  return melhor?.equipe_id ?? null
}

export function mapaEquipesNoDia(historico, dia) {
  const melhor = new Map()
  for (const l of historico) {
    if (l.desde > dia) continue
    const atual = melhor.get(l.person_id)
    if (!atual || l.desde > atual.desde) melhor.set(l.person_id, l)
  }
  const mapa = new Map()
  for (const [pessoa, l] of melhor) if (l.equipe_id != null) mapa.set(pessoa, l.equipe_id)
  return mapa
}

// Primeira atribuição vale desde o primeiro dia na catraca (as horas antigas vão para a equipe); depois, do dia olhado.
export function desdeDaAtribuicao({ historicoDaPessoa, primeiroDia, dia }) {
  return historicoDaPessoa.length ? dia : primeiroDia
}

export function chaveMestre(segredo, deviceId, versao) {
  return createHmac('sha256', segredo).update(`${deviceId}:${versao}`).digest('base64url').slice(0, 32)
}

export function conferirChave(segredo, deviceId, versao, chave) {
  const esperada = Buffer.from(chaveMestre(segredo, deviceId, versao))
  const recebida = Buffer.from(String(chave ?? ''))
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada)
}

export function contarPendencias(presencas, historico) {
  const porDia = new Map()
  const vistas = new Set()
  for (const { dia, person_id: pessoa } of presencas) {
    const k = `${dia}\u0000${pessoa}`
    if (vistas.has(k)) continue
    vistas.add(k)
    if (equipeNoDia(historico, pessoa, dia) == null) porDia.set(dia, (porDia.get(dia) ?? 0) + 1)
  }
  return [...porDia].sort(([a], [b]) => (a < b ? -1 : 1)).map(([dia, n]) => ({ dia, sem_equipe: n }))
}

function agrupar(pessoas, chaveDe, linhaBase) {
  const grupos = new Map()
  for (const p of pessoas) {
    const k = `${p.device_id}\u0000${chaveDe(p)}`
    const g = grupos.get(k) ?? { device_id: p.device_id, obra: p.obra, ...linhaBase(p), pessoas: 0, minutos: 0, estimada: false }
    g.pessoas++
    g.minutos += p.minutos
    g.estimada ||= Boolean(p.estimada)
    grupos.set(k, g)
  }
  return [...grupos.values()]
}

export function agruparPorEmpreiteiraFuncao(pessoas) {
  return agrupar(pessoas, (p) => `${p.empreiteira}\u0000${p.funcao ?? SEM_FUNCAO}`,
    (p) => ({ empreiteira: p.empreiteira, funcao: p.funcao ?? SEM_FUNCAO }))
    .sort((a, b) => comparar(a.obra, b.obra) || comparar(a.empreiteira, b.empreiteira) || b.minutos - a.minutos)
}

// Serviço que o mestre marcou: o da Prevision, o nome do grupo fora da EAP ou "Sem serviço" (não classificado).
const servicoDaPessoa = (p) => (p.equipe_id == null ? SEM_SERVICO : p.servico ?? p.equipe)

export function agruparPorEmpreiteiraServico(pessoas) {
  return agrupar(pessoas, (p) => `${p.empreiteira}\u0000${servicoDaPessoa(p)}`,
    (p) => ({ empreiteira: p.empreiteira, servico: servicoDaPessoa(p) }))
    .sort((a, b) => comparar(a.obra, b.obra) || comparar(a.empreiteira, b.empreiteira)
      || (a.servico === SEM_SERVICO) - (b.servico === SEM_SERVICO) || b.minutos - a.minutos)
}

export function agruparPorEquipe(pessoas) {
  return agrupar(pessoas, (p) => p.equipe_id ?? '',
    (p) => ({ equipe_id: p.equipe_id ?? null, equipe: p.equipe ?? SEM_EQUIPE, servico: p.servico ?? null }))
    .sort((a, b) => comparar(a.obra, b.obra) || (a.equipe_id == null) - (b.equipe_id == null) || b.minutos - a.minutos)
}
