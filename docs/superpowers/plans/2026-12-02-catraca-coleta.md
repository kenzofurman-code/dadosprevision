# Coleta das catracas (CatracaView/GD4) — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coletar, duas vezes por dia, as catracas, passagens, pessoas cadastradas nas catracas e colaboradores do GD4 para um schema `catraca` no Postgres, logando no Autodoc sozinha por HTTP.

**Architecture:** Mesmo molde do Diário de Obra (`server/diario-*.js`). Um cliente HTTP com fetch injetável cuida de login, renovação do token (guardado só em memória), entrada no CatracaView pelo GD4 e cookies. Funções puras mapeiam JSON e HTML para linhas. Uma orquestração recebe `client` e `repo` injetados. O repositório grava com `montarUpsert`. O cron fica em `server/index.js` e há um script manual em `scripts/`.

**Tech Stack:** Node 24 (ESM, `fetch` nativo, `node --test`), `pg`, `node-cron` 4. Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-02-catraca-coleta-design.md`

## Global Constraints

- Somente leitura no Autodoc/GD4/catracas: só `GET`, além dos `POST` de login, renovação e `/auth/redirect`.
- Senha, tokens e cookies nunca aparecem em log, em mensagem de erro, em `carga.erros` ou em qualquer coluna (`raw` inclusive). Tokens ficam só em memória do processo.
- Sem CPF: o parser do GD4 descarta o CPF mascarado; nenhuma coluna de documento.
- Schema `catraca` é de dono exclusivo desta coleta. Não escreve em `public`, `mega` nem `diario`.
- Nomes de colunas, funções e mensagens em português, como no `diario`.
- Brasília = UTC−3 fixo (sem horário de verão). `from`/`to` da API sempre em UTC com `Z`.
- `page_size` das passagens = 50 (máximo da API).
- Variáveis de ambiente: `AUTODOC_USUARIO`, `AUTODOC_SENHA`, `CRON_SCHEDULE_CATRACA` (padrão `30 9,17 * * *`, agendado com `timezone: 'America/Sao_Paulo'`). Só agenda se usuário e senha existirem.
- Período manual: `npm run sync:catraca -- --de AAAA-MM-DD --ate AAAA-MM-DD`, um dia por vez, pausa de 200 ms entre requisições.
- **Nunca rodar contra o Autodoc real durante a implementação.** A primeira execução real é feita com o usuário, fora deste plano.
- Bases: `https://sso.autodoc.com.br/v1`, `https://gd4.autodoc.com.br`, `https://workforce-ng-api.autodoc.com.br/v1`.

## Review Focus

1. **Renovação recusada** (refreshToken expirado ou revogado): o cliente faz um único login e segue em frente. Se o login também falhar, o erro diz o `error.type` (ex.: `FirstAccessException`) sem a senha. → teste na Task 2.
2. **GD4 devolve a página de login em vez do `tokenRedirect`** (sessão recusada): erro claro "GD4 não aceitou a sessão", sem laço infinito de redirecionamentos (máximo 10). → teste na Task 2.
3. **Passagem sem `person_id`** (bloqueio de pessoa não cadastrada ou visitante): é gravada mesmo assim, com `person_id` nulo. → teste na Task 3.
4. **Execução entre 21:00 e 23:59 de Brasília** (já é "amanhã" em UTC): "ontem" e "hoje" seguem o dia de Brasília. → teste na Task 3.
5. **Paginação que não fecha** (`total` mudando no meio, ou página vazia antes do `total`): para na primeira página vazia, com teto de 1000 páginas. → teste na Task 5.

---

## Preparação (antes da Task 1)

- Trabalhar numa worktree nova a partir de `main`, branch `feat/catraca-coleta` (a checkout principal está em `fix/mega-robustez` com alterações do usuário que não podem ir junto).
- O spec e este plano estão sem commit na checkout principal. Copiar os dois para a worktree e fazer commit: `docs(catraca): design e plano da coleta`.

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `server/catraca-janela.js` | Datas: dia de Brasília, janela "ontem + hoje", período manual dividido em dias |
| `server/catraca-map.js` | JSON da API → linhas (`catraca`, `catraca_dia`, `passagem`, `pessoa_catraca`); listas de colunas |
| `server/catraca-gd4.js` | HTML da lista de colaboradores do GD4 → linhas `colaborador` + link da próxima página |
| `server/catraca-client.js` | HTTP: login/renovação, cookies, GD4 `/acessar` → `/auth/redirect`, `getApi`, `getGd4Html` |
| `server/catraca-sync.js` | Orquestração e trava contra execução dupla |
| `server/catraca-db.js` | `repoCatraca` (cargas e upserts) |
| `server/schema.sql` | DDL do schema `catraca` (append) |
| `scripts/sync-catraca-local.mjs` | Script manual com `--de/--ate` |
| `server/fixtures/gd4-colaboradores.html` | Página GD4 **fictícia** para teste |

