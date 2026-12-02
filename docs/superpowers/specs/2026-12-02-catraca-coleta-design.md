# Coleta das catracas (CatracaView / GD4) — design

Data: 2026-12-02 · Status: rascunho para aprovação

## Intenção

A Piemonte tem catracas da Autodoc nas obras (hoje 8 operacionais: Alberi, Amiz, Grand Lodge, Ícaro Casa
Térrea, Pace, Platea, Poty, Qoya). Hoje a única forma de ver quem passou é abrir o CatracaView na mão.

O objetivo final é **montar dashboards próprios e mandar mensagens num grupo de WhatsApp de gestores**:

- **meio da manhã:** resumo de quem entrou em cada obra;
- **fim do dia:** resumo mais completo, com equipes (empreiteira e função) e horas trabalhadas.

Isso se divide em três peças, feitas nesta ordem e desenhadas uma de cada vez:

1. **Coleta** (este documento): trazer os dados das catracas e o cadastro dos colaboradores para o Postgres.
2. Dashboards: aba nova no app. Terá um design próprio.
3. Mensagens: envio para o grupo de WhatsApp por ferramenta não oficial (decisão do usuário: volume muito
   baixo, risco aceito). Terá um design próprio.

Este documento cobre só a peça 1, mas ela precisa guardar tudo o que as peças 2 e 3 vão precisar.

## Objetivos

- Guardar cada passagem de cada catraca operacional, sem duplicar e sem perder registros.
- Guardar um retrato diário de cada catraca: online/offline, disponibilidade, entradas, saídas e bloqueios.
- Guardar as pessoas cadastradas em cada catraca (bloqueado, foto, status de sincronização).
- Guardar o cadastro dos colaboradores do GD4 (empreiteira e função), ligado às passagens pelo código do
  colaborador.
- Rodar sozinha, várias vezes ao dia, a tempo dos dois resumos e de um fechamento noturno.
- Fazer login sozinha, sem ninguém copiar token na mão.

## Não objetivos

- Dashboards, mensagens, cálculo de horas trabalhadas, cruzamento com Prevision/Diário/Mega (peças 2 e 3).
- Escrever qualquer coisa no Autodoc, no GD4 ou nas catracas. A coleta é **somente leitura**.
- Exportação por e-mail do GD4 (o botão "Exportar" manda a planilha por e-mail; não serve para robô).

## Antiobjetivos (falha mesmo que "funcione")

- Senha, tokens ou cookies aparecendo em log, em coluna do banco ou em mensagem de erro gravada.
- Guardar CPF ou outro documento pessoal. Para o objetivo basta nome, código, empreiteira e função.
- Derrubar a sessão do usuário enquanto ele usa o Autodoc (o robô usa a conta dele; ver "Conta usada",
  abaixo).
- Martelar as APIs da Autodoc (a coleta é pequena: algumas dezenas de requisições por execução).

## O que foi descoberto (base técnica)

Tudo abaixo foi observado em 2026-12-02 no navegador do usuário, logado, e lendo o JavaScript público das
páginas. **É API interna, sem documentação; pode mudar sem aviso.**

### Login do Autodoc (serviço `sso.autodoc.com.br`)

- `POST https://sso.autodoc.com.br/v1/auth` com JSON de credenciais (`username` = e-mail, `password`)
  → `{ data: { accessToken, idToken, refreshToken, expiresIn, tokenType } }`. Por trás é AWS Cognito.
- `POST https://sso.autodoc.com.br/v1/retrieve-new-token` com `{ refreshToken }` → novos `accessToken`/
  `idToken` (o `refreshToken` continua o mesmo).
- O front grava os três como cookies no domínio `.autodoc.com.br` (`accessToken` e `idToken` por 1 dia,
  `refreshToken` por 30 dias). É assim que o GD4 reconhece o usuário.
- Erros vêm em `response.data.error.type` (ex.: `NotAuthorizedException`, `FirstAccessException` — senha
  temporária que precisa ser trocada). Não há etapa de código por e-mail/SMS no fluxo de login.
- Empresas com SSO corporativo (ADFS) usam outro caminho; a Piemonte usa e-mail e senha.

### Entrada no CatracaView (via GD4)

