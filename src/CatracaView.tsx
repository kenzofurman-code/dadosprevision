import { useEffect, useMemo, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  AlertCircle, AlertTriangle, Building2, ChevronLeft, ChevronRight, Download, DoorOpen, HardHat, RefreshCw, ScanLine,
  Layers, Search, SlidersHorizontal, Users, UsersRound,
} from 'lucide-react'
import './MegaView.css'
import './components/diario/Diario.css'
import './components/catraca/Catraca.css'
import { MegaColumnModal } from './components/mega/MegaColumnModal'
import type { MegaColumnDef } from './components/mega/mega-columns'
import { catracaApi, type ResumoCatraca, type TabelaCatraca } from './components/catraca/catraca-api'
import { COLUNAS_CATRACA } from './components/catraca/catraca-columns'
import { CatracaObraConfig } from './components/catraca/CatracaObraConfig'
import { CatracaCartoes } from './components/catraca/CatracaCartoes'
import { empreiteirasDasLinhas, montarLinhasEmpreiteira } from './components/catraca/empreiteiras-agrupadas'
import { fmtDataHoraBrasilia, fmtHoras } from './components/catraca/horas-formato'
import { fmtInteiro, fmtNumero, hoje, somarDias } from './components/diario/formatos'

type Registro = Record<string, unknown>

const ABAS: { chave: TabelaCatraca; rotulo: string; icone: LucideIcon }[] = [
  { chave: 'pessoas', rotulo: 'Pessoas do dia', icone: Users },
  { chave: 'empreiteiras', rotulo: 'Por empreiteira', icone: HardHat },
  { chave: 'empreiteira_funcao', rotulo: 'Empreiteira × função/serviço', icone: Layers },
  { chave: 'equipes', rotulo: 'Serviços', icone: UsersRound },
  { chave: 'passagens', rotulo: 'Passagens', icone: DoorOpen },
  { chave: 'catracas', rotulo: 'Catracas', icone: ScanLine },
]

const chaveColunas = (t: TabelaCatraca) => `catraca-colunas-${t}`

function lerColunas(tabela: TabelaCatraca, todas: MegaColumnDef[]): string[] {
  try {
    const salvas = JSON.parse(localStorage.getItem(chaveColunas(tabela)) || 'null')
    if (Array.isArray(salvas)) {
      const validas = salvas.filter((id) => todas.some((c) => c.id === id))
      if (validas.length) return validas
    }
  } catch {
    // sem localStorage ou JSON inválido: usa o padrão
  }
  return todas.filter((c) => c.defaultVisible).map((c) => c.id)
}

const ROTULOS: Record<string, string> = {
  EMPLOYEE: 'Colaborador', USER: 'Usuário', VISITOR: 'Visitante', entrada: 'Entrada', saida: 'Saída', bloqueio: 'Bloqueio',
}

function textoCelula(registro: Registro, col: MegaColumnDef): string {
  const v = registro[col.id]
  if (col.id === 'minutos') return fmtHoras(v as number | null)
  if (col.id === 'online') return v === true ? 'Online' : v === false ? 'Offline' : 'Sem dado'
  if (col.type === 'date') return fmtDataHoraBrasilia(v)
  if (col.type === 'number') return fmtNumero(v)
  if (v === null || v === undefined || v === '') return '-'
  return ROTULOS[String(v)] ?? String(v)
}

function renderCelula(registro: Registro, col: MegaColumnDef) {
  const texto = textoCelula(registro, col)
  if (col.id === 'minutos') {
    return (
      <>
        {texto}
        {(registro.estimada || registro.incompleta) && (
          <span className="cat-marcador cat-alerta" title={registro.estimada ? 'Saída não registrada: estimada às 15:00' : 'Registro incompleto: saída sem entrada'}>
            <AlertTriangle size={12} />
          </span>
        )}
        {Boolean(registro.em_andamento) && <span className="cat-marcador mega-badge warning">em andamento</span>}
      </>
    )
  }
  if (col.type === 'badge') {
    const v = registro[col.id]
    const classe = v === true || v === 'entrada' ? 'success' : v === false || v === 'bloqueio' ? 'danger' : v === 'saida' ? 'info' : 'neutral'
    return <span className={`mega-badge ${classe}`}>{texto}</span>
  }
  return texto
}

const CHAVE_AGRUPAR = 'catraca-agrupar-empreiteira'
const lerAgrupar = () => { try { return localStorage.getItem(CHAVE_AGRUPAR) !== '0' } catch { return true } }