---

### Task 1: Fixture fictícia do GD4 e parser

**Files:**
- Create: `server/fixtures/gd4-colaboradores.html`, `server/catraca-gd4.js`
- Test: `server/catraca-gd4.test.js`

**Interfaces:**
- Produces: `parsearListaColaboradores(html: string) -> { colaboradores: Colaborador[], proxima: string | null }`, em que `Colaborador = { employee_id: number, nome, empreiteira, funcao, cbo, status, ativo: boolean, facial: boolean, obras_vinculadas, registro }`. Campos sem valor ficam `null`. `proxima` é o `href` do link de próxima página, como está no HTML (relativo ou absoluto, com entidades `&amp;` decodificadas).
- Produces: `COLUNAS_COLABORADOR` (array, na ordem acima).

- [ ] **Step 1: Montar a fixture a partir da estrutura real, sem dados reais.** No Chrome do usuário (logado no GD4), abrir a lista `.../colaborador/listar?has_search=1&filtrar=1`. Copiar o `outerHTML` da tabela de resultados e do bloco de paginação. Trocar **todos** os nomes, CPFs, registros e empreiteiras por valores inventados, mantendo tags, classes e formato dos textos. Deixar 3 linhas:
  - uma completa, com função `Pedreiro - 715210`, Ativo, Facial "Sim";
  - uma Inativa e sem facial;
  - uma com função sem CBO e registro vazio.
  
  Incluir um link de próxima página. Antes de salvar, conferir com `grep -E '[0-9]{3}\.[0-9]{3}'` que nenhum CPF real ficou.
- [ ] **Step 2: Escrever os testes que falham.**
  - `extrai as três linhas com employee_id do link colaborador/form/<id>`: os `employee_id` batem com os ids da fixture.
  - `separa função e CBO`: `funcao: 'Pedreiro', cbo: '715210'`; na linha sem CBO, `cbo: null`.
  - `converte Ativo/Inativo e facial em boolean`.
  - `não guarda CPF`: `JSON.stringify(resultado)` não casa com `/\d{3}\.\d{3}|\*\*\*/`.
  - `devolve o link da próxima página` e `última página devolve proxima null` (fixture sem o link, gerada no teste com `html.replace`).
  - `HTML sem tabela devolve lista vazia` (ex.: página de login).
- [ ] **Step 3: Rodar** `node --test server/catraca-gd4.test.js`. Esperado: FAIL (módulo inexistente).
- [ ] **Step 4: Implementar `parsearListaColaboradores`.** Usar regex sobre `<tr>`/`<td>`, sem dependência nova. Remover tags e decodificar `&amp; &lt; &gt; &quot; &#39; &nbsp;` e entidades numéricas. A coluna Colaborador traz nome + CPF: guardar só o nome. A função usa `/^(.*?)\s*-\s*(\d{4,6})$/`.
- [ ] **Step 5: Rodar** de novo. Esperado: PASS.
- [ ] **Step 6: Commit** `feat(catraca): parser da lista de colaboradores do GD4`.

### Task 2: Cliente HTTP do Autodoc

**Files:**
- Create: `server/catraca-client.js`
- Test: `server/catraca-client.test.js`

**Interfaces:**
- Produces: `criarClienteCatraca({ usuario, senha, fetchImpl = fetch, dormir, pausaMs = 0, timeoutMs = 60000 }) -> { entrar(): Promise<void>, getApi(caminho: string): Promise<any>, getGd4Html(caminhoOuUrl: string): Promise<string> }`.
  - Sem usuário ou senha: lança `AUTODOC_USUARIO/AUTODOC_SENHA não configurados.`
  - `entrar()` autentica e abre a sessão do CatracaView. Chamar uma vez no início de cada execução.
  - `getApi` devolve o JSON desembrulhado (`json.result ?? json`).
  - `pausaMs` faz `dormir(pausaMs)` antes de cada requisição; o script manual usa 200.
