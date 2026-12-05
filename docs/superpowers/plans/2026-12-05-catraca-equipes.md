# Equipes das catracas e tela do mestre — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Equipes por obra, classificadas pelo mestre num link fixo de celular, e horas do dia por equipe e por empreiteira × função no painel "Dados catracas".

**Architecture:** Regras puras (equipe da pessoa num dia, data `desde` da atribuição, chave HMAC do link, pendências, agrupamentos) em `server/catraca-equipes.js`; SQL em `server/catraca-equipes-db.js`; o painel passa a carregar o histórico de equipes junto com o dia (`carregarDia`) e o `montarPainel` ganha duas tabelas agrupadas; a tela do mestre é uma entrada React separada escolhida pelo `pathname` em `src/main.tsx`.

**Tech Stack:** Node 24 + Express, `node:test`, PostgreSQL 16 (`pg`), React + Vite + TypeScript, `node:crypto`.

**Spec:** `docs/superpowers/specs/2026-12-05-catraca-equipes-design.md`

## Global Constraints

- Obra = catraca (`device_id`); pessoa = (`device_id`, `person_id`); só `pessoa_tipo = 'EMPLOYEE'`.
- Dia = dia de Brasília (UTC−3 fixo), como `diaBrasilia`/`intervaloDoDia` já fazem.
- Equipe da pessoa no dia D = linha de `catraca.equipe_membro` com o maior `desde <= D`; sem linha (ou `equipe_id` nulo) → "Sem equipe".
- Atribuição: pessoa sem nenhuma linha → `desde` = primeiro dia em que passou nesta catraca; com linha → `desde = D`; mesmo `(device_id, person_id, desde)` sobrescreve.
- Chave do link = HMAC-SHA256(`EQUIPES_SEGREDO`, `${device_id}:${link_versao}`), base64url, primeiros 32 caracteres; não vai para o banco; conferência em tempo constante.
- Sem `EQUIPES_SEGREDO`: rotas do mestre e do link respondem 503 "Equipes desativadas: defina EQUIPES_SEGREDO.".
- Chave errada, obra inexistente → 404 `{"error":"Link inválido."}`, sem outro detalhe.
- Pendências: últimos 14 dias terminando no dia atual (inclusive), só dias com sem_equipe > 0.
- Equipe arquivada não é excluída; some das escolhas, histórico fica.
- Rótulo fixo: `'Sem equipe'`.
- Nunca credencial em código/log/banco; `EQUIPES_SEGREDO` só no `.env` real.
- Respostas e textos da interface em português.

## Review Focus

1. Mestre vendo dia anterior move alguém que **já tinha** equipe → vale a partir daquele dia, e uma mudança posterior já gravada continua valendo depois dela (teste na Task 1 e Task 2).
2. Link de uma obra usado para atribuir pessoa ou equipe de **outra obra** → 400, nada gravado (teste na Task 2/4).
3. "Gerar novo link" → o link antigo passa a dar 404 imediatamente (teste na Task 1 e Task 4).
4. Tirar da equipe (`equipe_id: null`) alguém que nunca teve equipe → nada gravado, resposta ok (teste na Task 2).
5. Pessoa "Sem cadastro no GD4" aparece na tela do mestre e pode ser classificada (teste na Task 3).

---

### Task 1: Regras puras das equipes

**Files:**
- Create: `server/catraca-equipes.js`
- Test: `server/catraca-equipes.test.js`

