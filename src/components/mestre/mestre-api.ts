export interface PessoaMestre {
  person_id: string
  nome: string | null
  empreiteira: string
  funcao: string | null
  minutos: number
  estimada: boolean
  em_andamento: boolean
  equipe_id: number | null
}

export interface EquipeMestre {
  id: number
  nome: string
  servico_id: string | null
  servico_nome: string | null
  membros: number
}

export interface DiaMestre {
  obra: { device_id: string; nome: string | null }
  dia: string
  hoje: string
  fechado: boolean
  pendencias: { dia: string; sem_equipe: number }[]
  pessoas: PessoaMestre[]
  equipes: EquipeMestre[]
  servicos: { id: string; nome: string }[]
}

export class ErroMestre extends Error {
  status: number
  constructor(status: number, mensagem: string) {
    super(mensagem)
    this.status = status
  }
}

async function chamar<T>(url: string, corpo?: unknown): Promise<T> {
  const res = await fetch(url, corpo === undefined ? undefined : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ErroMestre(res.status, json.error || `Erro ${res.status}`)
  return json as T
}

export function mestreApi(deviceId: string, chave: string) {
  const base = `/api/mestre/${encodeURIComponent(deviceId)}/${encodeURIComponent(chave)}`
  return {
    dia: (dia: string) => chamar<DiaMestre>(`${base}/dia?dia=${encodeURIComponent(dia)}`),
    criarEquipe: (nome: string, servicoId: string | null) =>
      chamar<{ equipe: EquipeMestre }>(`${base}/equipes`, { nome, servico_id: servicoId }),
    atribuir: (personId: string, equipeId: number | null, dia: string) =>
      chamar<{ desde: string | null }>(`${base}/atribuir`, { person_id: personId, equipe_id: equipeId, dia }),
    arquivar: (equipeId: number) => chamar<object>(`${base}/equipes/${equipeId}/arquivar`, {}),
  }
}