- No GD4, "Controle de acesso → Painel catraca 2.0" aponta para
  `https://gd4.autodoc.com.br/dashboard/empresa/controle-de-acesso/painel-catraca-2/acessar`.
- Esse endereço gera um token de uso único e redireciona para
  `https://catracaview-client.autodoc.com.br/?tokenRedirect=<token>`.
- O CatracaView faz `POST https://workforce-ng-api.autodoc.com.br/v1/auth/redirect` com `{ token }`, que
  devolve um cookie de sessão (`idToken`, HttpOnly, domínio `workforce-ng-api`) válido por ~9 horas.
- Com esse cookie, o link direto `#/catracas` funciona sem passar de novo pelo GD4.

### API das catracas (`https://workforce-ng-api.autodoc.com.br/v1`)

Respostas JSON; quando vêm embrulhadas em `{ result: ... }`, o conteúdo útil é `result`.

- `GET /devices?page=1&page_size=200&only_operational=true` → `{ data: [...] }`. Campos por catraca:
  `device_id` (uuid), `device_project_id`, `patrimony`, `mac_address`, `ip_address`, `type` (1 Portaria,
  2 Refeitório, 3 Alojamento), `project_id`, `project_name`, `customer_id`, `customer_name`, `is_online`,
  `device_status`, `last_seen_at`, `availability_pct`, `entered_today`, `exited_today`, `blocked_today`,
  `outside_business_hours`, `city`, `uf`. (Sem parâmetros, `/devices` responde 400.)
- `GET /devices/{id}/access-logs?page=N&page_size=50[&from=...&to=...]` →
  `{ data, total, page, page_size }`. Campos: `id` (uuid, único), `project_id`, `device_id`, `log_id`,
  `entity_id`, `person_type` (`EMPLOYEE`/`USER`/`VISITOR`), `person_id` (uuid), `person_name`, `event`
  (7 = passagem, 6 = bloqueio, pelo observado), `portal_id`, `direction` (`entrada`/`saida`/`bloqueio`),
  `created_at` (UTC).
  - **`page_size` máximo é 50**; acima disso a API volta para 20 em silêncio.
  - **Sem `from`/`to` a API devolve só o dia corrente.**
  - `from`/`to` precisam estar em UTC com `Z` (`2026-12-01T03:00:00Z`); sem fuso → erro 400.
  - Histórico observado na catraca testada começa em 2026-11-24 (retenção da API desconhecida).
- `GET /devices/{id}/persons?page=N&page_size=...` → `{ data, summary, total, page, page_size }`. Campos:
  `person_id`, `name`, `person_device_id`, `person_type` (1 Colaborador, 2 Usuário, 3 Visitante),
  `employee_id`, `is_blocked`, `has_photo`, `status`, `registration_synced_at`, `registration_attempts`,
  `registration_last_attempt_at`, `photo_synced_at`, `photo_attempts`, `photo_last_attempt_at`.
- `GET /devices/{id}/availability` → disponibilidade hora a hora (`hourly[]` com `label`, `count`,
  `online_count`, `offline_count`, ...) e `availability_pct`.

### Cadastro de colaboradores no GD4

- Página HTML (renderizada no servidor):
  `https://gd4.autodoc.com.br/dashboard/empresa/colaborador/listar?has_search=1&filtrar=1[&obra[]=...]`.
- 100 linhas por página, com paginação por links. Colunas: Colaborador (nome + CPF mascarado), Responsável
  (**empreiteira**), Status do colaborador, Ativo/Inativo, Função (ex.: "Pedreiro - 715210", texto + CBO),
  Facial cadastrada, Obras vinculadas, Processo trabalhista, Registro, Localidade.
- Cada linha tem link `.../colaborador/form/<id>`. **Esse `<id>` é o mesmo `employee_id` da catraca**
  (confirmado com um colaborador real). É a chave que liga passagem → pessoa → empreiteira/função.
- Com o filtro das 9 obras da Piemonte foram 942 colaboradores (~10 páginas).

## Abordagens consideradas

