# Painel "Dados catracas" — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova tela "Dados catracas" com cartões por obra e tabelas do dia (pessoas e horas úteis, empreiteiras, passagens, catracas), lendo o schema `catraca`.

**Architecture:** O cálculo de horas fica numa função pura (`catraca-horas.js`), que o futuro resumo do WhatsApp vai reutilizar. Uma camada pura de agregação (`catraca-painel.js`) monta cartões e linhas a partir das passagens do dia. O repositório (`catraca-painel-db.js`) carrega o dia do Postgres e expõe duas rotas no padrão `rota()` do Diário. No front, `CatracaView.tsx` segue o molde do `DiarioView.tsx`.

**Tech Stack:** Node 24 ESM + Express 5 + `pg` (servidor, `node --test`); React 19 + TypeScript + Vite (tela); `lucide-react`. Sem dependências novas.

**Spec:** `docs/superpowers/specs/2026-12-02-catraca-painel-design.md`

## Global Constraints

- Somente leitura no schema `catraca`; nada escreve em `public`, `diario` ou `mega`.
- Brasília = UTC−3 fixo. O dia D vai de `D T03:00:00Z` (inclusive) a `D+1 T03:00:00Z` (exclusivo).
- Horas: soma dos pares entrada→saída. Desconta 1h num par que começa **antes de 11:00** e termina **depois de 14:00** (horários de Brasília). A saída não registrada fecha às **15:00** com estimativa. Bloqueios ficam fora.
- **Dia "fechado para estimativa"**: dia anterior a hoje, ou dia de hoje cuja última coleta terminou às **17:00 ou depois** (Brasília). Fora disso, uma entrada aberta fica "em andamento".
- Contagens, horas, média e empreiteiras: **só `pessoa_tipo = 'EMPLOYEE'`**. `USER`/`VISITOR` contam à parte no cartão e aparecem só na aba Passagens.
- "Pessoas que entraram" conta pessoas distintas, não passagens.
- Pessoa sem vínculo com colaborador aparece com empreiteira **`Sem cadastro no GD4`**.
- Média de horas = minutos totais ÷ colaboradores com pelo menos um par no dia.
- Rótulos e mensagens em português. Sem CPF.
- Branch `feat/catraca-painel`, criada a partir de `feat/catraca-coleta` (PR #27), com PR própria apontando para `feat/catraca-coleta`.

## Review Focus

1. **Dia sem passagens, ou dia passado sem linha em `catraca_dia`:** o cartão aparece com zeros e `online: null` ("sem dado do dia"), sem quebrar. → teste na Task 2.
2. **Passagem de pessoa sem `pessoa_catraca`/`colaborador`:** a pessoa aparece com o nome da passagem e a empreiteira `Sem cadastro no GD4`. → teste na Task 2.
3. **Hoje sem nenhuma coleta concluída** (`ultimaColeta = null`): o dia não está fechado, e a entrada aberta fica "em andamento" com 0 min. → teste na Task 1.
4. **Passagem às 21:30 de Brasília** (00:30Z do dia seguinte): pertence ao dia de Brasília, tanto no SQL quanto no cálculo. → testes nas Tasks 1 e 3.
5. **Parâmetro `dia` inválido** (`2026-02-30`, `abc`) dá 400. Vazio vira hoje em Brasília. Dia futuro devolve vazio, sem erro. → teste na Task 3.

---

## Preparação

- Na worktree `.claude/worktrees/catraca-coleta`, criar a branch `feat/catraca-painel` a partir de `feat/catraca-coleta` e fazer commit do spec e deste plano: `docs(catraca): design e plano do painel`.

---

### Task 1: Cálculo de horas úteis

**Files:**
- Create: `server/catraca-horas.js`
- Test: `server/catraca-horas.test.js`

**Interfaces:**
- Produces:
  - `diaFechado(dia: 'AAAA-MM-DD', { hoje: 'AAAA-MM-DD', ultimaColeta: Date|string|null }) -> boolean`.
  - `calcularJornadas(passagens, { dia, fechado: boolean, ultimaColeta: Date|string|null }) -> Jornada[]`. Cada passagem é `{ device_id, person_id, sentido, ocorrida_em }` (ISO string ou Date). A função **não filtra tipo**, quem chama filtra. Agrupa por `device_id + person_id`.
  - `Jornada = { device_id, person_id, minutos: number, pares: number, primeira_entrada: string|null, ultima_saida: string|null, estimada: boolean, incompleta: boolean, em_andamento: boolean }`. Datas em ISO UTC, `minutos` inteiro e arredondado.

**Algoritmo (por pessoa):**
1. Ordenar por `ocorrida_em` e manter só `entrada`/`saida`.
2. Juntar sequências: entradas seguidas ficam com a primeira; saídas seguidas ficam com a última.
3. Saída sem entrada aberta → `incompleta = true` e ignorar.
4. Cada entrada→saída vira um par.
5. Entrada aberta no fim:
   - `fechado` → fecha às `dia 15:00 BRT`, com `estimada = true`; se a entrada for ≥ 15:00, o par vale 0;
   - não `fechado` → fecha em `ultimaColeta` se ela for posterior à entrada, senão vale 0, com `em_andamento = true`.
6. Para cada par, minutos = fim − início, menos 60 se início < 11:00 BRT e fim > 14:00 BRT, com mínimo 0.
7. `pares` conta os pares, inclusive os fechados por estimativa ou em andamento.

- [ ] **Step 1: Escrever os testes que falham.** Helper `p(sentido, 'HH:MM')` para o dia `2026-12-01` (BRT → `2026-12-01T(HH+3):MMZ`). Cada teste confere `minutos`, além das flags indicadas:
  - `dois pares com almoço registrado = 9h`: 7:00→12:00, 13:00→17:00 → 540; `pares: 2`.
  - `um par atravessando o almoço desconta 1h`: 7:00→17:00 → 540.
  - `ida rápida de manhã e volta à tarde`: 8:00→8:20, 14:00→17:00 → 200.
  - `7h às 14h sem almoço não desconta`: 7:00→14:00 → 420.
  - `saída não registrada fecha às 15:00 com estimativa`: 7:00→12:00, 13:00→(nada), `fechado: true` → 420; `estimada: true`.
  - `par estimado atravessando o almoço também desconta`: 7:00→(nada), `fechado: true` → 420; `estimada`.
  - `entrada após 15:00 sem saída vale 0`: 16:00 → 0; `estimada`.
  - `entradas repetidas ficam com a primeira`: entrada 7:00, entrada 7:01, saída 12:00 → 299.
  - `saídas repetidas ficam com a última`: entrada 7:00, saída 11:00, saída 11:05 → 245.
  - `saída sem entrada é ignorada e marca incompleta`: saída 7:00, entrada 8:00, saída 12:00 → 240; `incompleta`.
  - `bloqueio não entra na conta`: entrada 7:00, bloqueio 9:00, saída 10:00 → 180.
  - `dia aberto conta até a última coleta e marca em andamento`: entrada 7:00, `fechado: false`, `ultimaColeta` 09:30 BRT → 150; `em_andamento: true`; `estimada: false`.
  - `dia aberto sem coleta conta 0` (Review Focus 3): `ultimaColeta: null` → 0; `em_andamento`.
  - `passagem às 21:30 de Brasília é tratada no horário de Brasília` (Review Focus 4): entrada 20:00, saída 21:30 (`2026-12-02T00:30Z`) → 90.
  - `agrupa por catraca e pessoa`: duas pessoas, duas jornadas, ordem estável por `device_id`, `person_id`.
  - `primeira_entrada e ultima_saida em ISO`.
  - `diaFechado`:
    - dia anterior a hoje → true;
    - hoje com coleta 17:30 BRT → true;
    - hoje com coleta 09:30 BRT → false;
    - hoje com `null` → false;
    - hoje com coleta do dia anterior às 17:30 → false.
- [ ] **Step 2: Rodar** `node --test server/catraca-horas.test.js`. Esperado: FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** `diaFechado` e `calcularJornadas` em `server/catraca-horas.js`, conforme o algoritmo acima.
- [ ] **Step 4: Rodar** de novo. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(catraca): cálculo de horas úteis por pessoa`.

### Task 2: Agregação do painel (cartões e linhas)

**Files:**
- Create: `server/catraca-painel.js`
- Test: `server/catraca-painel.test.js`

**Interfaces:**
- Consumes: `calcularJornadas` e `diaFechado` (Task 1).
- Produces: `montarPainel({ dia, hoje, ultimaColeta, catracas, passagens, pessoas }) -> { fechado, cartoes, pessoas, empreiteiras, catracas }`.
- Entradas:
  - `catracas: [{ device_id, obra_nome, patrimonio, online: boolean|null, ultimo_contato_em, disponibilidade_pct }]`. Valores `null` quando não houver `catraca_dia` naquele dia.
  - `passagens: [{ id, device_id, person_id, pessoa_nome, pessoa_tipo, sentido, ocorrida_em }]`.
  - `pessoas: [{ device_id, person_id, nome, empreiteira, funcao }]`, vindas de `pessoa_catraca` com `colaborador`; empreiteira e função podem ser `null`.
- Saídas:
  - `cartoes[]`, um por catraca, ordenados por `obra_nome`: `{ device_id, obra, patrimonio, online, ultimo_contato_em, colaboradores, na_obra_agora: number|null, estimadas, minutos_total, media_minutos: number|null, top_empreiteiras: [{ empreiteira, pessoas, minutos }], visitantes, usuarios }`.
    - `na_obra_agora` só existe quando `!fechado`, contando as jornadas com `em_andamento`.
    - `top_empreiteiras` traz até 3, ordenadas por pessoas e depois por minutos, de forma decrescente.
  - `pessoas[]`: `{ device_id, obra, person_id, nome, empreiteira, funcao, primeira_entrada, ultima_saida, pares, minutos, estimada, incompleta, em_andamento }`, ordenadas por obra e nome.
  - `empreiteiras[]`: `{ device_id, obra, empreiteira, pessoas, minutos, estimada }`, ordenadas por obra e minutos decrescentes. `estimada` é true se alguém daquela empreiteira tiver hora estimada.
  - `catracas[]`: a entrada `catracas`, com `obra` = `obra_nome`.
- **Regras:**
  - Só `EMPLOYEE` vai para as jornadas.
  - `colaboradores` = EMPLOYEE distintos com pelo menos uma `entrada` no dia.
  - `visitantes`/`usuarios` = `VISITOR`/`USER` distintos com pelo menos uma entrada.
  - O nome vem de `pessoa_nome` da passagem; se faltar, de `pessoas[].nome`.
  - A empreiteira vem de `pessoas[].empreiteira`; se faltar, `'Sem cadastro no GD4'`.

- [ ] **Step 1: Escrever os testes que falham:**
  - `cartão conta colaboradores distintos e horas`: duas pessoas EMPLOYEE na catraca d1 (9h e 3h20) mais uma passagem repetida → `colaboradores: 2`, `minutos_total: 740`, `media_minutos: 370`.
  - `visitantes e usuários contam à parte e ficam fora das horas`: um VISITOR e um USER com entrada → `visitantes: 1`, `usuarios: 1`, `colaboradores` inalterado, e nenhum dos dois em `pessoas[]`.
  - `top 3 empreiteiras por pessoas`: quatro empreiteiras com 3, 2, 2 e 1 pessoas → as três primeiras na ordem certa; o empate de 2 é desfeito por minutos.
  - `pessoa sem cadastro vira Sem cadastro no GD4 com nome da passagem` (Review Focus 2).
  - `catraca sem passagens e sem dado do dia aparece zerada` (Review Focus 1): `colaboradores: 0`, `minutos_total: 0`, `media_minutos: null`, `online: null`, `top_empreiteiras: []`.
  - `dia aberto mostra na_obra_agora; dia fechado mostra estimadas e na_obra_agora null`.
  - `empreiteiras soma minutos e marca estimada`.
  - `cartões ordenados por obra`.
- [ ] **Step 2: Rodar** `node --test server/catraca-painel.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar `montarPainel`.**
- [ ] **Step 4: Rodar** de novo. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(catraca): agregação do painel por obra e empreiteira`.

### Task 3: Consultas e rotas do painel

**Files:**
- Create: `server/catraca-painel-db.js`
- Modify: `server/index.js` (imports perto das importações de `catraca-*`; rotas logo depois das rotas `/api/diario/*`, ~linha 450)
- Test: `server/catraca-painel-db.test.js` (puro); estender `server/catraca-db.integration.test.js` (com `CATRACA_TEST_DB`)

**Interfaces:**
- Consumes: `montarPainel` (Task 2); `query` de `server/db.js`; `diaBrasilia` de `server/catraca-janela.js`.
- Produces (puras, exportadas e testadas sem banco):
  - `validarDiaPainel(valor: unknown, agora = new Date()) -> 'AAAA-MM-DD'`. Vazio → hoje em Brasília. Formato ou data inválida → erro com `status: 400` e mensagem `Parâmetro dia inválido (use AAAA-MM-DD).`
  - `intervaloDoDia(dia) -> [inicioISO, fimISO]`: `[D T03:00:00Z, D+1 T03:00:00Z]`.
  - `montarConsultaPassagens({ dia, obra, search, page, pageSize }) -> { contagem: {sql, params}, dados: {sql, params} }`.
    - Filtro: `ocorrida_em >= $1 AND ocorrida_em < $2`, e `device_id = $n` se houver `obra`.
    - Busca: `LOWER(pessoa_nome|sentido|pessoa_tipo) LIKE`.
    - Junta `catraca.catraca` para trazer `obra_nome`.
    - Ordem: `ocorrida_em DESC, id`.
    - `pageSize` entre 1 e 200, com 50 por padrão.
  - `paginarEmMemoria(linhas, { search, campos: string[], page, pageSize }) -> { records, total, page, pageSize, hasMore }`.
- Produces (banco):
  - `resumoCatraca(dia) -> { dia, fechado, ultimaCarga, cartoes }`.
  - `dadosCatraca(tabela, { dia, obra, search, page, pageSize }) -> { records, total, page, pageSize, hasMore }`, com `tabela ∈ 'pessoas' | 'empreiteiras' | 'passagens' | 'catracas'`. Outra tabela → erro 400 `Tabela de catracas desconhecida: <x>`.
  - `ultimaCarga` = `{ id, iniciada_em, finalizada_em, status, passagens_novas }` da carga mais recente; `ultimaColeta` = `finalizada_em` da carga mais recente com status `ok`/`parcial`.
  - `obra` nas tabelas em memória filtra por `device_id`.
- **Carga do dia:** uma função interna que roda 4 consultas: catracas com `LEFT JOIN catraca_dia` no dia; passagens do intervalo; pessoas e colaboradores dos `person_id` do dia; última carga e última coleta. Depois chama `montarPainel`.
- **Rotas:**
  - `GET /api/catraca/resumo?dia=` → `{ ok, resumo }`.
  - `GET /api/catraca/data?table=&dia=&obra=&search=&page=&limit=` → `{ ok, ...pagina }`. Sem `table` → 400.

- [ ] **Step 1: Escrever os testes puros que falham** (`server/catraca-painel-db.test.js`):
  - `validarDiaPainel aceita data válida e usa hoje de Brasília quando vazio` (com `agora = 2026-12-03T01:30Z`, vazio → `'2026-12-02'`).
  - `validarDiaPainel rejeita formato e data inexistente com status 400` (Review Focus 5).
  - `intervaloDoDia cobre 21:30 de Brasília` (Review Focus 4): `intervaloDoDia('2026-12-01')` → `['2026-12-01T03:00:00Z', '2026-12-02T03:00:00Z']`.
  - `montarConsultaPassagens filtra intervalo, obra e busca por parâmetro`: os `params` contêm o intervalo, o device e `%fulano%`; o SQL não contém o termo buscado.
  - `montarConsultaPassagens limita pageSize a 200`.
  - `paginarEmMemoria busca sem acento e sem caixa nos campos e pagina`: `'jose'` encontra `'José'`; `hasMore` está correto.
- [ ] **Step 2: Rodar** `node --test server/catraca-painel-db.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar `server/catraca-painel-db.js`** e as duas rotas em `server/index.js`.
- [ ] **Step 4: Estender o teste de integração** (`catraca-db.integration.test.js`, pulado sem `CATRACA_TEST_DB`) com o caso `resumoCatraca e dadosCatraca leem o dia gravado`, usando as passagens já gravadas pelo teste: 1 cartão; `pessoas` com o colaborador e a empreiteira `Emp`; `dadosCatraca('xyz')` rejeita com 400.
- [ ] **Step 5: Rodar** `npm run test:server` e `node --check server/index.js`. Esperado: tudo verde (integração pulada sem banco) e sintaxe ok.
- [ ] **Step 6: Commit** `feat(catraca): consultas e rotas do painel`.

### Task 4: Tela "Dados catracas"

**Files:**
- Create:
  - `src/components/catraca/catraca-api.ts`
  - `src/components/catraca/catraca-columns.ts`
  - `src/components/catraca/CatracaCartoes.tsx`
  - `src/CatracaView.tsx`
- Modify: `src/App.tsx`:
  - tipo `DataView` (~linha 66): `| 'dados_catraca'`;
  - mapa `columns` (~linha 614): `dados_catraca: []`;
  - `lastDataView` (~1037), `isTelaExterna` (~3392), `activeTab` (~3400), `changeView` (~3419) e o `className` do botão de dados (~3548): tratar `'dados_catraca'` como `'dados_diario'`;
  - botão depois de "Dados Diário" (~3570): ícone `ScanLine`, texto `Dados catracas`;
  - renderização (~3937): `activeView === 'dados_catraca' ? <CatracaView />`.

**Interfaces:**
- Consumes: as rotas da Task 3 e os formatos de `src/components/diario/formatos.ts` (`fmtInteiro`, `fmtData`, `hoje`, `somarDias`).
- Produces:
  - `catracaApi.resumo(dia: string): Promise<ResumoCatraca>`.
  - `catracaApi.dados(tabela: TabelaCatraca, p: { dia, obra, page, limit, search }): Promise<PaginaCatraca>`.
  - Tipos TS espelhando as saídas das Tasks 2 e 3.
  - `fmtHoras(minutos) -> 'H h MM'` (ex.: `540` → `9h00`, `200` → `3h20`; `null` → `-`).
  - `COLUNAS_CATRACA: Record<TabelaCatraca, MegaColumnDef[]>`.

**Comportamento:**
- **Topo:**
  - seletor de dia com ‹ › e um campo `type="date"`, com hoje como padrão;
  - texto "Última coleta: dd/mm HH:MM", com ✓ se o status for `ok` e ⚠️ se for `parcial` ou `erro`;
  - botão de recarregar.
- **`CatracaCartoes`**, um cartão por obra:
  - nome da obra; selo online, offline ou "sem dado do dia";
  - colaboradores que entraram;
  - "na obra agora: N" (dia aberto) ou "⚠️ N com saída estimada" (dia fechado, só se N > 0);
  - horas totais e média (`fmtHoras`);
  - top 3 empreiteiras com pessoas e horas;
  - "+N visitantes · M usuários" quando houver.
  - Clicar seleciona a obra (filtro `obra` = `device_id`); clicar de novo limpa. O cartão selecionado fica destacado.
- **Abas:** `Pessoas do dia` (padrão), `Por empreiteira`, `Passagens`, `Catracas`.
  - Busca, paginação (50) e `MegaColumnModal`, no mesmo esquema do `DiarioView` (colunas salvas em `localStorage` com chave própria `catraca-colunas-<tabela>`).
  - ⚠️ aparece na célula de horas quando `estimada` ou `incompleta`; "em andamento" aparece quando `em_andamento`.
- **Exportar CSV** da aba atual com o filtro atual: busca todas as páginas (`limit=200`, até `hasMore=false`) e baixa `catracas-<tabela>-<dia>.csv`, com separador `;` e BOM UTF-8.
- **Estados:**
  - carregando;
  - erro (mensagem da API);
  - sem catracas → "Nenhuma catraca coletada ainda. A coleta roda às 09:30 e 17:30."

- [ ] **Step 1: Escrever o teste de `fmtHoras` que falha.** O front não tem runner de testes, então a função vai para `src/components/catraca/horas-formato.js`, um JS puro com `.d.ts` ao lado, testado por `server/catraca-horas-formato.test.js`, que importa `../src/components/catraca/horas-formato.js`. Casos:
  - `540` → `'9h00'`;
  - `200` → `'3h20'`;
  - `5` → `'0h05'`;
  - `null` → `'-'`.
- [ ] **Step 2: Rodar** `node --test server/catraca-horas-formato.test.js`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `horas-formato.js` (+ `.d.ts`), `catraca-api.ts`, `catraca-columns.ts`, `CatracaCartoes.tsx`, `CatracaView.tsx` e as mudanças no `App.tsx`. Estilo: reaproveitar `MegaView.css`/`Diario.css`; classes novas só para os cartões, num `src/components/catraca/Catraca.css`.
- [ ] **Step 4: Verificar:**
  - `node --test server/catraca-horas-formato.test.js` → PASS;
  - `npm run build` → sem erro de TypeScript nem de build;
  - `npm run lint` → sem avisos novos nos arquivos `catraca`;
  - **visual:** com `npm run dev` e o servidor parado, abrir a tela no navegador do app e ver o estado de erro sem quebrar. Sem Postgres local, os dados reais só podem ser vistos depois do deploy; registrar isso.
- [ ] **Step 5: Commit** `feat(catraca): tela Dados catracas com cartões por obra e tabelas`.

---

## Fora deste plano

- Deploy (PR #27 e esta) e primeira carga com `--de 2026-11-01` no servidor.
- Resumos do WhatsApp (peça 3), que vão reutilizar `calcularJornadas` e `montarPainel`.
- Comparação com o efetivo do Diário de Obra.
