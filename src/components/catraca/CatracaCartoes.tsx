import { AlertTriangle } from 'lucide-react'
import type { CartaoObra } from './catraca-api'
import { fmtDataHoraBrasilia, fmtHoras } from './horas-formato'
import { fmtInteiro } from '../diario/formatos'

interface Props {
  cartoes: CartaoObra[]
  fechado: boolean
  selecionada: string
  onSelecionar: (deviceId: string) => void
}

function Selo({ online }: { online: boolean | null }) {
  if (online === null) return <span className="mega-badge neutral">sem dado do dia</span>
  return online ? <span className="mega-badge success">online</span> : <span className="mega-badge danger">offline</span>
}

export function CatracaCartoes({ cartoes, fechado, selecionada, onSelecionar }: Props) {
  return (
    <div className="cat-cartoes">
      {cartoes.map((c) => (
        <button
          key={c.device_id}
          type="button"
          className={`cat-cartao ${selecionada === c.device_id ? 'selecionado' : ''}`}
          onClick={() => onSelecionar(selecionada === c.device_id ? '' : c.device_id)}
          title={selecionada === c.device_id ? 'Mostrar todas as obras' : 'Filtrar as tabelas por esta obra'}
        >
          <div className="cat-cartao-topo">
            <strong>{c.obra ?? c.patrimonio ?? c.device_id}</strong>
            <Selo online={c.online} />
          </div>
          {c.online === false && c.ultimo_contato_em && (
            <div className="cat-cartao-linha cat-alerta">sem contato desde {fmtDataHoraBrasilia(c.ultimo_contato_em)}</div>
          )}
          <div className="cat-cartao-numero">{fmtInteiro(c.colaboradores)}<span> colaboradores entraram</span></div>
          {!fechado && c.na_obra_agora !== null && (
            <div className="cat-cartao-linha">na obra agora: <strong>{fmtInteiro(c.na_obra_agora)}</strong></div>
          )}
          {fechado && c.estimadas > 0 && (
            <div className="cat-cartao-linha cat-alerta">
              <AlertTriangle size={13} /> {fmtInteiro(c.estimadas)} com saída estimada (15:00)
            </div>
          )}
          <div className="cat-cartao-linha">
            {fmtHoras(c.minutos_total)} úteis · média {fmtHoras(c.media_minutos)}
          </div>
          {c.top_empreiteiras.length > 0 && (
            <ul className="cat-cartao-empreiteiras">
              {c.top_empreiteiras.map((e) => (
                <li key={e.empreiteira}>
                  <span>{e.empreiteira}</span>
                  <span>{fmtInteiro(e.pessoas)} · {fmtHoras(e.minutos)}</span>
                </li>
              ))}
            </ul>
          )}
          {(c.visitantes > 0 || c.usuarios > 0) && (
            <div className="cat-cartao-linha cat-discreto">
              +{fmtInteiro(c.visitantes)} visitantes · {fmtInteiro(c.usuarios)} usuários
            </div>
          )}
        </button>
      ))}
    </div>
  )
}