**Interfaces:**
- Produces:
  - `SEM_EQUIPE = 'Sem equipe'`
  - `equipeNoDia(historico: {person_id, desde: 'AAAA-MM-DD', equipe_id: number|null}[], personId: string, dia: string) -> number|null`
  - `mapaEquipesNoDia(historico, dia) -> Map<person_id, equipe_id>` (só pessoas com equipe não nula)
  - `desdeDaAtribuicao({ historicoDaPessoa: {desde}[], primeiroDia: string, dia: string }) -> string`
  - `chaveMestre(segredo: string, deviceId: string, versao: number) -> string` (32 caracteres base64url)
  - `conferirChave(segredo, deviceId, versao, chave: string) -> boolean` (`crypto.timingSafeEqual`; tamanhos diferentes → false)
  - `contarPendencias(presencas: {dia, person_id}[], historico) -> {dia, sem_equipe}[]` (ordem crescente de dia, só > 0)
  - `agruparPorEmpreiteiraFuncao(pessoas) -> {device_id, obra, empreiteira, funcao, pessoas, minutos, estimada}[]` (funcao nula vira `'Sem função'`; ordem: obra, minutos desc)
  - `agruparPorEquipe(pessoas) -> {device_id, obra, equipe_id, equipe, servico, pessoas, minutos, estimada}[]` (usa `equipe_id`, `equipe`, `servico` já presentes em cada pessoa; ordem: obra, "Sem equipe" por último, minutos desc)
  - `pessoas` = linhas de `montarPainel().pessoas` (têm `device_id, obra, person_id, empreiteira, funcao, minutos, estimada`, e após a Task 3 `equipe_id, equipe, servico`).

- [ ] **Step 1: Write the failing tests** in `server/catraca-equipes.test.js`:

```js
const h = [
  { person_id: 'p1', desde: '2026-12-01', equipe_id: 1 },
  { person_id: 'p1', desde: '2026-12-08', equipe_id: 2 },
  { person_id: 'p2', desde: '2026-12-03', equipe_id: null },
]
test('equipeNoDia pega o maior desde <= dia', () => {
  assert.equal(equipeNoDia(h, 'p1', '2026-11-30'), null)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-01'), 1)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-07'), 1)
  assert.equal(equipeNoDia(h, 'p1', '2026-12-08'), 2)
  assert.equal(equipeNoDia(h, 'p2', '2026-12-05'), null)
})
test('mapaEquipesNoDia ignora equipe nula', () => {
  assert.deepEqual([...mapaEquipesNoDia(h, '2026-12-05')], [['p1', 1]])
})
test('primeira atribuição retroage ao primeiro dia; depois vale do dia olhado', () => {
  assert.equal(desdeDaAtribuicao({ historicoDaPessoa: [], primeiroDia: '2026-11-20', dia: '2026-12-05' }), '2026-11-20')
  assert.equal(desdeDaAtribuicao({ historicoDaPessoa: [{ desde: '2026-11-20' }], primeiroDia: '2026-11-20', dia: '2026-12-03' }), '2026-12-03')
})
test('chave do mestre: estável, muda com versão e obra, confere em tempo constante', () => {
  const k = chaveMestre('segredo', 'dev1', 1)
  assert.equal(k.length, 32)
  assert.match(k, /^[A-Za-z0-9_-]+$/)
  assert.equal(chaveMestre('segredo', 'dev1', 1), k)
  assert.notEqual(chaveMestre('segredo', 'dev1', 2), k)
  assert.notEqual(chaveMestre('segredo', 'dev2', 1), k)
  assert.equal(conferirChave('segredo', 'dev1', 1, k), true)
  assert.equal(conferirChave('segredo', 'dev1', 2, k), false)
  assert.equal(conferirChave('segredo', 'dev1', 1, 'curta'), false)
})
test('contarPendencias conta presenças sem equipe no dia', () => {
  const presencas = [
    { dia: '2026-12-02', person_id: 'p1' }, { dia: '2026-12-02', person_id: 'p3' },
    { dia: '2026-12-05', person_id: 'p1' }, { dia: '2026-12-05', person_id: 'p2' },
  ]
  assert.deepEqual(contarPendencias(presencas, h), [{ dia: '2026-12-02', sem_equipe: 1 }, { dia: '2026-12-05', sem_equipe: 1 }])
})
test('agrupamentos somam pessoas e minutos', () => {
  const ps = [
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 480, estimada: false, equipe_id: 1, equipe: 'Alvenaria', servico: 'Alvenaria' },
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: 'Pedreiro', minutos: 420, estimada: true, equipe_id: null, equipe: 'Sem equipe', servico: null },
    { device_id: 'd', obra: 'Pace', empreiteira: 'PB', funcao: null, minutos: 60, estimada: false, equipe_id: 1, equipe: 'Alvenaria', servico: 'Alvenaria' },
  ]
  assert.deepEqual(agruparPorEmpreiteiraFuncao(ps).map((l) => [l.funcao, l.pessoas, l.minutos, l.estimada]),
    [['Pedreiro', 2, 900, true], ['Sem função', 1, 60, false]])
  assert.deepEqual(agruparPorEquipe(ps).map((l) => [l.equipe, l.pessoas, l.minutos]),
    [['Alvenaria', 2, 540], ['Sem equipe', 1, 420]])
})
```

