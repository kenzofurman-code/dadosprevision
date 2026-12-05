// Datas da coleta das catracas no dia de Brasília (UTC−3 fixo, sem horário de verão). A API exige UTC com "Z".

const DESLOCAMENTO_MS = 3 * 60 * 60 * 1000
const DIA_MS = 24 * 60 * 60 * 1000

const isoSemMs = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')
const inicioDoDia = (dia) => new Date(`${dia}T03:00:00Z`)
const somarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10)

export function diaBrasilia(agora) {
  return new Date(agora.getTime() - DESLOCAMENTO_MS).toISOString().slice(0, 10)
}

export function janelaPadrao(agora) {
  const ontem = somarDias(diaBrasilia(agora), -1)
  return [{ from: isoSemMs(inicioDoDia(ontem)), to: isoSemMs(agora) }]
}

function validarDia(dia) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(String(dia)) && !Number.isNaN(Date.parse(`${dia}T00:00:00Z`))
    && new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) === dia
  if (!ok) throw new Error(`Data inválida: ${dia} (use AAAA-MM-DD).`)
}

export function janelasDoPeriodo(de, ate, agora) {
  validarDia(de)
  validarDia(ate)
  if (de > ate) throw new Error(`Período invertido: ${de} depois de ${ate}.`)
  if (de > diaBrasilia(agora)) throw new Error(`Período no futuro: ${de}.`)
  const janelas = []
  for (let dia = de; dia <= ate && inicioDoDia(dia) < agora; dia = somarDias(dia, 1)) {
    const fim = inicioDoDia(somarDias(dia, 1))
    janelas.push({ from: isoSemMs(inicioDoDia(dia)), to: isoSemMs(fim < agora ? fim : agora) })
  }
  return janelas
}
