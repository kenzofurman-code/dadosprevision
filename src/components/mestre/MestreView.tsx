import { useCallback, useEffect, useMemo, useState } from 'react'
import { fmtHoras } from '../catraca/horas-formato'
import { ErroMestre, mestreApi } from './mestre-api'
import type { DiaMestre, Destino, PessoaMestre } from './mestre-api'
import './Mestre.css'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
const rotuloDia = (dia: string) => `${SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${ddmm(dia)}`
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

// Um destino da tela: um serviço (macroetapa) do projeto ou uma equipe livre, fora da EAP.
interface Grupo {
  chave: string
  nome: string
  destino: Destino
  membros: number
  emExecucao: boolean
  equipeLivreId: number | null
}

type Folha = { tipo: 'mover' } | { tipo: 'outro' }

function Pessoa({ p, marcada, onToque }: { p: PessoaMestre; marcada: boolean; onToque: () => void }) {
  return (
    <button type="button" className={`mst-pessoa ${marcada ? 'marcada' : ''}`} aria-pressed={marcada} onClick={onToque}>
      <span className="mst-marca" aria-hidden>{marcada ? '✓' : ''}</span>
      <span className="mst-pessoa-nome">{p.nome ?? 'Sem nome'}</span>
      <span className="mst-pessoa-info">{p.funcao ?? 'Sem função'} · {p.empreiteira}</span>
      <span className="mst-pessoa-horas">{fmtHoras(p.minutos)}{p.estimada ? ' ⚠' : ''}{p.em_andamento ? ' · na obra' : ''}</span>
    </button>
  )
}