- [ ] **Step 2: Run** `node --test server/catraca-equipes.test.js` → FAIL (módulo inexistente).
- [ ] **Step 3: Implement** the functions above in `server/catraca-equipes.js`. Datas `AAAA-MM-DD` comparam como string. `chaveMestre` com `createHmac('sha256', segredo).update(\`${deviceId}:${versao}\`).digest('base64url').slice(0, 32)`.
- [ ] **Step 4: Run** `node --test server/catraca-equipes.test.js` → PASS.
- [ ] **Step 5: Commit** `feat(catraca): regras puras das equipes e da chave do mestre`.

### Task 2: Tabelas e repositório das equipes

**Files:**
- Modify: `server/schema.sql` (anexar, depois de `catraca.colaborador`, as três tabelas do spec, seção "Modelo", exatamente como estão)
- Create: `server/catraca-equipes-db.js`
- Modify: `server/catraca-db.integration.test.js` (novos testes no fim; limpar `equipe_membro`, `equipe`, `obra_config` no `DELETE` inicial, nessa ordem, antes das demais)

**Interfaces:**
- Consumes: Task 1 (`equipeNoDia`, `desdeDaAtribuicao`, `contarPendencias`); `query` de `./db.js`; `diaBrasilia`, `intervaloDoDia`.
- Produces (todas `async`):
  - `obraConfig(deviceId) -> {device_id, obra_nome, projeto_id|null, link_versao} | null` (null se a catraca não existe; sem linha em `obra_config` → `projeto_id: null, link_versao: 1`)
  - `ligarProjeto(deviceId, projetoId|null) -> void` (upsert em `obra_config`)
  - `novaVersaoLink(deviceId) -> number` (upsert; incrementa; devolve a nova versão; primeira chamada → 2)
  - `listarEquipes(deviceId, { incluirArquivadas = false } = {}) -> {id, device_id, nome, servico_id, servico_nome, arquivada_em}[]` (ordem por nome)
  - `listarEquipesTodas() -> mesmas colunas, todas as obras, sem arquivadas` (para o painel)
  - `criarEquipe(deviceId, { nome, servicoId = null }) -> {id, ...}` (nome com trim, vazio → erro 400 "Informe o nome da equipe."; `servico_nome` copiado de `servicos` do projeto ligado; serviço que não é do projeto ligado → erro 400)
  - `arquivarEquipe(deviceId, equipeId) -> void` (equipe de outra obra → erro 400)
  - `historico(deviceId|null) -> {device_id, person_id, desde: 'AAAA-MM-DD', equipe_id}[]` (`desde` como texto `to_char(desde,'YYYY-MM-DD')`; null = todas as obras)
  - `atribuir({ deviceId, personId, equipeId|null, dia, por: 'mestre' }) -> { desde: string|null }` — pessoa sem passagem EMPLOYEE nesta catraca → 400 "Pessoa não passou nesta catraca."; equipe de outra obra ou arquivada → 400 "Equipe inválida para esta obra."; `equipeId` nulo sem histórico → `{desde: null}` sem gravar.
  - `pendencias(deviceId, hoje) -> {dia, sem_equipe}[]` (presenças distintas `(dia, person_id)` de EMPLOYEE com `person_id` não nulo, de `hoje − 13` até `hoje`, dia calculado como `((ocorrida_em AT TIME ZONE 'UTC') - interval '3 hours')::date`, UTC−3 fixo como o resto; depois `contarPendencias` com `historico(deviceId)`)
  - `servicosDoProjeto(projetoId|null) -> {id, nome}[]` (`servicos.id_prevision, nome`, ordem `posicao`; null → `[]`)
  - `projetosPrevision() -> {id, nome}[]` (`projetos.id_prevision, nome_projeto`, ordem nome)
  - Erros 400 = `Object.assign(new Error(msg), { status: 400 })`.

