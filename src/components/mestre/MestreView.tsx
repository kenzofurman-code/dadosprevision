import { useCallback, useEffect, useMemo, useState } from 'react'
import { fmtHoras } from '../catraca/horas-formato'
import { ErroMestre, mestreApi } from './mestre-api'
import type { DiaMestre, PessoaMestre } from './mestre-api'
import './Mestre.css'

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const ddmm = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
const rotuloDia = (dia: string) => `${SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]} ${ddmm(dia)}`
const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

type Folha =
  | { tipo: 'pessoa'; pessoa: PessoaMestre }
  | { tipo: 'nova'; base: PessoaMestre | null }
  | { tipo: 'sugestao'; equipeId: number; nomeEquipe: string; pessoas: PessoaMestre[]; empreiteira: string; funcao: string }

const rotuloSugestao = (n: number, funcao: string, empreiteira: string) =>
  n === 1 ? `Adicionar o ${funcao || 'sem função'} da ${empreiteira} sem equipe` : `Adicionar os ${n} ${funcao || 'sem função'} da ${empreiteira} sem equipe`

function Pessoa({ p, onToque }: { p: PessoaMestre; onToque: () => void }) {
  return (
    <button type="button" className="mst-pessoa" onClick={onToque}>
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
  const [abertas, setAbertas] = useState<Set<number>>(new Set())
  const [folha, setFolha] = useState<Folha | null>(null)
  const [nomeNova, setNomeNova] = useState('')
  const [servicoNova, setServicoNova] = useState('')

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

  async function agir(fn: () => Promise<unknown>) {
    setOcupado(true)
    setAviso(null)
    try {
      await fn()
      await carregar(dia)
    } catch (e) {
      setAviso((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  if (erro instanceof ErroMestre && erro.status === 404) return <div className="mst mst-cheio">Link inválido ou trocado. Peça o link novo.</div>
  if (erro instanceof ErroMestre && erro.status === 503) return <div className="mst mst-cheio">Equipes desativadas.</div>
  if (erro && !dados) return <div className="mst mst-cheio">Não foi possível abrir: {erro.message}</div>
  if (!dados) return <div className="mst mst-cheio">Carregando…</div>

  const semEquipe = dados.pessoas.filter((p) => p.equipe_id == null)
  const ativas = new Set(dados.equipes.map((e) => e.id))
  const emArquivada = dados.pessoas.filter((p) => p.equipe_id != null && !ativas.has(p.equipe_id))
  const diaAtual = dados.dia
  const daEquipe = (id: number) => dados.pessoas.filter((p) => p.equipe_id === id)

  function sugestaoPara(base: PessoaMestre | null, equipeId: number, nomeEquipe: string): Folha | null {
    const chaveGrupo = (p: PessoaMestre) => `${p.empreiteira}\u0000${p.funcao ?? ''}`
    let grupo = base ? chaveGrupo(base) : null
    if (!grupo) {
      const contagem = new Map<string, number>()
      for (const p of semEquipe) contagem.set(chaveGrupo(p), (contagem.get(chaveGrupo(p)) ?? 0) + 1)
      grupo = [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    }
    if (!grupo) return null
    const pessoas = semEquipe.filter((p) => chaveGrupo(p) === grupo)
    if (!pessoas.length) return null
    const [empreiteira, funcao] = grupo.split('\u0000')
    return { tipo: 'sugestao', equipeId, nomeEquipe, pessoas, empreiteira, funcao }
  }

  async function criarNova(base: PessoaMestre | null) {
    const nome = nomeNova.trim()
    if (!nome) { setAviso('Informe o nome da equipe.'); return }
    setOcupado(true)
    setAviso(null)
    try {
      const { equipe } = await api.criarEquipe(nome, servicoNova || null)
      if (base) await api.atribuir(base.person_id, equipe.id, diaAtual)
      setNomeNova('')
      setServicoNova('')
      const sugestao = sugestaoPara(base, equipe.id, equipe.nome)
      const restantes = sugestao && sugestao.tipo === 'sugestao' ? sugestao.pessoas.filter((p) => p.person_id !== base?.person_id) : []
      setFolha(sugestao && sugestao.tipo === 'sugestao' && restantes.length ? { ...sugestao, pessoas: restantes } : null)
      await carregar(diaAtual)
    } catch (e) {
      setAviso((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const alternar = (id: number) => setAbertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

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
          ⚠ {dados.pendencias.length} {dados.pendencias.length === 1 ? 'dia' : 'dias'} com gente sem equipe:
          <div className="mst-pend-lista">
            {dados.pendencias.map((p) => (
              <button key={p.dia} type="button" className={p.dia === diaAtual ? 'ativo' : ''} onClick={() => setDia(p.dia)}>{ddmm(p.dia)} ({p.sem_equipe})</button>
            ))}
          </div>
        </div>
      )}

      {aviso && <div className="mst-aviso">{aviso}</div>}

      <section className="mst-bloco mst-sem">
        <h2>Sem equipe ({semEquipe.length})</h2>
        {semEquipe.length === 0 && <p className="mst-vazio">Ninguém sem equipe neste dia.</p>}
        {semEquipe.map((p) => <Pessoa key={p.person_id} p={p} onToque={() => setFolha({ tipo: 'pessoa', pessoa: p })} />)}
      </section>

      {dados.equipes.map((e) => {
        const presentes = daEquipe(e.id)
        const aberta = abertas.has(e.id)
        return (
          <section key={e.id} className="mst-bloco">
            <button type="button" className="mst-equipe-cab" onClick={() => alternar(e.id)}>
              <span>{e.nome}{e.servico_nome ? <small> · {e.servico_nome}</small> : null}</span>
              <span className="mst-contagem">{presentes.length} hoje · {e.membros} na equipe {aberta ? '▴' : '▾'}</span>
            </button>
            {aberta && (
              <>
                {presentes.length === 0 && <p className="mst-vazio">Ninguém desta equipe passou na catraca neste dia.</p>}
                {presentes.map((p) => <Pessoa key={p.person_id} p={p} onToque={() => setFolha({ tipo: 'pessoa', pessoa: p })} />)}
                <button type="button" className="mst-link" disabled={ocupado}
                  onClick={() => { if (confirm(`Arquivar a equipe "${e.nome}"? Ela some da lista; o histórico fica.`)) agir(() => api.arquivar(e.id)) }}>
                  Arquivar equipe
                </button>
              </>
            )}
          </section>
        )
      })}

      {emArquivada.length > 0 && (
        <section className="mst-bloco">
          <h2>Em equipe arquivada ({emArquivada.length})</h2>
          {emArquivada.map((p) => <Pessoa key={p.person_id} p={p} onToque={() => setFolha({ tipo: 'pessoa', pessoa: p })} />)}
        </section>
      )}

      <button type="button" className="mst-nova" onClick={() => setFolha({ tipo: 'nova', base: null })}>+ Nova equipe</button>

      {folha && (
        <div className="mst-fundo" onClick={() => !ocupado && setFolha(null)}>
          <div className="mst-folha" onClick={(ev) => ev.stopPropagation()}>
            {folha.tipo === 'pessoa' && (
              <>
                <h3>{folha.pessoa.nome}</h3>
                <p className="mst-folha-info">{folha.pessoa.funcao ?? 'Sem função'} · {folha.pessoa.empreiteira}</p>
                {dados.equipes.map((e) => (
                  <button key={e.id} type="button" className={`mst-opcao ${folha.pessoa.equipe_id === e.id ? 'atual' : ''}`} disabled={ocupado}
                    onClick={() => agir(() => api.atribuir(folha.pessoa.person_id, e.id, diaAtual)).then(() => setFolha(null))}>
                    {e.nome}{e.servico_nome ? ` · ${e.servico_nome}` : ''}
                  </button>
                ))}
                {folha.pessoa.equipe_id != null && (
                  <button type="button" className="mst-opcao mst-tirar" disabled={ocupado}
                    onClick={() => agir(() => api.atribuir(folha.pessoa.person_id, null, diaAtual)).then(() => setFolha(null))}>
                    Tirar da equipe
                  </button>
                )}
                <button type="button" className="mst-opcao mst-opcao-nova" onClick={() => setFolha({ tipo: 'nova', base: folha.pessoa })}>Nova equipe…</button>
              </>
            )}
            {folha.tipo === 'nova' && (
              <>
                <h3>Nova equipe</h3>
                <label>Nome<input value={nomeNova} onChange={(ev) => setNomeNova(ev.target.value)} placeholder="Ex.: Alvenaria Pereira Barbosa" autoFocus /></label>
                <label>Serviço
                  <select value={servicoNova} onChange={(ev) => setServicoNova(ev.target.value)}>
                    <option value="">Sem serviço</option>
                    {dados.servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                  </select>
                </label>
                {folha.base && <p className="mst-folha-info">{folha.base.nome} entra nesta equipe.</p>}
                <button type="button" className="mst-primario" disabled={ocupado} onClick={() => criarNova(folha.base)}>Criar equipe</button>
              </>
            )}
            {folha.tipo === 'sugestao' && (
              <>
                <h3>Equipe "{folha.nomeEquipe}" criada</h3>
                <p className="mst-folha-info">{folha.pessoas.map((p) => p.nome).join(', ')}</p>
                <button type="button" className="mst-primario" disabled={ocupado}
                  onClick={() => agir(async () => { for (const p of folha.pessoas) await api.atribuir(p.person_id, folha.equipeId, diaAtual) }).then(() => setFolha(null))}>
                  {rotuloSugestao(folha.pessoas.length, folha.funcao, folha.empreiteira)}
                </button>
                <button type="button" className="mst-opcao" onClick={() => setFolha(null)}>Agora não</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