**A. Tudo por HTTP, dentro do serviço `app` (Node) — escolhida.** Login por `sso.autodoc.com.br`, entrada
no CatracaView pelo `/acessar` do GD4, chamadas JSON à API das catracas e leitura do HTML da lista do GD4.
Leve, roda no mesmo processo e no mesmo molde do sincronizador do Diário, fácil de testar com respostas
simuladas. Quebra se a Autodoc mudar o login ou as telas — risco que a B também tem.

**B. Navegador automatizado (Chrome) para o login, HTTP para o resto.** Aguenta mudança de protocolo por
trás de uma tela igual, mas exige Chrome no container (pesado, como o `mega`) e quebra igual se a tela
mudar. Fica como plano B caso a A esbarre em algo que só um navegador resolva.

**Descartadas:** planilha exportada por e-mail (lenta e frágil); copiar o `refreshToken` à mão todo mês
(depende de alguém lembrar).

O usuário escolheu a **A** ("se possível"). A investigação acima indica que é possível.

## Desenho

### Onde vive

- Dentro do serviço `app`, no molde do Diário de Obra (`server/diario-*.js`): cliente HTTP injetável,
  funções puras de mapeamento/parsing, orquestração com `client` e `repo` injetados, repositório no banco,
  agendamento em `server/index.js` com `node-cron`, script manual em `scripts/` (`npm run sync:catraca`).
- Schema próprio **`catraca`**, de dono exclusivo da coleta (mesma regra de `public`, `mega` e `diario`;
  registrar em `AGENTS.md`). DDL em `server/schema.sql`, como o `diario`.

### Fluxo de uma execução

1. **Autenticação** no `sso.autodoc.com.br`, logando o mínimo possível (ver "Conta usada"): se o processo
   já tem um `refreshToken` em memória, renova com `POST /v1/retrieve-new-token`; só faz login com
   `AUTODOC_USUARIO`/`AUTODOC_SENHA` quando não há token ou a renovação falha.
2. **Entrada no GD4/CatracaView:** com os tokens como cookies de `.autodoc.com.br`, chamar o `/acessar` do
   GD4 seguindo os redirecionamentos (guardando cookies que o GD4 devolver) até achar o `tokenRedirect`;
   então `POST /auth/redirect` na `workforce-ng-api` e guardar o cookie de sessão.
3. **Catracas:** `GET /devices` (operacionais). Gravar/atualizar o cadastro de cada catraca e o retrato
   do dia.
4. **Passagens:** para cada catraca, buscar de **00:00 de ontem até agora, no horário de Brasília**
   (convertido para UTC), paginando de 50 em 50 até cobrir o `total`. Gravar com upsert pelo `id` da API.
   Pegar sempre "ontem + hoje" cobre execuções que falharam e saídas registradas tarde, sem lógica de
   "última carga".
5. **Pessoas cadastradas** em cada catraca: todas as páginas; upsert por (catraca, pessoa).
6. **Colaboradores do GD4:** todas as páginas da lista; upsert pelo `employee_id`.
7. Registrar a carga (status `ok` / `parcial` / `erro`, contagens, erros).

**Período manual (recuperação e carga inicial)** — *decisão do design*: o script `npm run sync:catraca`
aceita um período opcional (`--de AAAA-MM-DD --ate AAAA-MM-DD`, dias de Brasília) e, nesse caso, o passo 4
usa esse período em vez de "ontem + hoje". Serve para:
- a **primeira execução real**, que traz todo o histórico que a API ainda tiver (a partir de 2026-11-01,
  com folga; o observado começa em 2026-11-24);
- recuperar dias perdidos se a coleta ficar parada mais de um dia.
Para não pesar, o período é percorrido **um dia por vez**, com uma pausa curta entre requisições (ex.:
200 ms). O agendamento automático continua só com "ontem + hoje".

Falha numa catraca não interrompe as outras (vira erro na carga, status `parcial`), como no Diário. Falha
no login ou na entrada no CatracaView é fatal (status `erro`). Uma trava em memória impede duas execuções
ao mesmo tempo.

### Quando roda

- Duas execuções por dia, no horário de Brasília (*decisão do usuário, 2026-12-02*): **09:30** (antes do
  resumo da manhã) e **17:30** (antes do resumo do fim do dia). Não há coleta noturna: as saídas
  registradas depois das 17:30 entram na coleta das 09:30 do dia seguinte, porque a janela é sempre
  "ontem + hoje". Consequência: o resumo do fim do dia não vê quem sai depois das 17:30; o dado do dia
  anterior só fica completo no banco depois das 09:30.