- [ ] **Step 1: Write the failing integration tests** (mesma guarda `opcoes` do arquivo; usam a catraca `teste-d1` e a pessoa `teste-pe1` já gravadas pelos testes anteriores, com passagem em 2026-12-02):
  - `obraConfig('teste-d1')` → `{ projeto_id: null, link_versao: 1 }`; `novaVersaoLink` → 2, depois 3; `obraConfig('nao-existe')` → null.
  - `criarEquipe('teste-d1', {nome: ' Alvenaria '})` grava nome `'Alvenaria'`; `criarEquipe(..., {nome: ''})` rejeita com status 400.
  - Primeira `atribuir({deviceId:'teste-d1', personId:'teste-pe1', equipeId: A, dia:'2026-12-05', por:'mestre'})` → `{desde:'2026-12-02'}`.
  - Grava B com `dia '2026-12-10'`, depois C com `dia '2026-12-06'` → `historico('teste-d1')` tem desde `2026-12-02` (A), `2026-12-06` (C), `2026-12-10` (B).
  - `atribuir` com equipe de outra obra (crie uma equipe em `'teste-d2'`) → 400 e histórico inalterado; com `personId 'ninguem'` → 400.
  - Pessoa nova `teste-pe2` (grave uma passagem EMPLOYEE dela em 2026-12-03) com `equipeId: null` → `{desde: null}` e nenhuma linha.
  - `pendencias('teste-d1', '2026-12-05')` → `[{dia:'2026-12-03', sem_equipe:1}]` (pe2 sem equipe; pe1 classificado).
  - `arquivarEquipe` → `listarEquipes` sem ela; `listarEquipes(..., {incluirArquivadas:true})` com ela.
- [ ] **Step 2: Run** com Postgres descartável (ver cabeçalho do arquivo): `CATRACA_TEST_DB=1 PGDATABASE=catraca_teste PGHOST=localhost node --test server/catraca-db.integration.test.js` → FAIL.
- [ ] **Step 3: Implement** `server/catraca-equipes-db.js` e o DDL.
- [ ] **Step 4: Run** o mesmo comando → PASS (todos os testes do arquivo, antigos e novos).
- [ ] **Step 5: Commit** `feat(catraca): tabelas e repositório das equipes`.

### Task 3: Equipes no painel (tabelas por empreiteira × função e por equipe)

**Files:**
- Modify: `server/catraca-painel.js` (`montarPainel`)
- Modify: `server/catraca-painel-db.js` (`carregarDia` exportada; `EM_MEMORIA`)
- Modify: `server/catraca-painel.test.js`
- Modify: `src/components/catraca/catraca-api.ts`, `src/components/catraca/catraca-columns.ts`, `src/CatracaView.tsx` (`ABAS`)

**Interfaces:**
- Consumes: Task 1 (`mapaEquipesNoDia`, `agruparPorEmpreiteiraFuncao`, `agruparPorEquipe`, `SEM_EQUIPE`); Task 2 (`historico(null)`, `listarEquipesTodas()`).
- Produces:
  - `montarPainel({ ..., listaEquipes = [], historico = [] })` — cada linha de `pessoas` ganha `equipe_id: number|null`, `equipe: string` (nome ou `'Sem equipe'`), `servico: string|null`; retorno ganha `empreiteira_funcao` e `equipes` (formas da Task 1). O histórico é filtrado por `device_id` da pessoa antes de `mapaEquipesNoDia` (pessoa é `(device_id, person_id)`).
  - `export async function carregarDia(dia)` — mesmo retorno de hoje mais as novas chaves.
  - `dadosCatraca` aceita `table=empreiteira_funcao` (busca em `empreiteira, funcao, obra`) e `table=equipes` (busca em `equipe, servico, obra`).
  - `TabelaCatraca` ganha `'empreiteira_funcao' | 'equipes'`.