export function MestreView({ deviceId, chave }: { deviceId: string; chave: string }) {
  const api = useMemo(() => mestreApi(deviceId, chave), [deviceId, chave])
  // Vazio = o servidor decide o dia de hoje (o relógio do celular pode estar adiantado ou em outro fuso).
  const [dia, setDia] = useState('')
  const [dados, setDados] = useState<DiaMestre | null>(null)
  const [erro, setErro] = useState<ErroMestre | Error | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  const [verTodos, setVerTodos] = useState(false)
  const [folha, setFolha] = useState<Folha | null>(null)
  const [nomeOutro, setNomeOutro] = useState('')

  const carregar = useCallback(async (d: string) => {
    try {
      const r = await api.dia(d)
      setDados(r)
      setErro(null)
    } catch (e) {
      setErro(e as Error)
    }
  }, [api])

  useEffect(() => { carregar(dia) }, [dia, carregar])
  // Trocar de dia desmarca: as pessoas presentes mudam.
  useEffect(() => { setMarcadas(new Set()) }, [dia])

  if (erro instanceof ErroMestre && erro.status === 404) return <div className="mst mst-cheio">Link inválido ou trocado. Peça o link novo.</div>
  if (erro instanceof ErroMestre && erro.status === 503) return <div className="mst mst-cheio">Tela do mestre desativada.</div>
  if (erro && !dados) return <div className="mst mst-cheio">Não foi possível abrir: {erro.message}</div>
  if (!dados) return <div className="mst mst-cheio">Carregando…</div>

  const diaAtual = dados.dia
  const equipes = new Map(dados.equipes.map((e) => [e.id, e]))
  const servicosDoProjeto = new Set(dados.servicos.map((s) => s.id))

  // Em que grupo a pessoa está neste dia: serviço, equipe livre, equipe arquivada ou sem serviço.
  const grupoDaPessoa = (p: PessoaMestre) => {
    if (p.equipe_id == null) return 'sem'
    const e = equipes.get(p.equipe_id)
    if (!e) return 'arquivada'
    return e.servico_id && servicosDoProjeto.has(e.servico_id) ? `s:${e.servico_id}` : `e:${e.id}`
  }
  const porGrupo = new Map<string, PessoaMestre[]>()
  for (const p of dados.pessoas) {
    const g = grupoDaPessoa(p)
    porGrupo.set(g, [...(porGrupo.get(g) ?? []), p])
  }
  const presentes = (chaveGrupo: string) => porGrupo.get(chaveGrupo) ?? []

  const grupos: Grupo[] = [
    ...dados.servicos.map((s) => ({
      chave: `s:${s.id}`,
      nome: s.nome,
      destino: { servicoId: s.id },
      membros: dados.equipes.filter((e) => e.servico_id === s.id).reduce((t, e) => t + e.membros, 0),
      emExecucao: Boolean(s.data_inicio || s.data_fim) && (s.data_inicio ?? '') <= diaAtual && diaAtual <= (s.data_fim ?? '9999-12-31'),
      equipeLivreId: null,
    })),
    ...dados.equipes.filter((e) => !(e.servico_id && servicosDoProjeto.has(e.servico_id))).map((e) => ({
      chave: `e:${e.id}`,
      nome: e.nome,
      destino: { equipeId: e.id },
      membros: e.membros,
      emExecucao: true,
      equipeLivreId: e.id,
    })),
  ]
  const servicos = grupos.filter((g) => !g.equipeLivreId)
  const livres = grupos.filter((g) => g.equipeLivreId)
  const noTopo = servicos.filter((g) => g.emExecucao || presentes(g.chave).length > 0)
  // Sem datas na EAP (ou nada em execução no dia), mostra todos os serviços de uma vez.
  const mostrarTodos = verTodos || noTopo.length === 0
  const resto = servicos.filter((g) => !noTopo.includes(g))
  const visiveis = mostrarTodos ? [...noTopo, ...resto] : noTopo

  const semServico = presentes('sem')
  const emArquivada = presentes('arquivada')
  const pessoasMarcadas = dados.pessoas.filter((p) => marcadas.has(p.person_id))
  const algumaComServico = pessoasMarcadas.some((p) => p.equipe_id != null)

  const marcar = (id: string) => setMarcadas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const abrir = (k: string) => setAbertos((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  async function agir(fn: () => Promise<unknown>) {
    setOcupado(true)
    setAviso(null)
    try {
      await fn()
      setFolha(null)
    } catch (e) {
      setAviso((e as Error).message)
    } finally {
      await carregar(diaAtual)
      setOcupado(false)
    }
  }

  // Move as marcadas (as que já estão no destino ficam como estão) e desmarca quem foi movido.
  function mover(destino: Destino, chaveDestino: string) {
    const movidas = pessoasMarcadas.filter((p) => grupoDaPessoa(p) !== chaveDestino)
    return agir(async () => {
      for (const p of movidas) {
        await api.atribuir(p.person_id, destino, diaAtual)
        setMarcadas((s) => { const n = new Set(s); n.delete(p.person_id); return n })
      }
      setMarcadas(new Set())
    })
  }

  function criarOutro() {
    const nome = nomeOutro.trim()
    if (!nome) { setAviso('Informe o nome.'); return }
    return agir(async () => {
      const { equipe } = await api.criarEquipe(nome, null)
      setNomeOutro('')
      for (const p of pessoasMarcadas) await api.atribuir(p.person_id, { equipeId: equipe.id }, diaAtual)
      setMarcadas(new Set())
    })
  }

  const listaPessoas = (lista: PessoaMestre[]) =>
    lista.map((p) => <Pessoa key={p.person_id} p={p} marcada={marcadas.has(p.person_id)} onToque={() => marcar(p.person_id)} />)

  function cartao(g: Grupo) {
    const hoje = presentes(g.chave)
    const aberto = abertos.has(g.chave)
    return (
      <section key={g.chave} className="mst-bloco mst-grupo">
        <div className="mst-grupo-cab">
          <button type="button" className={`mst-grupo-nome ${marcadas.size ? 'destino' : ''}`} disabled={ocupado}
            onClick={() => (marcadas.size ? mover(g.destino, g.chave) : abrir(g.chave))}>
            <span>{g.nome}</span>
            <span className="mst-contagem">
              {marcadas.size ? `colocar ${marcadas.size} aqui` : `${hoje.length} hoje${g.membros > hoje.length ? ` · ${g.membros} no serviço` : ''}`}
            </span>
          </button>
          <button type="button" className="mst-abrir" aria-label={aberto ? `Fechar ${g.nome}` : `Ver quem está em ${g.nome}`} onClick={() => abrir(g.chave)}>
            {aberto ? '▴' : '▾'}
          </button>
        </div>
        {aberto && (
          <>
            {hoje.length === 0 && <p className="mst-vazio">Ninguém deste serviço passou na catraca neste dia.</p>}
            {listaPessoas(hoje)}
            {g.equipeLivreId && (
              <button type="button" className="mst-link" disabled={ocupado}
                onClick={() => { if (confirm(`Arquivar "${g.nome}"? Some da lista; o histórico fica.`)) agir(() => api.arquivar(g.equipeLivreId!)) }}>
                Arquivar
              </button>
            )}
          </>
        )}
      </section>
    )
  }

  return (
    <div className="mst">
      <header className="mst-topo">
        <div className="mst-obra">{dados.obra.nome ?? dados.obra.device_id}</div>
        <div className="mst-nav">
          <button type="button" aria-label="Dia anterior" onClick={() => setDia(somarDias(diaAtual, -1))}>‹</button>
          <span className="mst-dia">{rotuloDia(dados.dia)}</span>
          <button type="button" aria-label="Próximo dia" disabled={diaAtual >= dados.hoje} onClick={() => setDia(somarDias(diaAtual, 1))}>›</button>
          <button type="button" className="mst-hoje" disabled={diaAtual === dados.hoje} onClick={() => setDia(dados.hoje)}>hoje</button>
        </div>
      </header>

      {dados.pendencias.length > 0 && (
        <div className="mst-pendencias">
          ⚠ {dados.pendencias.length} {dados.pendencias.length === 1 ? 'dia' : 'dias'} com gente sem serviço:
          <div className="mst-pend-lista">
            {dados.pendencias.map((p) => (
              <button key={p.dia} type="button" className={p.dia === diaAtual ? 'ativo' : ''} onClick={() => setDia(p.dia)}>{ddmm(p.dia)} ({p.sem_equipe})</button>
            ))}
          </div>
        </div>
      )}

      {aviso && <div className="mst-aviso">{aviso}</div>}

      <div className="mst-colunas">
        <div className="mst-coluna">
          <section className="mst-bloco mst-sem">
            <h2>Sem serviço ({semServico.length})</h2>
            {semServico.length === 0
              ? <p className="mst-vazio">Ninguém sem serviço neste dia.</p>
              : <p className="mst-dica">Toque nas pessoas e depois no serviço.</p>}
            {listaPessoas(semServico)}
          </section>
          {emArquivada.length > 0 && (
            <section className="mst-bloco">
              <h2>Em grupo arquivado ({emArquivada.length})</h2>
              {listaPessoas(emArquivada)}
            </section>
          )}
        </div>

        <div className="mst-coluna">
          <h2 className="mst-titulo-col">{mostrarTodos ? 'Serviços' : 'Em execução'}</h2>
          {dados.servicos.length === 0 && (
            <p className="mst-aviso">Esta obra não está ligada a um projeto da Prevision. Peça para ligar no painel e os serviços aparecem aqui.</p>
          )}
          {visiveis.map(cartao)}
          {!mostrarTodos && resto.length > 0 && (
            <button type="button" className="mst-mais" onClick={() => setVerTodos(true)}>Ver todos os serviços ({resto.length})</button>
          )}
          {livres.length > 0 && <h2 className="mst-titulo-col">Fora da EAP</h2>}
          {livres.map(cartao)}
          <button type="button" className="mst-mais" onClick={() => setFolha({ tipo: 'outro' })}>+ Outro (fora da EAP)</button>
        </div>
      </div>

      {marcadas.size > 0 && (
        <div className="mst-barra">
          <span>{marcadas.size} {marcadas.size === 1 ? 'marcada' : 'marcadas'}</span>
          <button type="button" className="mst-primario" disabled={ocupado} onClick={() => setFolha({ tipo: 'mover' })}>Mover para…</button>
          <button type="button" className="mst-limpar" disabled={ocupado} onClick={() => setMarcadas(new Set())}>Limpar</button>
        </div>
      )}

      {folha && (
        <div className="mst-fundo" onClick={() => !ocupado && setFolha(null)}>
          <div className="mst-folha" onClick={(ev) => ev.stopPropagation()}>
            {folha.tipo === 'mover' && (
              <>
                <h3>Mover {marcadas.size} para</h3>
                <p className="mst-folha-info">{pessoasMarcadas.map((p) => p.nome ?? 'Sem nome').join(', ')}</p>
                {[...noTopo, ...resto, ...livres].map((g) => (
                  <button key={g.chave} type="button" className="mst-opcao" disabled={ocupado} onClick={() => mover(g.destino, g.chave)}>
                    {g.nome}{g.emExecucao && !g.equipeLivreId ? ' · em execução' : ''}
                  </button>
                ))}
                {algumaComServico && (
                  <button type="button" className="mst-opcao mst-tirar" disabled={ocupado} onClick={() => mover(null, 'sem')}>Tirar do serviço</button>
                )}
                <button type="button" className="mst-opcao mst-opcao-nova" onClick={() => setFolha({ tipo: 'outro' })}>+ Outro (fora da EAP)…</button>
              </>
            )}
            {folha.tipo === 'outro' && (
              <>
                <h3>Outro (fora da EAP)</h3>
                <p className="mst-folha-info">Para quem não entra num serviço da Prevision: apoio, limpeza, administração.</p>
                <label>Nome<input value={nomeOutro} onChange={(ev) => setNomeOutro(ev.target.value)} placeholder="Ex.: Apoio / limpeza" autoFocus /></label>
                {marcadas.size > 0 && <p className="mst-folha-info">{marcadas.size} {marcadas.size === 1 ? 'pessoa entra' : 'pessoas entram'} aqui.</p>}
                <button type="button" className="mst-primario" disabled={ocupado} onClick={criarOutro}>Criar</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
