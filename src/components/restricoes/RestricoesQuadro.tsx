import { distribuirQuadroRestricoes } from '../../lib/restricoes'
import type { RestrictionCard } from '../../lib/restricoes'
import './RestricoesQuadro.css'

const date = (value: string | null) => (value ? value.split('-').reverse().join('/') : 'Sem prazo')
type OpenCard = (card: RestrictionCard, trigger: HTMLButtonElement) => void

function Postit({ card, onOpen }: { card: RestrictionCard; onOpen?: OpenCard }) {
  const etapas = card.checklist.filter((i) => i.atrasado)
  const etapaPrazo = card.checklist
    .filter((i) => !i.concluido && i.prazo === card.prazoControle)
    .map((i) => i.descricao)
    .join(' / ')
  const content = (
    <>
      <span className="rp-postit-id">
        {card.projeto} · #{card.codigo}
      </span>
      <strong className="rp-postit-title">{card.titulo}</strong>
      <span className="rp-postit-deadline">Prazo: {date(card.prazoControle)}</span>
      {card.prazo !== card.prazoControle && <span>Card: {date(card.prazo)}</span>}
      <span className="rp-postit-owner">{card.responsaveis.join(', ') || 'Sem responsável'}</span>
      {(card.servico || card.pavimento) && (
        <span>{[card.servico, card.pavimento].filter(Boolean).join(' · ')}</span>
      )}
      {etapaPrazo && !etapas.length && <span>Etapa do prazo: {etapaPrazo}</span>}
      {card.prazoCardAtrasado && <span className="rp-postit-late">Prazo do card vencido</span>}
      {etapas.length > 0 && (
        <span className="rp-postit-stages">
          <b>Etapas vencidas</b>
          {etapas.map((item) => (
            <span key={item.id}>
              {item.descricao} · {date(item.prazo)}
            </span>
          ))}
        </span>
      )}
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
  incluirVencidas: boolean
  onOpen: OpenCard
}

export function RestricoesQuadro({
  cards,
  referencia,
  projeto,
  filtros,
  incluirVencidas,
  onOpen,
}: Props) {
  const quadro = distribuirQuadroRestricoes(cards, referencia)
  const weeklyCount = quadro.semanas.reduce((n, s) => n + s.cards.length, 0)
  const rows = Math.max(1, ...quadro.semanas.map((s) => s.cards.length))
  const lateRows = Math.ceil(quadro.vencidas.length / 3)
  return (
    <div className="rp-board-shell">
      <header className="rp-board-heading">
        <div>
          <h4>Restrições · próximas seis semanas</h4>
          <p>{projeto}</p>
        </div>
        <div>
          <strong>
            {date(quadro.semanas[0].inicio)} a {date(quadro.semanas[5].fim)}
          </strong>
          <span>
            {weeklyCount} cards nas semanas · referência {date(referencia)}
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
          aria-label="Quadro de restrições nas seis semanas"
        >
          <thead>
            <tr>
              {quadro.semanas.map((semana, i) => (
                <th key={semana.id} scope="col" className={`rp-week-color-${i + 1}`}>
                  <strong>{semana.label}</strong>
                  <span>
                    {date(semana.inicio)} a {date(semana.fim)}
                  </span>
                  <small>{semana.cards.length} card(s)</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              <tr key={row}>
                {quadro.semanas.map((semana, i) => (
                  <td key={semana.id} className={`rp-week-color-${i + 1}`}>
                    {semana.cards[row] ? (
                      <Postit card={semana.cards[row]} onOpen={onOpen} />
                    ) : row === 0 ? (
                      <p className="rp-board-empty">Sem restrições nesta semana</p>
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
        {!incluirVencidas &&
          ` ${quadro.vencidas.length} vencida(s) não incluída(s) nesta impressão.`}
      </p>
      {incluirVencidas && quadro.vencidas.length > 0 && (
        <section className="rp-board-overdue" aria-label="Restrições vencidas">
          <table className="rp-board-table rp-overdue-board-table">
            <thead>
              <tr>
                <th colSpan={3}>
                  <strong>Prazo vencido · {quadro.vencidas.length} cards</strong>
                  <span>
                    {projeto} · antes de {date(referencia)}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: lateRows }, (_, row) => (
                <tr key={row}>
                  {[0, 1, 2].map((col) => (
                    <td key={col}>
                      {quadro.vencidas[row * 3 + col] && (
                        <Postit card={quadro.vencidas[row * 3 + col]} onOpen={onOpen} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