- O estado (tokens, cookies) vive no closure do cliente: **quem guarda o cliente entre execuções guarda o token**.

**Comportamento de `entrar()`:**
1. **Autenticação:**
   - Se já existe `refreshToken` → `POST {sso}/retrieve-new-token` com `{ refreshToken }`.
   - Se não existe, ou a renovação responde não-2xx → `POST {sso}/auth` com `{ username, password }`.
   - Tokens lidos de `json.data`. Na renovação, o `refreshToken` anterior é mantido se não vier um novo.
   - Login não-2xx → `Error('Login no Autodoc recusado: <error.type ou status>')`.
2. **Entrada no GD4:**
   - `GET {gd4}/dashboard/empresa/controle-de-acesso/painel-catraca-2/acessar` com `redirect: 'manual'`, mandando `Cookie: accessToken=…; idToken=…; refreshToken=…` mais o que o GD4 já devolveu.
   - Seguir `Location` (resolvido com `new URL(loc, atual)`), acumulando `Set-Cookie` por host (`res.headers.getSetCookie()`; guardar só `nome=valor`), até um `Location` com `tokenRedirect=`.
   - Mais de 10 saltos, ou resposta 200 sem `tokenRedirect` → `Error('GD4 não aceitou a sessão (sem tokenRedirect).')`.
3. **Sessão do CatracaView:**
   - `POST {workforce}/auth/redirect` com `{ token }` e guardar o cookie devolvido.
   - Não-2xx → `Error('CatracaView recusou o token de entrada: <status>')`.
- `getApi` manda os cookies do `workforce-ng-api`. `getGd4Html` manda os cookies do GD4 e os tokens.
- Erro HTTP → `Error('<serviço> respondeu <status> em <caminho sem query>')`.
- Timeout → `Error('<serviço> não respondeu em <caminho>')`.

- [ ] **Step 1: Escrever os testes que falham**, com um `fetchImpl` falso que responde por URL e registra as chamadas, no estilo de `diario-client.test.js`:
  - `primeira entrada faz login, segue o GD4 e abre a sessão`: chama `/v1/auth`, depois `/acessar`, depois o `Location` intermediário (2 saltos), depois `/v1/auth/redirect` com o token tirado do `tokenRedirect`. Depois, `getApi('/devices?…')` manda o cookie devolvido pelo `/auth/redirect`.
  - `segunda entrada renova pelo refreshToken sem logar` (Review Focus 1): na segunda `entrar()` não há chamada a `/v1/auth`, só a `/v1/retrieve-new-token` com o refreshToken da primeira.
  - `renovação recusada cai para um único login` (Review Focus 1).
  - `login recusado vira erro com o tipo, sem a senha`: resposta 400 com `{ data: { error: { type: 'FirstAccessException' } } }`; a mensagem casa com `/FirstAccessException/` e não com a senha `segredo-123`.
  - `GD4 sem tokenRedirect vira erro claro` (Review Focus 2): GD4 responde 302 → `/login` → 200 HTML; mensagem casa com `/GD4 não aceitou/`.
  - `laço de redirecionamento para depois de 10 saltos` (Review Focus 2).
  - `getApi desembrulha result`.
  - `erros HTTP e timeout não vazam tokens nem cookies`: a mensagem não contém o valor de nenhum token falso.
  - `pausaMs dorme antes de cada requisição`.
- [ ] **Step 2: Rodar** `node --test server/catraca-client.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar `criarClienteCatraca`** conforme o comportamento acima.
- [ ] **Step 4: Rodar** de novo. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(catraca): cliente HTTP do Autodoc com renovação de token em memória`.

### Task 3: Janela de datas e mapeamento da API

**Files:**
- Create: `server/catraca-janela.js`, `server/catraca-map.js`
- Test: `server/catraca-janela.test.js`, `server/catraca-map.test.js`

