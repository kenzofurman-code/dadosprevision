// Leitura pura do HTML da lista de colaboradores do GD4 (sem dependências). O CPF da coluna Colaborador é descartado.

export const COLUNAS_COLABORADOR = [
  'employee_id', 'nome', 'empreiteira', 'funcao', 'cbo', 'status', 'ativo', 'facial', 'obras_vinculadas', 'registro',
]

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decodificar(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
    return ENTIDADES[e.toLowerCase()] ?? m
  })
}

const texto = (html) => decodificar(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const ouNulo = (s) => (s && s !== '-' ? s : null)

function nomeDaCelula(html) {
  const primario = /gd4-primary-subline-cell__primary[^>]*>([\s\S]*?)<\/div>/.exec(html)
  return ouNulo(texto(primario ? primario[1] : html))
}

function obrasDaCelula(html) {
  const titulo = /title="([^"]*)"/.exec(html)
  return ouNulo(titulo ? decodificar(titulo[1]).trim() : texto(html))
}

function funcaoECbo(valor) {
  const m = /^(.*?)\s*-\s*(\d{4,6})$/.exec(valor ?? '')
  return m ? [ouNulo(m[1]), m[2]] : [ouNulo(valor), null]
}

export function parsearListaColaboradores(html) {
  const colaboradores = []
  const corpo = /<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(html)
  for (const [, linha] of corpo ? corpo[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi) : []) {
    const id = /colaborador\/form\/(\d+)/.exec(linha)
    if (!id) continue
    const celulas = [...linha.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1])
    if (celulas.length < 11) continue
    const [funcao, cbo] = funcaoECbo(texto(celulas[6]))
    colaboradores.push({
      employee_id: Number(id[1]),
      nome: nomeDaCelula(celulas[2]),
      empreiteira: ouNulo(texto(celulas[3])),
      funcao,
      cbo,
      status: ouNulo(texto(celulas[4])),
      ativo: texto(celulas[5]).toLowerCase() === 'ativo',
      facial: texto(celulas[7]).toLowerCase() === 'sim',
      obras_vinculadas: obrasDaCelula(celulas[8]),
      registro: ouNulo(texto(celulas[10])),
    })
  }
  const proxima = /<a\b[^>]*\brel="next"[^>]*>/i.exec(html)
  const href = proxima && /href="([^"]*)"/.exec(proxima[0])
  return { colaboradores, proxima: href ? decodificar(href[1]) : null }
}
