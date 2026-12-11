export type TabelaCatraca = 'pessoas' | 'empreiteiras' | 'empreiteira_funcao' | 'empreiteira_servico' | 'equipes' | 'passagens' | 'catracas'

export interface CartaoObra {
  device_id: string
  obra: string | null
  patrimonio: string | null
  online: boolean | null
  ultimo_contato_em: string | null
  colaboradores: number
  na_obra_agora: number | null
  estimadas: number
  minutos_total: number
  media_minutos: number | null
  top_empreiteiras: { empreiteira: string; pessoas: number; minutos: number }[]
  visitantes: number
  usuarios: number
}

export interface ResumoCatraca {
  dia: string
  fechado: boolean
  ultimaCarga: { id: number; iniciada_em: string; finalizada_em: string | null; status: string; passagens_novas: number } | null
  cartoes: CartaoObra[]
}

export interface PaginaCatraca {
  records: Record<string, unknown>[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

async function obter<T>(url: string): Promise<T> {
  const res = await fetch(url)
  const corpo = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(corpo.error || `Erro ${res.status}`)
  return corpo as T
}

export const catracaApi = {
  resumo: (dia: string) =>
    obter<{ resumo: ResumoCatraca }>(`/api/catraca/resumo?dia=${encodeURIComponent(dia)}`).then((r) => r.resumo),
  dados: (tabela: TabelaCatraca, p: { dia: string; obra: string; page: number; limit: number; search: string }) => {
    const q = new URLSearchParams({ table: tabela, dia: p.dia, page: String(p.page), limit: String(p.limit) })
    if (p.obra) q.set('obra', p.obra)
    if (p.search) q.set('search', p.search)
    return obter<PaginaCatraca>(`/api/catraca/data?${q}`)
  },
}

export interface ConfigObra {
  projeto_id: string | null
  projetos: { id: string; nome: string }[]
  link: string | null
}

async function enviar<T>(url: string, corpo: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Erro ${res.status}`)
  return json as T
}

export const obraApi = {
  config: (obra: string) => obter<ConfigObra>(`/api/catraca/obra-config?obra=${encodeURIComponent(obra)}`),
  ligarProjeto: (obra: string, projetoId: string | null) => enviar<object>('/api/catraca/obra-config', { obra, projeto_id: projetoId }),
  novoLink: (obra: string) => enviar<{ link: string }>('/api/catraca/obra-config/novo-link', { obra }),
}