**Interfaces:**
- Produces (`catraca-janela.js`):
  - `diaBrasilia(agora: Date) -> 'AAAA-MM-DD'`
  - `janelaPadrao(agora: Date) -> [{ from, to }]`: um único intervalo, de 00:00 de ontem em Brasília até `agora`, ambos ISO UTC com `Z`, sem milissegundos.
  - `janelasDoPeriodo(de: 'AAAA-MM-DD', ate: 'AAAA-MM-DD', agora: Date) -> [{ from, to }]`: um intervalo por dia, `from = <dia>T03:00:00Z` e `to = <dia+1>T03:00:00Z`, com o último `to` limitado a `agora`. Lança erro se `de > ate` ou se a data for inválida.
- Produces (`catraca-map.js`):
  - `COLUNAS_CATRACA`, `COLUNAS_CATRACA_DIA`, `COLUNAS_PASSAGEM`, `COLUNAS_PESSOA` (nomes exatos das colunas do spec, seção "Tabelas").
  - `mapearCatraca(item) -> linha` (`raw` = item).
  - `mapearCatracaDia(item, data) -> linha`.
  - `mapearPassagem(item) -> linha` (`raw` = item; `pessoa_tipo` = `person_type`; `evento` = `event`; `sentido` = `direction`; `ocorrida_em` = `created_at`).
  - `mapearPessoa(deviceId, item) -> linha`.

- [ ] **Step 1: Escrever os testes que falham.**
  - `diaBrasilia(new Date('2026-12-03T01:30:00Z')) === '2026-12-02'` (Review Focus 4).
  - `janelaPadrao(new Date('2026-12-02T12:00:00Z'))` → `[{ from: '2026-12-01T03:00:00Z', to: '2026-12-02T12:00:00Z' }]`.
  - `janelaPadrao(new Date('2026-12-03T01:30:00Z'))` → `from: '2026-12-01T03:00:00Z'` (Review Focus 4).
  - `janelasDoPeriodo('2026-11-30', '2026-12-02', new Date('2026-12-02T15:00:00Z'))` → 3 intervalos; o último termina em `'2026-12-02T15:00:00Z'`; atravessa a virada de mês.
  - `janelasDoPeriodo` com `de > ate` ou com `'2026-13-01'` lança erro.
  - `mapearPassagem` de um item com todos os campos da API (valores do spec) produz as colunas esperadas.
  - `mapearPassagem` com `person_id: null` mantém `person_id: null` (Review Focus 3).
  - `mapearCatracaDia` leva `entered_today` → `entradas_api` etc.
  - `mapearPessoa` leva `is_blocked` → `bloqueado`, `registration_synced_at` → `registro_sincronizado_em`.
- [ ] **Step 2: Rodar** `node --test server/catraca-janela.test.js server/catraca-map.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar** as funções. Só aritmética de UTC com deslocamento fixo de 3 h (sem `Intl` nem `TZ`).
- [ ] **Step 4: Rodar** de novo. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(catraca): janela de datas de Brasília e mapeamento da API`.

### Task 4: Schema `catraca` e repositório

**Files:**
- Modify: `server/schema.sql` (append, depois do bloco `diario`)
- Create: `server/catraca-db.js`
- Test: `server/catraca-db.integration.test.js`

**Interfaces:**
- Consumes: as listas `COLUNAS_*` (Tasks 1 e 3) e `montarUpsert` de `server/diario-consulta.js`. Para chave composta, passar a chave como `'device_id, data'` ou `'device_id, person_id'`; o `SET` reatribuir a própria chave é inofensivo.
- Produces: `repoCatraca` com:
  - `iniciarCarga() -> id`
  - `finalizarCarga(id, { status, catracas, passagens_novas, pessoas, colaboradores, erros })`
  - `salvarCatraca(linha)`
  - `salvarCatracaDia(linha)`
  - `salvarPassagens(linhas[]) -> número de novas`
  - `salvarPessoas(linhas[])`
  - `salvarColaboradores(linhas[])`

**DDL:**
- `CREATE SCHEMA IF NOT EXISTS catraca` e as seis tabelas do spec, com os nomes de coluna exatos.
- Tipos:
  - `carga.id SERIAL`, `status TEXT DEFAULT 'executando'`, contadores `INTEGER DEFAULT 0`, `erros JSONB DEFAULT '[]'`;
  - `device_id`, `person_id`, `id` da passagem: `TEXT`;
  - `employee_id`: `BIGINT`;
  - datas: `TIMESTAMPTZ`;
  - `catraca_dia.data`: `DATE`;
  - `raw`: `JSONB`.