function baixarCsv(nome: string, colunas: MegaColumnDef[], registros: Registro[]) {
  const escapar = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const linhas = [colunas.map((c) => escapar(c.label)).join(';')]
  for (const r of registros) linhas.push(colunas.map((c) => escapar(textoCelula(r, c))).join(';'))
  const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

// Junta todas as páginas (o servidor limita 200 por página).
async function todasAsPaginas(tabela: TabelaCatraca, filtros: { dia: string; obra: string; search: string }): Promise<Registro[]> {
  const todos: Registro[] = []
  for (let p = 0; ; p++) {
    const r = await catracaApi.dados(tabela, { ...filtros, page: p, limit: 200 })
    todos.push(...r.records)
    if (!r.hasMore || r.records.length === 0) return todos
  }
}

export function CatracaView() {
  const [dia, setDia] = useState(hoje())
  const [aba, setAba] = useState<TabelaCatraca>('pessoas')
  const [obra, setObra] = useState('')
  const [resumo, setResumo] = useState<ResumoCatraca | null>(null)
  const [erroResumo, setErroResumo] = useState<string | null>(null)
  const [registros, setRegistros] = useState<Registro[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(0)
  const [porPagina, setPorPagina] = useState(50)
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [recarga, setRecarga] = useState(0)
  const [colunasAbertas, setColunasAbertas] = useState(false)
  const [colunasAtivas, setColunasAtivas] = useState<string[]>([])
  const [exportando, setExportando] = useState(false)
  // Aba "Empreiteira × função/serviço": tudo numa página só, com filtro, subtotais e total.
  const [detalhe, setDetalhe] = useState<'funcao' | 'servico'>('funcao')
  const [agrupar, setAgrupar] = useState(lerAgrupar)
  const [filtroEmpreiteira, setFiltroEmpreiteira] = useState('')

  const modoEmpreiteira = aba === 'empreiteira_funcao'
  const tabela: TabelaCatraca = modoEmpreiteira && detalhe === 'servico' ? 'empreiteira_servico' : aba
  const todasColunas = COLUNAS_CATRACA[tabela]
  const definicoes = useMemo(
    () => colunasAtivas.map((id) => todasColunas.find((c) => c.id === id)).filter((c): c is MegaColumnDef => Boolean(c)),
    [colunasAtivas, todasColunas],
  )

  useEffect(() => {
    let vivo = true
    setErroResumo(null)
    catracaApi.resumo(dia)
      .then((r) => { if (vivo) setResumo(r) })
      .catch((e: Error) => { if (vivo) { setResumo(null); setErroResumo(e.message) } })
    return () => { vivo = false }
  }, [dia, recarga])

  useEffect(() => {
    const t = setTimeout(() => { setBuscaAplicada(busca.trim()); setPagina(0) }, 300)
    return () => clearTimeout(t)
  }, [busca])

  useEffect(() => {
    setColunasAtivas(lerColunas(tabela, COLUNAS_CATRACA[tabela]))
  }, [tabela])

  useEffect(() => {
    let vivo = true
    setCarregando(true)
    setErro(null)
    const carregar = modoEmpreiteira
      ? todasAsPaginas(tabela, { dia, obra, search: buscaAplicada }).then((records) => ({ records, total: records.length }))
      : catracaApi.dados(tabela, { dia, obra, page: pagina, limit: porPagina, search: buscaAplicada })
    carregar
      .then((r) => { if (vivo) { setRegistros(r.records); setTotal(r.total) } })
      .catch((e: Error) => { if (vivo) { setRegistros([]); setTotal(0); setErro(e.message) } })
      .finally(() => { if (vivo) setCarregando(false) })
    return () => { vivo = false }
  }, [tabela, modoEmpreiteira, dia, obra, pagina, porPagina, buscaAplicada, recarga])

  function trocarAba(nova: TabelaCatraca) {
    setAba(nova)
    setPagina(0)
    setBusca('')
    setBuscaAplicada('')
  }

  function trocarDia(novo: string) {
    if (!novo) return
    setDia(novo)
    setPagina(0)
  }

  function aplicarColunas(ids: string[]) {
    setColunasAtivas(ids)
    try { localStorage.setItem(chaveColunas(tabela), JSON.stringify(ids)) } catch { /* sem localStorage */ }
  }

  function trocarAgrupar(valor: boolean) {
    setAgrupar(valor)
    try { localStorage.setItem(CHAVE_AGRUPAR, valor ? '1' : '0') } catch { /* sem localStorage */ }
  }

  async function exportar() {
    setExportando(true)
    try {
      const todos = modoEmpreiteira
        ? montarLinhasEmpreiteira(registros, { empreiteira: empreiteiraEfetiva, agrupar: false }).filter((l) => l.tipo === 'item').map((l) => l.registro)
        : await todasAsPaginas(tabela, { dia, obra, search: buscaAplicada })
      baixarCsv(`catracas-${tabela}-${dia}.csv`, definicoes, todos)
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setExportando(false)
    }
  }

  const empreiteiras = modoEmpreiteira ? empreiteirasDasLinhas(registros) : []
  const empreiteiraEfetiva = empreiteiras.includes(filtroEmpreiteira) ? filtroEmpreiteira : ''
  const linhasEmpreiteira = modoEmpreiteira ? montarLinhasEmpreiteira(registros, { empreiteira: empreiteiraEfetiva, agrupar }) : []
  const colDetalhe = detalhe === 'servico' ? 'servico' : 'funcao'
  const primeiraTexto = definicoes.find((c) => c.type !== 'number')?.id

  function celulaEmpreiteira(tipo: 'grupo' | 'item' | 'total', registro: Registro, c: MegaColumnDef) {
    if (tipo === 'total') return c.type === 'number' ? renderCelula(registro, c) : c.id === primeiraTexto ? 'Total' : ''
    if (tipo === 'grupo' && c.id === colDetalhe) return ''
    if (tipo === 'item' && agrupar && (c.id === 'empreiteira' || c.id === 'obra')) return ''
    return renderCelula(registro, c)
  }

  const totalPaginas = Math.ceil(total / porPagina)
  const carga = resumo?.ultimaCarga
  const nomeObra = resumo?.cartoes.find((c) => c.device_id === obra)?.obra

  return (
    <div className="mega-view-container">
      <div className="cat-topo">
        <div className="cat-dia">
          <button type="button" className="dd-btn-nav" onClick={() => trocarDia(somarDias(dia, -1))} title="Dia anterior"><ChevronLeft size={16} /></button>
          <input type="date" value={dia} max={hoje()} onChange={(e) => trocarDia(e.target.value)} />
          <button type="button" className="dd-btn-nav" onClick={() => trocarDia(somarDias(dia, 1))} disabled={dia >= hoje()} title="Próximo dia"><ChevronRight size={16} /></button>
          {dia !== hoje() && <button type="button" className="dd-btn" onClick={() => trocarDia(hoje())}>Hoje</button>}
        </div>
        <span className="cat-coleta">
          {carga
            ? <>Última coleta: {fmtDataHoraBrasilia(carga.finalizada_em ?? carga.iniciada_em)} {carga.status === 'ok' ? '✓' : <><AlertTriangle size={13} className="cat-alerta" /> {carga.status}</>}</>
            : 'Nenhuma coleta registrada ainda.'}
        </span>
      </div>

      {erroResumo ? (
        <div className="mega-empty-state"><AlertCircle size={24} /><span>{erroResumo}</span></div>
      ) : resumo && resumo.cartoes.length === 0 ? (
        <div className="mega-empty-state"><AlertCircle size={24} /><span>Nenhuma catraca coletada ainda. A coleta roda às 09:30 e 17:30.</span></div>
      ) : resumo ? (
        <CatracaCartoes cartoes={resumo.cartoes} fechado={resumo.fechado} selecionada={obra} onSelecionar={(d) => { setObra(d); setPagina(0) }} />
      ) : null}

      {obra && <CatracaObraConfig obra={obra} />}

      <div className="mega-navigation-bar">
        <div className="mega-tabs">
          {ABAS.map((a) => (
            <button key={a.chave} type="button" className={`mega-tab-btn ${aba === a.chave ? 'active' : ''}`} onClick={() => trocarAba(a.chave)}>
              <a.icone size={15} />
              <span>{a.rotulo}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mega-toolbar">
        <div className="mega-toolbar-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Building2 size={16} style={{ color: 'var(--text-muted)' }} />
            <select className="mega-filter-select" value={obra} onChange={(e) => { setObra(e.target.value); setPagina(0) }}>
              <option value="">Todas as obras</option>
              {(resumo?.cartoes ?? []).map((c) => <option key={c.device_id} value={c.device_id}>{c.obra ?? c.patrimonio}</option>)}
            </select>
          </div>
          <div className="mega-search-box">
            <Search size={14} style={{ color: 'var(--text-muted)' }} />
            <input type="text" placeholder="Buscar nesta tabela..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          {modoEmpreiteira && (
            <>
              <select className="mega-filter-select" value={empreiteiraEfetiva} onChange={(e) => setFiltroEmpreiteira(e.target.value)} title="Mostrar só uma empreiteira">
                <option value="">Todas as empreiteiras</option>
                {empreiteiras.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
              <div className="cat-detalhe" role="radiogroup" aria-label="Detalhar por">
                <span>Detalhar por</span>
                {(['funcao', 'servico'] as const).map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={detalhe === d} className={`mega-btn ${detalhe === d ? 'active' : ''}`} onClick={() => setDetalhe(d)}>
                    {d === 'funcao' ? 'Função' : 'Serviço'}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="mega-toolbar-right">
          {modoEmpreiteira && (
            <label className="cat-agrupar">
              <input type="checkbox" checked={agrupar} onChange={(e) => trocarAgrupar(e.target.checked)} />
              Agrupar por empreiteira
            </label>
          )}
          <button type="button" className="mega-btn" onClick={() => setColunasAbertas(true)} title="Escolher quais colunas mostrar ou ocultar">
            <SlidersHorizontal size={14} className="text-primary" />
            <span>Colunas ({colunasAtivas.length}/{todasColunas.length})</span>
          </button>
          <button type="button" className="mega-btn" onClick={exportar} disabled={total === 0 || exportando} title="Baixar esta tabela em CSV">
            <Download size={14} className="text-primary" />
            <span>{exportando ? 'Exportando...' : 'Exportar CSV'}</span>
          </button>
          <button type="button" className="mega-btn" onClick={() => setRecarga((n) => n + 1)} title="Atualizar dados">
            <RefreshCw size={14} className={carregando ? 'mega-loading-spinner' : ''} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      <div className="mega-table-container">
        <div className="mega-table-scroll">
          <table className="mega-table">
            <thead>
              <tr>{definicoes.map((c) => <th key={c.id} className={c.align === 'right' ? 'num-cell' : ''}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {carregando ? (
                <tr><td colSpan={Math.max(1, definicoes.length)} className="text-center">
                  <div className="mega-loading-state"><RefreshCw size={24} className="mega-loading-spinner" /><span>Carregando dados das catracas...</span></div>
                </td></tr>
              ) : erro ? (
                <tr><td colSpan={Math.max(1, definicoes.length)} className="text-center">
                  <div className="mega-empty-state"><AlertCircle size={28} /><span>{erro}</span></div>
                </td></tr>
              ) : registros.length === 0 ? (
                <tr><td colSpan={Math.max(1, definicoes.length)} className="text-center">
                  <div className="mega-empty-state"><AlertCircle size={28} /><span>Nenhum registro {nomeObra ? `de ${nomeObra} ` : ''}neste dia.</span></div>
                </td></tr>
              ) : modoEmpreiteira ? (
                linhasEmpreiteira.map(({ tipo, registro }, i) => (
                  <tr key={`${tipo}-${String(registro.device_id ?? '')}-${String(registro.empreiteira ?? '')}-${String(registro[colDetalhe] ?? '')}-${i}`}
                    className={tipo === 'grupo' ? 'cat-grupo' : tipo === 'total' ? 'cat-total' : agrupar ? 'cat-sub' : ''}>
                    {definicoes.map((c) => <td key={c.id} className={c.align === 'right' ? 'num-cell' : ''}>{celulaEmpreiteira(tipo, registro, c)}</td>)}
                  </tr>
                ))
              ) : (
                registros.map((registro, i) => (
                  <tr key={String(registro.id ?? `${registro.device_id ?? ''}-${registro.person_id ?? registro.empreiteira ?? ''}-${i}`)}>
                    {definicoes.map((c) => <td key={c.id} className={c.align === 'right' ? 'num-cell' : ''}>{renderCelula(registro, c)}</td>)}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {modoEmpreiteira ? (
          <div className="mega-pagination">
            <div>{fmtInteiro(total)} {total === 1 ? 'linha' : 'linhas'} neste dia{empreiteiraEfetiva ? ` · mostrando só ${empreiteiraEfetiva}` : ''}</div>
          </div>
        ) : (
        <div className="mega-pagination">
          <div>
            Mostrando {total === 0 ? 0 : pagina * porPagina + 1} a {Math.min((pagina + 1) * porPagina, total)} de <strong>{fmtInteiro(total)}</strong> registros
          </div>
          <div className="mega-pagination-controls">
            <select className="mega-filter-select" value={porPagina} onChange={(e) => { setPorPagina(Number(e.target.value)); setPagina(0) }} style={{ padding: '4px 8px', fontSize: '11px' }}>
              <option value={25}>25 por página</option>
              <option value={50}>50 por página</option>
              <option value={100}>100 por página</option>
            </select>
            <button type="button" className="mega-page-btn" disabled={pagina === 0 || carregando} onClick={() => setPagina((p) => Math.max(0, p - 1))} title="Página anterior"><ChevronLeft size={16} /></button>
            <span>Página {pagina + 1} de {totalPaginas || 1}</span>
            <button type="button" className="mega-page-btn" disabled={pagina >= totalPaginas - 1 || carregando} onClick={() => setPagina((p) => p + 1)} title="Próxima página"><ChevronRight size={16} /></button>
          </div>
        </div>
        )}
      </div>

      <MegaColumnModal
        isOpen={colunasAbertas}
        onClose={() => setColunasAbertas(false)}
        allColumns={todasColunas}
        activeColumnIds={colunasAtivas}
        onApplyColumns={aplicarColunas}
      />
    </div>
  )
}
