// Coleta manual das catracas (Autodoc). Sempre faz login novo: rode quando o usuário não estiver usando o Autodoc.
// Uso: npm run sync:catraca                                   (ontem + hoje, como o agendamento)
//      npm run sync:catraca -- --de 2026-11-01 --ate 2026-12-02  (período, um dia por vez; carga inicial/recuperação)
// Usa AUTODOC_USUARIO/AUTODOC_SENHA e as variáveis PG* do .env / ambiente.
import { pathToFileURL } from 'node:url'
import { diaBrasilia } from '../server/catraca-janela.js'

const DIA = /^\d{4}-\d{2}-\d{2}$/

export function lerPeriodo(argv, agora = new Date()) {
  const valor = (nome) => {
    const i = argv.indexOf(nome)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const de = valor('--de')
  const ate = valor('--ate')
  if (de === undefined && ate === undefined) return null
  if (de === undefined) throw new Error('--ate exige --de.')
  for (const d of [de, ate]) if (d !== undefined && !DIA.test(d)) throw new Error(`Data "${d}" fora do formato AAAA-MM-DD.`)
  return { de, ate: ate ?? diaBrasilia(agora) }
}

async function main() {
  const periodo = lerPeriodo(process.argv.slice(2))
  const { default: dotenv } = await import('dotenv')
  dotenv.config()
  const { initDb } = await import('../server/db.js')
  const { criarClienteCatraca } = await import('../server/catraca-client.js')
  const { executarSincronizacaoCatraca } = await import('../server/catraca-sync.js')
  const { repoCatraca } = await import('../server/catraca-db.js')

  await initDb()
  const resultado = await executarSincronizacaoCatraca({
    client: criarClienteCatraca({
      usuario: process.env.AUTODOC_USUARIO,
      senha: process.env.AUTODOC_SENHA,
      pausaMs: periodo ? 200 : 0,
    }),
    repo: repoCatraca,
    log: console.log,
    periodo,
  })
  console.log(JSON.stringify({ ...resultado, erros: resultado.erros?.slice(0, 10) }, null, 2))
  process.exit(resultado.status === 'erro' ? 1 : 0)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