- Índices em `passagem (device_id, ocorrida_em)` e `passagem (person_id, ocorrida_em)`.
- Sem FKs entre tabelas: passagens podem chegar antes da pessoa, e o GD4 pode não ter o colaborador.

**Gravação:**
- `salvarPassagens` grava em lote numa transação. Conta as novas com `RETURNING (xmax = 0) AS novo`.
- `atualizado_em` e `coletado_em` recebem `now()` via `extras`.

- [ ] **Step 1: Escrever o teste de integração que falha**, com a mesma guarda de `diario-db.integration.test.js`, mas usando `CATRACA_TEST_DB=1` (`PGDATABASE` com "teste", host local, sem `DATABASE_URL`):
  - `grava carga, catraca, dia, passagens, pessoas e colaboradores`.
  - `regravar a mesma passagem não duplica e conta zero novas`.
  - `catraca_dia é sobrescrita no mesmo dia`.
  - `passagem com person_id nulo grava`.
- [ ] **Step 2: Rodar** com o Postgres descartável (`CATRACA_TEST_DB=1 PGDATABASE=dados_teste node --test server/catraca-db.integration.test.js`). Esperado: FAIL. Sem banco disponível, o teste é pulado: registrar isso no relatório da task.
- [ ] **Step 3: Escrever o DDL e `repoCatraca`.**
- [ ] **Step 4: Rodar** de novo. Esperado: PASS (ou pulado, explicitamente). Rodar também `npm run test:server`. Esperado: tudo verde.
- [ ] **Step 5: Commit** `feat(catraca): schema catraca e repositório`.

### Task 5: Orquestração

**Files:**
- Create: `server/catraca-sync.js`
- Test: `server/catraca-sync.test.js`

**Interfaces:**
- Consumes: `client` da Task 2, `repoCatraca` da Task 4, maps das Tasks 1 e 3.
- Produces:
  - `sincronizarCatraca({ client, repo, log = () => {}, agora = () => new Date(), periodo = null }) -> { status, catracas, passagens_novas, pessoas, colaboradores, erros }`. `periodo = { de, ate }` troca a janela padrão por `janelasDoPeriodo`.
  - `executarSincronizacaoCatraca(deps)`: devolve `{ ignorado: true }` se já houver uma execução neste processo.

**Fluxo** (igual ao spec, "Fluxo de uma execução"):
1. `await client.entrar()`: falha → status `erro`.
2. `getApi('/devices?page=1&page_size=200&only_operational=true')`, lista em `.data`: falha → `erro`.
3. Para cada catraca, num `try` próprio (falha → erro `{ catraca: patrimonio, erro }`, segue):
   1. `salvarCatraca` e `salvarCatracaDia(diaBrasilia(agora()))`;
   2. para cada janela, paginar `/devices/{id}/access-logs?page=N&page_size=50&from=…&to=…` e gravar cada página com `salvarPassagens`;
   3. paginar `/devices/{id}/persons?page=N&page_size=50` e gravar com `salvarPessoas`.
4. GD4: começar em `/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1` e seguir `proxima` até `null`, gravando cada página. Falha → erro `{ etapa: 'colaboradores', erro }`, sem ser fatal.
5. `finalizarCarga`: status `erro` se houve fatal; `parcial` se há erros; senão `ok`.

**Paginação** (helper interno): parar quando a página vier vazia, ou quando `page * page_size >= total`. Teto de 1000 páginas; ao atingir → erro na carga. O GD4 tem o mesmo teto, e um `proxima` repetido também para.

- [ ] **Step 1: Escrever os testes que falham**, com `client` e `repo` falsos no estilo de `diario-sync.test.js`:
  - `carga completa grava tudo e fica ok`.
  - `falha no entrar vira erro e não chama a API`.
  - `falha numa catraca vira parcial e as outras seguem`.
  - `falha no GD4 vira parcial e as catracas ficam gravadas`.
  - `pagina passagens até cobrir o total` (total 120 → páginas 1, 2, 3).
  - `para na página vazia antes do total` (Review Focus 5).
  - `teto de páginas vira erro` (Review Focus 5).
  - `período manual consulta um intervalo por dia`.
  - `execução dupla é ignorada`.
  - `erros gravados não contêm segredos`: o client falso lança erro com mensagem limpa; conferir que `erros` só tem as chaves `catraca`/`etapa`/`erro`.
