import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { EstadoFlag, EtapaCalendario, Fase, Flag, LinhaMacro, Macro } from './contratacoes-api'

const mesLongo = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' })
const mesCurto = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 })
const hojeBrasil = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' })
const estados: Record<EstadoFlag, string> = {
  FEITO: 'Fase feita', ATRASADO: 'Atrasado', ATENCAO: 'Vence em breve', NO_PRAZO: 'No prazo', SEM_DATA: 'Sem data',
}

function Valores({ comprometido, projetado }: { comprometido: number; projetado: number | null }) {
  return (
    <div className="cm-cal-valores">
      <span><strong>{moeda.format(comprometido)}</strong> de {projetado === null ? '—' : moeda.format(projetado)}</span>
      {projetado !== null && projetado > 0 && <small>{percentual.format(comprometido / projetado)}</small>}
    </div>
  )
}

function Etapa({ etapa }: { etapa: EtapaCalendario }) {
  return (
    <li className="cm-cal-etapa">
      <small>{etapa.codigo}</small>
      {etapa.nome && <strong>{etapa.nome}</strong>}
      <Valores comprometido={etapa.comprometido} projetado={etapa.projetado} />
      {etapa.tarefas.length > 0 && <details open={etapa.tarefas.length <= 2}>
        <summary>{etapa.tarefas.length === 1 ? '1 tarefa do cronograma' : `${etapa.tarefas.length} tarefas do cronograma`}</summary>
        <ul>{etapa.tarefas.map((t) => <li key={t.id}>{t.nome}{t.pavimento ? ` · ${t.pavimento}` : ''}</li>)}</ul>
      </details>}
    </li>
  )
}

function Vencimento({ grupo, prazo, temProjecao }: {
  grupo: LinhaMacro; prazo: Flag & { limite: string }; temProjecao: boolean
}) {
  const etapas = grupo.etapas_detalhe ?? []
  const [primeira, ...demais] = etapas
  const detalhe = [grupo.insumos, grupo.pacote_servicos].filter((s) => s && s !== grupo.item)
  return (
    <li className="cm-cal-vencimento">
      <div className="cm-cal-prazo">
        <time dateTime={prazo.limite}>{prazo.limite.slice(8, 10)}/{prazo.limite.slice(5, 7)}</time>
        <span className={`cm-sinal cm-${prazo.estado}`}>{estados[prazo.estado]}</span>
      </div>
      <h5>{grupo.item}</h5>
      <p className="cm-cal-tipo">{grupo.tipo === 'MATERIAL' ? 'Material' : 'Mão de obra'}</p>
      {detalhe.length > 0 && <p className="cm-cal-detalhe">{[...new Set(detalhe)].join(' · ')}</p>}
      <Valores comprometido={grupo.comprometido} projetado={temProjecao ? grupo.projetado : null} />
      {primeira && <ul className="cm-cal-etapas" aria-label="Etapas do orçamento"><Etapa etapa={primeira} /></ul>}
      {demais.length > 0 && <details className="cm-cal-demais">
        <summary>{demais.length === 1 ? 'Mais 1 etapa do orçamento' : `Mais ${demais.length} etapas do orçamento`}</summary>
        <ul className="cm-cal-etapas">{demais.map((etapa) => <Etapa key={etapa.codigo} etapa={etapa} />)}</ul>
      </details>}
    </li>
  )
}

export function ContratacoesCalendario({ macro, fase }: { macro: Macro; fase: Fase }) {
  const hoje = macro.hoje ?? hojeBrasil.format(new Date())
  const [anoAtual, mesAtual] = hoje.split('-').map(Number)
  const [ano, setAno] = useState(anoAtual)
  const [mes, setMes] = useState(mesAtual - 1)
  const [tipo, setTipo] = useState('todos')
  const anos = new Set([anoAtual, ano])
  for (const grupo of macro.grupos) for (const prazo of grupo.flags) {
    if (prazo.limite) anos.add(Number(prazo.limite.slice(0, 4)))
  }
  const meses = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(ano, mes + i, 1)))
  const grupos = macro.grupos.filter((g) => tipo === 'todos' || g.tipo === tipo)
  const vencimentos = grupos.flatMap((grupo) => {
    const prazo = grupo.flags.find((f) => f.fase === fase)
    return prazo?.limite ? [{ grupo, prazo: { ...prazo, limite: prazo.limite } }] : []
  }).sort((a, b) => a.prazo.limite.localeCompare(b.prazo.limite) || a.grupo.item.localeCompare(b.grupo.item, 'pt-BR'))
  const inicio = meses[0], fim = meses[5]
  const periodo = `${mesLongo.format(inicio)} ${inicio.getUTCFullYear()} a ${mesLongo.format(fim)} ${fim.getUTCFullYear()}`

  return (
    <section className="cm-calendario" aria-label="Calendário de contratações">
      <div className="cm-cal-cabecalho">
        <h4 aria-live="polite">{periodo}</h4>
        <div className="cm-cal-filtros">
          <label>Ano de início <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
            {[...anos].sort((a, b) => a - b).map((a) => <option key={a}>{a}</option>)}
          </select></label>
          <label>Tipo <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="todos">Material e mão de obra</option><option value="MATERIAL">Material</option><option value="MAO_DE_OBRA">Mão de obra</option>
          </select></label>
        </div>
      </div>
      <div className="cm-cal-navegacao">
        <button className="cm-btn" type="button" aria-label="Mês anterior" disabled={mes === 0} onClick={() => setMes(mes - 1)}><ChevronLeft size={17} /></button>
        <div>
          <input type="range" min="0" max="11" step="1" value={mes} aria-label="Mês inicial" aria-valuetext={periodo} onChange={(e) => setMes(Number(e.target.value))} />
          <div className="cm-cal-marcas" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={i === mes ? 'cm-cal-mes-ativo' : undefined}>{mesCurto.format(new Date(Date.UTC(ano, i, 1))).replace('.', '')}</span>
          ))}</div>
        </div>
        <button className="cm-btn" type="button" aria-label="Próximo mês" disabled={mes === 11} onClick={() => setMes(mes + 1)}><ChevronRight size={17} /></button>
      </div>
      <p className="cm-cal-legenda">Valores em reais · comprometido de projetado
        {grupos.length > vencimentos.length && <span>{grupos.length - vencimentos.length} grupo(s) sem prazo calculado</span>}
      </p>
      <div className="cm-cal-meses">
        {meses.map((data) => {
          const chave = data.toISOString().slice(0, 7)
          const doMes = vencimentos.filter(({ prazo }) => prazo.limite.startsWith(chave))
          return (
            <section className="cm-cal-mes" key={chave} aria-label={`${mesLongo.format(data)} ${data.getUTCFullYear()}`}>
              <div className="cm-cal-mes-topo">
                <h4>{mesLongo.format(data)} <span>{data.getUTCFullYear()}</span></h4>
                <span>{doMes.length} {doMes.length === 1 ? 'prazo' : 'prazos'}</span>
              </div>
              {doMes.length ? <ul className="cm-cal-lista">{doMes.map(({ grupo, prazo }) => (
                <Vencimento key={grupo.id} grupo={grupo} prazo={prazo} temProjecao={!!macro.importacao} />
              ))}</ul> : <p className="cm-cal-vazio">Sem prazos neste mês.</p>}
            </section>
          )
        })}
      </div>
    </section>
  )
}
