import { useEffect, useState } from 'react'
import { obraApi } from './catraca-api'
import type { ConfigObra } from './catraca-api'

// Configuração da obra selecionada: projeto da Prevision (serviços das equipes) e link do mestre.
// Correções de equipe pelo escritório são feitas abrindo o próprio link do mestre.
export function CatracaObraConfig({ obra }: { obra: string }) {
  const [config, setConfig] = useState<ConfigObra | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setConfig(null)
    setErro(null)
    setAviso(null)
    obraApi.config(obra)
      .then((c) => { if (vivo) setConfig(c) })
      .catch((e: Error) => { if (vivo) setErro(e.message) })
    return () => { vivo = false }
  }, [obra])

  if (erro) return <div className="cat-obra-config">Equipes: {erro}</div>
  if (!config) return null

  const link = config.link ? `${window.location.origin}${config.link}` : null

  async function ligar(projetoId: string) {
    try {
      await obraApi.ligarProjeto(obra, projetoId || null)
      setConfig((c) => (c ? { ...c, projeto_id: projetoId || null } : c))
      setAviso('Projeto salvo.')
    } catch (e) { setAviso((e as Error).message) }
  }

  async function copiar() {
    if (!link) return
    try { await navigator.clipboard.writeText(link); setAviso('Link copiado.') } catch { setAviso('Não deu para copiar: selecione o link e copie.') }
  }

  async function trocar() {
    if (!confirm('O link atual deixa de funcionar. Continuar?')) return
    try {
      const { link: novo } = await obraApi.novoLink(obra)
      setConfig((c) => (c ? { ...c, link: novo } : c))
      setAviso('Link novo gerado. Mande o novo para o mestre.')
    } catch (e) { setAviso((e as Error).message) }
  }

  return (
    <div className="cat-obra-config">
      <label>
        Projeto na Prevision
        <select className="mega-filter-select" value={config.projeto_id ?? ''} onChange={(e) => ligar(e.target.value)}>
          <option value="">Não ligado</option>
          {config.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
        </select>
      </label>
      {link ? (
        <div className="cat-obra-link">
          <span>Link do mestre:</span>
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button type="button" className="mega-btn" onClick={copiar}>Copiar</button>
          <a className="mega-btn" href={link} target="_blank" rel="noreferrer">Abrir</a>
          <button type="button" className="mega-btn" onClick={trocar}>Gerar novo link</button>
        </div>
      ) : (
        <span>Defina EQUIPES_SEGREDO para ativar o link do mestre.</span>
      )}
      {aviso && <span className="cat-obra-aviso">{aviso}</span>}
    </div>
  )
}