- [ ] **Step 2: Rodar** `node --test server/catraca-sync.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** de novo e `npm run test:server`. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(catraca): orquestração da coleta`.

### Task 6: Agendamento, script manual, configuração e documentação

**Files:**
- Modify: `server/index.js` (imports perto da linha 37; bloco novo logo depois do bloco do Diário, ~linha 442)
- Create: `scripts/sync-catraca-local.mjs`
- Modify: `package.json` (`"sync:catraca": "node scripts/sync-catraca-local.mjs"`), `.env.example` (depois do bloco do Diário), `AGENTS.md` (seção "Cuidados")
- Test: `scripts/sync-catraca-local.test.js` (só a leitura de argumentos)

**Interfaces:**
- Consumes: `criarClienteCatraca`, `executarSincronizacaoCatraca`, `repoCatraca`.
- Produces: `lerPeriodo(argv: string[]) -> { de, ate } | null`, exportada pelo script. Regras:
  - `--de` sem `--ate` → `ate` = hoje em Brasília;
  - `--ate` sem `--de` → erro;
  - formato fora de `AAAA-MM-DD` → erro.
  - O script só executa a carga quando rodado direto (`import.meta.url === pathToFileURL(process.argv[1]).href`).

**`server/index.js`:**
- Mesma forma do bloco do Diário, com uma diferença: **o cliente é criado uma vez, fora do callback do cron**, para o `refreshToken` sobreviver entre execuções.
- `cron.schedule(schedule, fn, { timezone: 'America/Sao_Paulo' })`.
- Log de resultado: `status`, `passagens_novas`, `colaboradores`, número de erros.
- Sem usuário/senha: log `AUTODOC_USUARIO/AUTODOC_SENHA não definidos: coleta das catracas desativada.`
- Agenda inválida: `warn`, como no Diário.

**Script manual:**
- Mesmo formato de `scripts/sync-diario-local.mjs`, com `pausaMs: 200` quando houver período.
- Imprime o resumo com até 10 erros.
- Termina com `exit 1` se o status for `erro`.

**`.env.example`:** variáveis vazias, mais o padrão `CRON_SCHEDULE_CATRACA=30 9,17 * * *`. Comentários dizendo que:
- é a conta do usuário no Autodoc;
- trocar a senha lá exige atualizar o `.env`;
- o script manual sempre faz login.

**`AGENTS.md`:** um parágrafo no molde do parágrafo do Diário:
- o schema `catraca` é de dono exclusivo de `server/catraca-sync.js`;
- a coleta é somente leitura, numa API interna que pode mudar;
- a conta é a do usuário, e não se roda contra o Autodoc real sem combinar com ele;
- os testes de SQL usam `CATRACA_TEST_DB=1`.

- [ ] **Step 1: Escrever os testes de `lerPeriodo` que falham:**
  - sem argumentos → `null`;
  - `--de 2026-11-01 --ate 2026-12-02` → objeto;
  - só `--ate` → lança erro;
  - `--de 01/11/2026` → lança erro.
- [ ] **Step 2: Rodar** `node --test scripts/sync-catraca-local.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar** o script, o bloco do cron, o `package.json`, o `.env.example` e o `AGENTS.md`.
- [ ] **Step 4: Verificar:**
  - `node --test scripts/sync-catraca-local.test.js` e `npm run test:server` → PASS;
  - `npm run lint` → sem erros novos;
  - `node -e "import('./server/catraca-sync.js')"` → sem erro de import;
  - sem `AUTODOC_*` no ambiente, subir o servidor contra o Postgres local (se houver) e ver o log de "coleta das catracas desativada". **Não definir credenciais reais.**
- [ ] **Step 5: Commit** `feat(catraca): agendamento 09:30/17:30, script manual e documentação`.

---

## Fora deste plano (com o usuário)

- **Primeira execução real** (spec, "Primeira execução real"):
  1. Aplicar o schema.
  2. Preencher `.env`.
  3. Com o Autodoc aberto no navegador do usuário, rodar `npm run sync:catraca -- --de 2026-11-01 --ate <hoje>`.
  4. Conferir se a sessão dele caiu.
  5. Comparar as contagens com o CatracaView e o GD4.
- Ajustes que só a chamada real revela: campos extras do `POST /v1/auth`, cookies exigidos pelo GD4, formato real do HTML (se a fixture divergir).