- [ ] **Step 1: Write failing tests** em `server/catraca-painel.test.js`: com uma pessoa de `device 'd1'` classificada (`historico: [{device_id:'d1', person_id:'p1', desde:'2026-12-01', equipe_id:7}]`, `listaEquipes: [{id:7, device_id:'d1', nome:'Alvenaria', servico_nome:'Alvenaria'}]`) e outra sem histórico **e sem cadastro no GD4**: `pessoas` traz `equipe 'Alvenaria'` e `equipe 'Sem equipe'` (esta com `empreiteira 'Sem cadastro no GD4'`); `equipes` tem as duas linhas com "Sem equipe" por último; `empreiteira_funcao` existe. Um histórico de `device 'd2'` com o mesmo `person_id` não classifica a pessoa de `d1`.
- [ ] **Step 2: Run** `node --test server/catraca-painel.test.js` → FAIL.
- [ ] **Step 3: Implement** no servidor (`carregarDia` busca `historico(null)` e `listarEquipesTodas()` em paralelo com o resto).
- [ ] **Step 4: Run** `node --test server/catraca-painel.test.js server/catraca-equipes.test.js` → PASS.
- [ ] **Step 5: Frontend:** em `COLUNAS_CATRACA`, `empreiteira_funcao`: Obra, Empreiteira, Função, Pessoas, Horas úteis (`minutos`); `equipes`: Obra, Equipe, Serviço, Pessoas, Horas úteis; em `pessoas`, coluna `equipe` "Equipe" visível. Em `ABAS`, depois de "Empreiteiras": "Empreiteira × função" (ícone `Layers`) e "Equipes" (ícone `UsersRound`). Run `npm run build` → sem erros de tipo.
- [ ] **Step 6: Commit** `feat(catraca): horas por empreiteira x função e por equipe no painel`.

### Task 4: API do mestre e do link

**Files:**
- Create: `server/catraca-mestre.js`
- Create: `server/catraca-mestre.test.js`
- Modify: `server/index.js` (rotas, junto das `/api/catraca/*`)
- Modify: `.env.example`, `docker-compose.yml`, `docker-compose.coolify.yml` (`EQUIPES_SEGREDO` no app, como as variáveis da catraca)

**Interfaces:**
- Consumes: Task 1 (`chaveMestre`, `conferirChave`, `mapaEquipesNoDia`); Task 2 (todo o repositório); Task 3 (`carregarDia`); `validarDiaPainel`, `diaBrasilia`.
- Produces:
  - `criarMestre({ segredo, repo, carregarDia, agora = () => new Date() })` → `{ validar(deviceId, chave) -> Promise<config>, dia(deviceId, chave, dia) , criarEquipe(deviceId, chave, corpo), atribuir(deviceId, chave, corpo), arquivar(deviceId, chave, equipeId), linkDaObra(deviceId) -> {caminho}, novoLink(deviceId) -> {caminho} }`. Injeção de `repo`/`carregarDia` para teste sem banco.
  - `validar`: segredo vazio → erro 503 (texto das Global Constraints); `repo.obraConfig` null ou `conferirChave` falso → erro 404 "Link inválido.".
  - `dia(...)` devolve:
    ```
    { obra: {device_id, nome}, dia, hoje, fechado,
      pendencias: [{dia, sem_equipe}],
      pessoas: [{person_id, nome, empreiteira, funcao, minutos, estimada, em_andamento, equipe_id}],
      equipes: [{id, nome, servico_id, servico_nome, membros}],   // membros = quantas pessoas da obra têm essa equipe no dia (mapaEquipesNoDia(historico(obra), dia)), vindo ou não
      servicos: [{id, nome}] }
    ```
    `pessoas` = `carregarDia(dia).pessoas` filtradas pelo `device_id`. Dia depois de `hoje` → 400 "Dia no futuro.".
  - `caminho` = `/mestre/${device_id}/${chave}`.
  - Rotas (`rota` existente; `validarDiaPainel` para o dia):
    - `GET  /api/mestre/:device/:chave/dia?dia=`
    - `POST /api/mestre/:device/:chave/equipes` `{nome, servico_id}`
    - `POST /api/mestre/:device/:chave/atribuir` `{person_id, equipe_id, dia}`
    - `POST /api/mestre/:device/:chave/equipes/:id/arquivar`
    - `GET  /api/catraca/obra-config?obra=` → `{ projeto_id, projetos: [{id, nome}], link: caminho|null }` (link null quando sem segredo)
    - `POST /api/catraca/obra-config` `{obra, projeto_id}` → ligar projeto
    - `POST /api/catraca/obra-config/novo-link` `{obra}` → `{link}`

