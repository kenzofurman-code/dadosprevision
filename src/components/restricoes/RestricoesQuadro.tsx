import { distribuirQuadroRestricoes, resumirPostitRestricao } from '../../lib/restricoes'
import type { RestrictionCard } from '../../lib/restricoes'
import './RestricoesQuadro.css'

const date = (value: string | null) => (value ? value.split('-').reverse().join('/') : 'Sem prazo')
type OpenCard = (card: RestrictionCard, trigger: HTMLButtonElement) => void

function Postit({ card, onOpen }: { card: RestrictionCard; onOpen?: OpenCard }) {
  const resumo = resumirPostitRestricao(card)
  const content = (
    <>
      <span className="rp-postit-id">{resumo.obra}</span>
      <strong className="rp-postit-title">{resumo.atividade}</strong>
      <span className="rp-postit-deadline">Prazo da tarefa: {date(resumo.prazo)}</span>
      <span className="rp-postit-owner">{resumo.responsavel}</span>
      <span className="rp-postit-stage">Etapa do prazo: {resumo.etapa}</span>
    </>
  )
  return onOpen ? (
    <button
      type="button"
      className="rp-postit"
      data-card-id={card.id}
      onClick={(e) => onOpen(card, e.currentTarget)}
      aria-label={`Abrir restrição ${card.codigo}: ${card.titulo}`}
    >
      {content}
    </button>
  ) : (
    <article className="rp-postit" data-card-id={card.id}>
      {content}
    </article>
  )
}

interface Props {
  cards: RestrictionCard[]
  referencia: string
  projeto: string
  filtros: string
  onOpen: OpenCard
}

export function RestricoesQuadro({ cards, referencia, projeto, filtros, onOpen }: Props) {
  const quadro = distribuirQuadroRestricoes(cards, referencia)
  const weeklyCount = quadro.semanas.reduce((n, s) => n + s.cards.length, 0)
  const colunas = [
    {
      id: 'vencidas',
      label: 'Atrasadas',
      inicio: null,
      fim: null,
      cards: quadro.vencidas,
      cor: 'rp-week-color-overdue',
    },
    ...quadro.semanas.map((s, i) => ({ ...s, cor: `rp-week-color-${i + 1}` })),
  ]
  const rows = Math.max(1, ...colunas.map((s) => s.cards.length))
  return (
    <div className="rp-board-shell">
      <header className="rp-board-heading">
        <div>
          <h4>Restrições · atrasadas e próximas seis semanas</h4>
          <p>{projeto}</p>
        </div>
        <div>
          <strong>
            {date(quadro.semanas[0].inicio)} a {date(quadro.semanas[5].fim)}
          </strong>
          <span>
            {quadro.vencidas.length} atrasadas · {weeklyCount} cards nas semanas · referência{' '}
            {date(referencia)}
          </span>
        </div>
      </header>
      <p className="rp-board-context">
        {filtros || 'Todas as etapas e responsáveis'} · Cada card aparece uma única vez, pelo prazo
        pendente mais antigo.
      </p>
      <div className="rp-board-scroll">
        <table
          className="rp-board-table rp-week-board-table"
          aria-label="Quadro de restrições atrasadas e nas seis semanas"
        >
          <thead>
            <tr>
              {colunas.map((semana) => (
                <th key={semana.id} scope="col" className={semana.cor}>
                  <strong>{semana.label}</strong>
                  <span>
                    {semana.id === 'vencidas'
                      ? `Antes de ${date(referencia)}`
                      : `${date(semana.inicio)} a ${date(semana.fim)}`}
                  </span>
                  <small>{semana.cards.length} card(s)</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              <tr key={row}>
                {colunas.map((semana) => (
                  <td key={semana.id} className={semana.cor}>
                    {semana.cards[row] ? (
                      <Postit card={semana.cards[row]} onOpen={onOpen} />
                    ) : row === 0 ? (
                      <p className="rp-board-empty">
                        {semana.id === 'vencidas'
                          ? 'Sem restrições atrasadas'
                          : 'Sem restrições nesta semana'}
                      </p>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rp-board-outside">
        Fora das seis semanas: <strong>{quadro.apos6.length} após o horizonte</strong> ·{' '}
        <strong>{quadro.semData.length} sem prazo</strong>. Consulte esses cards nos indicadores do
        painel.
      </p>
    </div>
  )
}
