// Mapeamento puro do JSON da API das catracas (workforce-ng-api) para as linhas do schema `catraca`.

export const COLUNAS_CATRACA = [
  'device_id', 'device_project_id', 'patrimonio', 'mac', 'ip', 'tipo', 'project_id', 'obra_nome',
  'customer_id', 'customer_nome', 'cidade', 'uf', 'raw',
]

export const COLUNAS_CATRACA_DIA = [
  'device_id', 'data', 'online', 'device_status', 'ultimo_contato_em', 'disponibilidade_pct', 'fora_horario',
  'entradas_api', 'saidas_api', 'bloqueios_api',
]

export const COLUNAS_PASSAGEM = [
  'id', 'device_id', 'project_id', 'log_id', 'entity_id', 'person_id', 'pessoa_nome', 'pessoa_tipo', 'evento',
  'portal_id', 'sentido', 'ocorrida_em', 'raw',
]

export const COLUNAS_PESSOA = [
  'device_id', 'person_id', 'nome', 'tipo', 'employee_id', 'person_device_id', 'bloqueado', 'tem_foto', 'status',
  'registro_sincronizado_em', 'registro_tentativas', 'foto_sincronizada_em', 'foto_tentativas',
]

const v = (x) => (x === undefined ? null : x)

export function mapearCatraca(d) {
  return {
    device_id: v(d.device_id), device_project_id: v(d.device_project_id), patrimonio: v(d.patrimony), mac: v(d.mac_address),
    ip: v(d.ip_address), tipo: v(d.type), project_id: v(d.project_id), obra_nome: v(d.project_name),
    customer_id: v(d.customer_id), customer_nome: v(d.customer_name), cidade: v(d.city), uf: v(d.uf), raw: d,
  }
}

export function mapearCatracaDia(d, data) {
  return {
    device_id: v(d.device_id), data, online: v(d.is_online), device_status: v(d.device_status),
    ultimo_contato_em: v(d.last_seen_at), disponibilidade_pct: v(d.availability_pct), fora_horario: v(d.outside_business_hours),
    entradas_api: v(d.entered_today), saidas_api: v(d.exited_today), bloqueios_api: v(d.blocked_today),
  }
}

export function mapearPassagem(p) {
  return {
    id: v(p.id), device_id: v(p.device_id), project_id: v(p.project_id), log_id: v(p.log_id), entity_id: v(p.entity_id),
    person_id: v(p.person_id), pessoa_nome: v(p.person_name), pessoa_tipo: v(p.person_type), evento: v(p.event),
    portal_id: v(p.portal_id), sentido: v(p.direction), ocorrida_em: v(p.created_at), raw: p,
  }
}

export function mapearPessoa(deviceId, p) {
  return {
    device_id: deviceId, person_id: v(p.person_id), nome: v(p.name), tipo: v(p.person_type), employee_id: v(p.employee_id),
    person_device_id: v(p.person_device_id), bloqueado: v(p.is_blocked), tem_foto: v(p.has_photo), status: v(p.status),
    registro_sincronizado_em: v(p.registration_synced_at), registro_tentativas: v(p.registration_attempts),
    foto_sincronizada_em: v(p.photo_synced_at), foto_tentativas: v(p.photo_attempts),
  }
}