- [ ] **Step 1: Write failing tests** em `server/catraca-mestre.test.js` com `repo` e `carregarDia` falsos em memória: sem segredo → status 503; chave errada → 404 "Link inválido."; chave certa → `dia()` só com pessoas da obra e `pendencias` do repo; `novoLink` muda a versão e a chave antiga passa a dar 404; dia futuro → 400; `atribuir` repassa `por: 'mestre'` e o `dia` validado.
- [ ] **Step 2: Run** `node --test server/catraca-mestre.test.js` → FAIL.
- [ ] **Step 3: Implement** `server/catraca-mestre.js` e as rotas em `server/index.js` (`criarMestre({ segredo: process.env.EQUIPES_SEGREDO, repo: repoEquipes, carregarDia })`).
- [ ] **Step 4: Run** `node --test server/catraca-mestre.test.js` → PASS; `node --test server/` → só a falha antiga e conhecida de `diario-db.integration.test.js` (se o banco de teste estiver ativo).
- [ ] **Step 5:** `.env.example`, logo abaixo de `CATRACA_SENTIDO_INVERTIDO`:
  ```
  # Equipes das catracas: segredo que assina o link do mestre de cada obra (texto longo e aleatório).
  # Trocar este valor invalida TODOS os links de uma vez. Sem ele, a tela do mestre fica desativada.
  EQUIPES_SEGREDO=
  ```
  e `EQUIPES_SEGREDO: ${EQUIPES_SEGREDO:-}` no ambiente do app nos dois compose.
- [ ] **Step 6: Commit** `feat(catraca): API da tela do mestre e do link por obra`.

### Task 5: Tela do mestre (celular)

**Files:**
- Create: `src/components/mestre/MestreView.tsx`, `src/components/mestre/mestre-api.ts`, `src/components/mestre/Mestre.css`
- Modify: `src/main.tsx`

**Interfaces:**
- Consumes: rotas `/api/mestre/...` da Task 4; `fmtHoras` de `src/components/catraca/horas-formato.ts`.
- Produces: `MestreView({ deviceId, chave }: { deviceId: string; chave: string })`; em `main.tsx`, `location.pathname` casando `^/mestre/([^/]+)/([^/]+)$` renderiza só `<MestreView>` (sem `App`, sem `piemonte-theme.css` se ele quebrar o layout de celular — decisão do implementador).

