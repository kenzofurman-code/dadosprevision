import type { MegaColumnDef } from '../mega/mega-columns'
import type { TabelaCatraca } from './catraca-api'

type Extra = Partial<Omit<MegaColumnDef, 'id' | 'label' | 'type'>>
const col = (id: string, label: string, type: MegaColumnDef['type'], extra: Extra = {}): MegaColumnDef =>
  ({ id, label, type, category: 'outros', defaultVisible: true, ...extra })

// Colunas com tipo 'number' e id 'minutos' são mostradas como horas (9h00) pela tela.
export const COLUNAS_CATRACA: Record<TabelaCatraca, MegaColumnDef[]> = {
  pessoas: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('nome', 'Nome', 'text', { category: 'identificacao' }),
    col('empreiteira', 'Empreiteira', 'text', { category: 'identificacao' }),
    col('funcao', 'Função', 'text'),
    col('equipe', 'Equipe', 'text'),
    col('primeira_entrada', 'Primeira entrada', 'date', { category: 'datas' }),
    col('ultima_saida', 'Última saída', 'date', { category: 'datas' }),
    col('pares', 'Pares', 'number', { align: 'right' }),
    col('minutos', 'Horas úteis', 'number', { align: 'right', category: 'valores' }),
    col('person_id', 'ID na catraca', 'code', { defaultVisible: false }),
  ],
  empreiteiras: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('empreiteira', 'Empreiteira', 'text', { category: 'identificacao' }),
    col('pessoas', 'Pessoas', 'number', { align: 'right' }),
    col('minutos', 'Horas úteis', 'number', { align: 'right', category: 'valores' }),
  ],
  empreiteira_funcao: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('empreiteira', 'Empreiteira', 'text', { category: 'identificacao' }),
    col('funcao', 'Função', 'text', { category: 'identificacao' }),
    col('pessoas', 'Pessoas', 'number', { align: 'right' }),
    col('minutos', 'Horas úteis', 'number', { align: 'right', category: 'valores' }),
  ],
  empreiteira_servico: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('empreiteira', 'Empreiteira', 'text', { category: 'identificacao' }),
    col('servico', 'Serviço', 'text', { category: 'identificacao' }),
    col('pessoas', 'Pessoas', 'number', { align: 'right' }),
    col('minutos', 'Horas úteis', 'number', { align: 'right', category: 'valores' }),
  ],
  equipes: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('equipe', 'Equipe', 'text', { category: 'identificacao' }),
    col('servico', 'Serviço', 'text'),
    col('pessoas', 'Pessoas', 'number', { align: 'right' }),
    col('minutos', 'Horas úteis', 'number', { align: 'right', category: 'valores' }),
  ],
  passagens: [
    col('ocorrida_em', 'Horário', 'date', { category: 'datas' }),
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('pessoa_nome', 'Nome', 'text', { category: 'identificacao' }),
    col('pessoa_tipo', 'Tipo', 'badge', { category: 'status' }),
    col('sentido', 'Sentido', 'badge', { category: 'status' }),
    col('evento', 'Evento', 'code', { defaultVisible: false }),
  ],
  catracas: [
    col('obra', 'Obra', 'text', { category: 'identificacao' }),
    col('patrimonio', 'Patrimônio', 'code', { category: 'identificacao' }),
    col('online', 'Online', 'badge', { category: 'status' }),
    col('ultimo_contato_em', 'Último contato', 'date', { category: 'datas' }),
    col('disponibilidade_pct', 'Disponibilidade (%)', 'number', { align: 'right' }),
    col('device_id', 'ID da catraca', 'code', { defaultVisible: false }),
  ],
}
