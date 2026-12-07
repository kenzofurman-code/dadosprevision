// Tela do mestre: acesso por link fixo por obra (/mestre/<device_id>/<chave>), onde a chave é um HMAC do
// EQUIPES_SEGREDO com a versão do link. O link só lê e escreve as equipes daquela obra.
import { diaBrasilia } from './catraca-janela.js'
import { validarDiaPainel } from './catraca-painel-db.js'
import { chaveMestre, conferirChave, mapaEquipesNoDia } from './catraca-equipes.js'

// Para logs: o caminho do mestre leva a chave, que é credencial e não pode ir para o log.
export const caminhoParaLog = (caminho) => String(caminho).replace(/^(\/api\/mestre\/[^/]+\/)[^/]+/, '$1…')

const erro = (status, msg) => Object.assign(new Error(msg), { status })

export function criarMestre({ segredo, repo, carregarDia, agora = () => new Date() }) {
  const ativo = () => {
    if (!segredo) throw erro(503, 'Equipes desativadas: defina EQUIPES_SEGREDO.')
  }
  const caminho = (config) => `/mestre/${config.device_id}/${chaveMestre(segredo, config.device_id, config.link_versao)}`

  async function validar(deviceId, chave) {
    ativo()
    const config = await repo.obraConfig(String(deviceId ?? ''))
    if (!config || !conferirChave(segredo, config.device_id, config.link_versao, chave)) throw erro(404, 'Link inválido.')
    return config
  }

  function diaValido(valor) {
    const hoje = diaBrasilia(agora())
    const dia = validarDiaPainel(valor, agora())
    if (dia > hoje) throw erro(400, 'Dia no futuro.')
    return { dia, hoje }
  }

  return {
    validar,

    async dia(deviceId, chave, valorDia) {
      const config = await validar(deviceId, chave)
      const { dia, hoje } = diaValido(valorDia)
      const [painel, pendencias, equipes, historico, servicos] = await Promise.all([
        carregarDia(dia),
        repo.pendencias(config.device_id, hoje),
        repo.listarEquipes(config.device_id),
        repo.historico(config.device_id),
        repo.servicosDoProjeto(config.projeto_id),
      ])
      const contagem = new Map()
      for (const equipeId of mapaEquipesNoDia(historico, dia).values()) contagem.set(Number(equipeId), (contagem.get(Number(equipeId)) ?? 0) + 1)
      return {
        obra: { device_id: config.device_id, nome: config.obra_nome },
        dia,
        hoje,
        fechado: painel.fechado,
        pendencias,
        pessoas: painel.pessoas
          .filter((p) => p.device_id === config.device_id)
          .map(({ person_id, nome, empreiteira, funcao, minutos, estimada, em_andamento, equipe_id }) =>
            ({ person_id, nome, empreiteira, funcao, minutos, estimada, em_andamento, equipe_id })),
        equipes: equipes.map((e) => ({
          id: e.id, nome: e.nome, servico_id: e.servico_id, servico_nome: e.servico_nome, membros: contagem.get(Number(e.id)) ?? 0,
        })),
        servicos,
      }
    },

    async criarEquipe(deviceId, chave, corpo = {}) {
      const config = await validar(deviceId, chave)
      return { equipe: await repo.criarEquipe(config.device_id, { nome: corpo.nome, servicoId: corpo.servico_id || null }) }
    },

    async atribuir(deviceId, chave, corpo = {}) {
      const config = await validar(deviceId, chave)
      const { dia } = diaValido(corpo.dia)
      // Destino por serviço (macroetapa): a "equipe" do serviço nesta obra é criada na primeira vez e reaproveitada.
      const equipeId = corpo.servico_id
        ? (await repo.equipeDoServico(config.device_id, String(corpo.servico_id))).id
        : corpo.equipe_id == null ? null : Number(corpo.equipe_id)
      return repo.atribuir({
        deviceId: config.device_id,
        personId: String(corpo.person_id ?? ''),
        equipeId,
        dia,
        por: 'mestre',
      })
    },

    async arquivar(deviceId, chave, equipeId) {
      const config = await validar(deviceId, chave)
      await repo.arquivarEquipe(config.device_id, equipeId)
      return {}
    },

    async linkDaObra(deviceId) {
      if (!segredo) return { caminho: null }
      const config = await repo.obraConfig(String(deviceId ?? ''))
      if (!config) throw erro(404, 'Obra não encontrada.')
      return { caminho: caminho(config) }
    },

    async novoLink(deviceId) {
      ativo()
      const config = await repo.obraConfig(String(deviceId ?? ''))
      if (!config) throw erro(404, 'Obra não encontrada.')
      const versao = await repo.novaVersaoLink(config.device_id)
      return { caminho: caminho({ ...config, link_versao: versao }) }
    },
  }
}