Comportamento (do spec, seção "Tela do mestre"):
- Cabeçalho: nome da obra, dia por extenso curto (`sex 05/12`), `‹` e `›` (› desabilitado em `hoje`), botão "hoje".
- Faixa de aviso quando há pendências: "⚠ N dias com gente sem equipe:" seguido de atalhos `03/12 (2)`; tocar abre o dia.
- Bloco "Sem equipe (n)" primeiro; depois um bloco por equipe com nome, serviço e `membros`; tocar no nome abre/fecha os presentes do dia.
- Linha de pessoa: nome, função · empreiteira, horas (`fmtHoras`, ⚠ se `estimada`). Tocar abre uma lista (folha de baixo) com as equipes ativas + "Tirar da equipe" (se tiver equipe) + "Nova equipe…". Escolher → `POST atribuir` → recarrega o dia.
- "Nova equipe": nome (obrigatório) e serviço (`select` com `servicos`, opcional, "Sem serviço"). Depois de criar, se houver pessoas sem equipe com a mesma empreiteira e função da pessoa que abriu o formulário (ou, aberto pelo botão "+ Nova equipe", do grupo mais numeroso sem equipe), oferecer "Adicionar os N {função} da {empreiteira} sem equipe" → um `POST atribuir` por pessoa.
- Arquivar equipe: dentro do bloco aberto, link "Arquivar equipe" com `confirm()`.
- Erro 404 → tela "Link inválido ou trocado. Peça o link novo." ; 503 → "Equipes desativadas.".
- Layout: fonte base 17 px, alvos de toque ≥ 44 px, funciona a 360 px, sem rolagem horizontal.

- [ ] **Step 1: Implement** os três arquivos e o desvio em `main.tsx`.
- [ ] **Step 2: Run** `npm run build` → sem erros.
- [ ] **Step 3: Verify in the browser** com o app local (`npm run dev` + servidor) apontando para o Postgres de teste com os dados da Task 2 e `EQUIPES_SEGREDO` definido: viewport `mobile` (375×812), abrir `/mestre/teste-d1/<chave>`, classificar uma pessoa, criar equipe, voltar um dia, ver a pendência sumir. Link com chave errada mostra "Link inválido".
- [ ] **Step 4: Commit** `feat(catraca): tela do mestre para classificar equipes no celular`.

### Task 6: Obra no painel — projeto da Prevision e link do mestre; documentação

**Files:**
- Create: `src/components/catraca/CatracaObraConfig.tsx`
- Modify: `src/CatracaView.tsx`, `src/components/catraca/catraca-api.ts`
- Modify: `README.md` (seção "Catracas (Autodoc)"), `AGENTS.md` (parágrafo do schema `catraca`)

**Interfaces:**
- Consumes: rotas `/api/catraca/obra-config*` da Task 4.
- Produces: `CatracaObraConfig({ obra }: { obra: string })`, mostrado em `CatracaView` só quando uma obra está selecionada: `select` "Projeto na Prevision" (com "Não ligado"), link completo do mestre (`location.origin + caminho`) com botões "Copiar" e "Abrir", e "Gerar novo link" com `confirm('O link atual deixa de funcionar. Continuar?')`. Sem segredo: texto "Defina EQUIPES_SEGREDO para ativar o link do mestre.".
- Correções de equipe pelo usuário são feitas abrindo o link do mestre ("Abrir") — o spec deixava mover pelo painel como opcional; esta é a forma sem código extra.

- [ ] **Step 1: Implement** o componente e as chamadas em `catracaApi` (`obraConfig(obra)`, `ligarProjeto(obra, projetoId)`, `novoLink(obra)`).
- [ ] **Step 2: Run** `npm run build` → sem erros; verificar no navegador: selecionar obra, ligar projeto, copiar link, gerar novo e confirmar que o antigo dá "Link inválido".
- [ ] **Step 3: Docs:** README — como funciona a equipe (a pessoa fica até ser movida; primeira classificação retroage), onde pegar o link, `EQUIPES_SEGREDO`. AGENTS.md — o schema `catraca` agora também tem `obra_config`, `equipe`, `equipe_membro`, escritas pela funcionalidade de equipes do app (painel e tela do mestre); a coleta continua dona das demais tabelas.
- [ ] **Step 4: Run** `node --test server/` e `npm run build` → só a falha antiga conhecida do Diário.
- [ ] **Step 5: Commit** `feat(catraca): ligação da obra com a Prevision e link do mestre no painel`.