- Variável `CRON_SCHEDULE_CATRACA`, padrão `30 9,17 * * *`, agendada com
  `timezone: 'America/Sao_Paulo'` no `node-cron` (o container não define `TZ`; o Diário agenda no horário
  do container, aqui o fuso tem que ser explícito porque os horários dependem dos resumos).
- Só agenda se `AUTODOC_USUARIO` e `AUTODOC_SENHA` existirem (como o Diário com `TOKEN_DIARIO`).
- Os horários exatos dos resumos serão decididos na peça 3; se mudarem, muda só a variável.

### Tabelas (schema `catraca`)

Nomes de colunas em português, como no `diario`. `atualizado_em`/`coletado_em` = `now()` na gravação.

- **`carga`**: `id`, `iniciada_em`, `finalizada_em`, `status` (`executando`/`ok`/`parcial`/`erro`),
  `catracas`, `passagens_novas`, `pessoas`, `colaboradores`, `erros` (jsonb, sem segredos).
- **`catraca`** (PK `device_id`): `device_project_id`, `patrimonio`, `mac`, `ip`, `tipo`, `project_id`,
  `obra_nome`, `customer_id`, `customer_nome`, `cidade`, `uf`, `atualizado_em`, `raw` (jsonb do item da
  API).
- **`catraca_dia`** (PK `device_id`, `data`): `online`, `device_status`, `ultimo_contato_em`,
  `disponibilidade_pct`, `fora_horario`, `entradas_api`, `saidas_api`, `bloqueios_api`, `coletado_em`.
  Uma linha por catraca por dia, sobrescrita a cada execução — fica o estado da última coleta do dia.
  `data` = dia de Brasília da execução.
  *Decisão do design:* não se sabe se o "hoje" da API vira à meia-noite de Brasília ou UTC (21:00 de
  Brasília). Por isso **entradas, saídas e bloqueios do dia, para dashboards e resumos, são sempre
  calculados a partir de `passagem`**, agrupando por dia de Brasília. Os contadores da API ficam só como
  referência (`*_api`).
- **`passagem`** (PK `id` uuid da API): `device_id`, `project_id`, `log_id`, `entity_id`, `person_id`,
  `pessoa_nome`, `pessoa_tipo`, `evento`, `portal_id`, `sentido`, `ocorrida_em` (timestamptz),
  `coletado_em`, `raw`. Índices em (`device_id`, `ocorrida_em`) e (`person_id`, `ocorrida_em`).
- **`pessoa_catraca`** (PK `device_id`, `person_id`): `nome`, `tipo`, `employee_id`, `person_device_id`,
  `bloqueado`, `tem_foto`, `status`, campos de sincronização (`registro_sincronizado_em`,
  `registro_tentativas`, `foto_sincronizada_em`, `foto_tentativas`), `atualizado_em`.
- **`colaborador`** (PK `employee_id`): `nome`, `empreiteira`, `funcao` (texto sem o CBO), `cbo`,
  `status`, `ativo` (boolean), `facial` (boolean), `obras_vinculadas` (texto como aparece), `registro`,
  `atualizado_em`. **Sem CPF.**

A ligação para os resumos fica: `passagem.person_id` → `pessoa_catraca.employee_id` →
`colaborador.employee_id` (empreiteira, função).

Nada é apagado: quem sai do GD4 ou da catraca simplesmente para de ser atualizado (`atualizado_em`
antigo). Se precisar, marcamos removidos depois.

### Variáveis de ambiente (novas, em `.env.example`)

- `AUTODOC_USUARIO`, `AUTODOC_SENHA` — a conta do Autodoc usada pelo robô (abaixo).
- `CRON_SCHEDULE_CATRACA` — padrão `30 9,17 * * *`.

### Conta usada

*Decisão do usuário (2026-12-02):* o robô usa **a conta do próprio usuário** no Autodoc, não um usuário de
serviço. Consequências no desenho:

- **Logar o mínimo possível.** Não se sabe se um login novo derruba a sessão aberta no navegador do
  usuário (no Mega isso acontece). Por isso o processo do `app` guarda os tokens **só em memória** (variável
  do módulo, nunca em banco, arquivo ou log — `AGENTS.md` proíbe credencial em coluna do banco) e, nas
  execuções seguintes, renova pelo `refreshToken` (vale 30 dias) em vez de logar. Na prática, um login a
  cada reinício do container ou a cada 30 dias. A renovação de token não abre sessão nova.
- O script manual (`npm run sync:catraca`) roda em outro processo, então **sempre loga**. Usar fora do
  horário em que o usuário está no Autodoc, ou aceitando ter que entrar de novo.
- **Troca de senha do usuário quebra a coleta** até o `.env` ser atualizado (o próximo login falha com erro
  claro na carga). Avisar disso no `.env.example`.
- Tudo o que o robô faz aparece no Autodoc como feito pelo usuário (são só leituras).
- O robô enxerga exatamente as obras e catracas que o usuário enxerga.
- Se a primeira execução mostrar que o login derruba a sessão do navegador, ou se a conta passar a ter
  verificação por código, a saída é criar um usuário de serviço e trocar só as duas variáveis.

Senha nunca em código, log ou banco.

### Testes

No padrão do Diário (`node --test`, sem rede):

- cliente: login, renovação pelo `refreshToken` guardado em memória (e volta ao login quando a renovação
  falha), caminho `/acessar` → `tokenRedirect` → `/auth/redirect`, paginação,
  tratamento de erro — com `fetchImpl` simulado;
- mapeamento puro dos JSONs da API para as linhas das tabelas;
- parser do HTML do GD4 com uma página de exemplo **fictícia** (nomes e CPFs inventados), cobrindo
  paginação e a extração do `employee_id` do link;
- janela de datas "ontem 00:00 BRT → agora" em UTC, inclusive na virada do dia, e o período manual
  dividido em dias;
- orquestração com `client`/`repo` falsos: falha numa catraca vira `parcial`, falha no login vira `erro`,
  trava contra execução dupla;
- SQL opcional contra Postgres descartável, no mesmo esquema do `DIARIO_TEST_DB`.

### Primeira execução real

Só com o usuário avisado e de acordo, via `npm run sync:catraca -- --de 2026-11-01 --ate <hoje>`,
acompanhando os logs. Conferir:
- **sessão do navegador:** com o Autodoc aberto no navegador do usuário antes da execução, ver se ele
  continua logado depois do login do robô (decide se a conta pessoal pode continuar sendo usada);
- no banco, durante o horário de obra: contagem de passagens do dia de uma catraca bate com
  "Entradas/Saídas hoje" do CatracaView; número de catracas e de colaboradores bate com o que o usuário
  enxerga no CatracaView e na lista do GD4.

## Riscos

- **API interna e não documentada:** a Autodoc pode mudar login, endpoints ou HTML sem aviso. Mitigação: a
  carga registra o erro e o status; a primeira semana deve ser acompanhada pela tabela `carga`.
- **Senha expirada/troca obrigatória** (`FirstAccessException`): a coleta para até alguém entrar no Autodoc
  e trocar a senha. Deve aparecer como erro claro na carga.
- **Retenção da API desconhecida:** se a coleta parar por dias, pode não dar para recuperar o passado.
- **Termos de uso:** é acesso automatizado a um sistema contratado, com a conta da própria empresa, só
  leitura. Vale perguntar à Autodoc se oferecem um token oficial; se oferecerem, troca-se só o login.

## Deixado para quem for construir

- Formato exato do corpo do `POST /v1/auth` (o front envia o objeto de credenciais do formulário; confirmar
  campos além de `username`/`password` na primeira chamada real).
- Quais cookies o GD4 exige além dos três tokens e quantos redirecionamentos há até o `tokenRedirect`.
- Nome do parâmetro de paginação da lista do GD4 e se ela deve ir sem filtro de obra (preferência: sem
  filtro, todos os colaboradores da conta; se ficar grande demais, filtrar pelas obras com catraca).
- Se `/availability` hora a hora vale guardar (não é necessário para os resumos; ficou de fora do desenho).
- Estrutura interna dos arquivos, seguindo o molde `server/diario-*.js`.
