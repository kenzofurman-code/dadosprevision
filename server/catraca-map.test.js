import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mapearCatraca, mapearCatracaDia, mapearPassagem, mapearPessoa,
  COLUNAS_CATRACA, COLUNAS_CATRACA_DIA, COLUNAS_PASSAGEM, COLUNAS_PESSOA,
} from './catraca-map.js'

const device = {
  device_id: 'd-1', device_project_id: 'dp-1', patrimony: 'CAT-01', mac_address: 'aa:bb', ip_address: '10.0.0.2', type: 1,
  project_id: 6871, project_name: 'Obra Alfa', customer_id: 10, customer_name: 'Empresa X', is_online: true,
  device_status: 'operational', last_seen_at: '2026-12-02T12:00:00Z', availability_pct: 98.5, entered_today: 40,
  exited_today: 12, blocked_today: 3, outside_business_hours: false, city: 'Curitiba', uf: 'PR',
}

const log = {
  id: 'p-1', project_id: 6871, device_id: 'd-1', log_id: 555, entity_id: 7, person_type: 'EMPLOYEE', person_id: 'pe-1',
  person_name: 'Fulano', event: 7, portal_id: 1, direction: 'entrada', created_at: '2026-12-02T10:15:00Z',
}

const pessoa = {
  person_id: 'pe-1', name: 'Fulano', person_device_id: 'pd-1', person_type: 1, employee_id: 901, is_blocked: false,
  has_photo: true, status: 'synced', registration_synced_at: '2026-11-30T10:00:00Z', registration_attempts: 1,
  registration_last_attempt_at: '2026-11-30T10:00:00Z', photo_synced_at: null, photo_attempts: 0, photo_last_attempt_at: null,
}

test('mapearCatraca traduz os campos e guarda o raw', () => {
  const l = mapearCatraca(device)
  assert.deepEqual(Object.keys(l), COLUNAS_CATRACA)
  assert.deepEqual(l, {
    device_id: 'd-1', device_project_id: 'dp-1', patrimonio: 'CAT-01', mac: 'aa:bb', ip: '10.0.0.2', tipo: 1,
    project_id: 6871, obra_nome: 'Obra Alfa', customer_id: 10, customer_nome: 'Empresa X', cidade: 'Curitiba', uf: 'PR', raw: device,
  })
})

test('mapearCatracaDia leva os contadores da API para *_api', () => {
  const l = mapearCatracaDia(device, '2026-12-02')
  assert.deepEqual(Object.keys(l), COLUNAS_CATRACA_DIA)
  assert.deepEqual(l, {
    device_id: 'd-1', data: '2026-12-02', online: true, device_status: 'operational', ultimo_contato_em: '2026-12-02T12:00:00Z',
    disponibilidade_pct: 98.5, fora_horario: false, entradas_api: 40, saidas_api: 12, bloqueios_api: 3,
  })
})

test('mapearPassagem traduz os campos e guarda o raw', () => {
  const l = mapearPassagem(log)
  assert.deepEqual(Object.keys(l), COLUNAS_PASSAGEM)
  assert.deepEqual(l, {
    id: 'p-1', device_id: 'd-1', project_id: 6871, log_id: 555, entity_id: 7, person_id: 'pe-1', pessoa_nome: 'Fulano',
    pessoa_tipo: 'EMPLOYEE', evento: 7, portal_id: 1, sentido: 'entrada', ocorrida_em: '2026-12-02T10:15:00Z', raw: log,
  })
})

test('mapearPassagem com person_id nulo mantém nulo', () => {
  const l = mapearPassagem({ ...log, person_id: null, person_name: null, direction: 'bloqueio', event: 6 })
  assert.equal(l.person_id, null)
  assert.equal(l.pessoa_nome, null)
  assert.equal(l.sentido, 'bloqueio')
})

test('campos ausentes viram null, nunca undefined', () => {
  const l = mapearPassagem({ id: 'p-2', device_id: 'd-1', created_at: '2026-12-02T10:15:00Z' })
  for (const c of COLUNAS_PASSAGEM) assert.notEqual(l[c], undefined, c)
})

test('mapearPessoa traduz os campos de bloqueio, foto e sincronização', () => {
  const l = mapearPessoa('d-1', pessoa)
  assert.deepEqual(Object.keys(l), COLUNAS_PESSOA)
  assert.deepEqual(l, {
    device_id: 'd-1', person_id: 'pe-1', nome: 'Fulano', tipo: 1, employee_id: 901, person_device_id: 'pd-1',
    bloqueado: false, tem_foto: true, status: 'synced', registro_sincronizado_em: '2026-11-30T10:00:00Z',
    registro_tentativas: 1, foto_sincronizada_em: null, foto_tentativas: 0,
  })
})
