# Dados Prevision

Painel React/Vite com backend Node.js/Express, sincronização da API Prevision e persistência em PostgreSQL. A arquitetura principal é autônoma e executada com Docker Compose em uma VPS.

## Arquitetura principal

- `app`: compila o frontend, serve a SPA e expõe `GET /api/projects`, `GET /api/data` e `POST /api/sync-prevision`.
- `postgres`: mantém projetos, cronograma, medições, restrições e dados analíticos.
- `node-cron`: sincroniza automaticamente conforme `CRON_SYNC_SCHEDULE`.
- `mega` (pasta `mega/`): robô Python que extrai relatórios do Mega ERP (Suprimentos) por OCR sobre a tela transmitida e carrega no schema `mega` do mesmo Postgres, numa rotina noturna agendada por `CRON_SCHEDULE_MEGA`. Ver `mega/deploy/DEPLOY_VPS.md`.
- volume `pgdata`: preserva o banco entre recriações dos containers.

O schema é aplicado na inicialização e pode ser executado novamente. As entidades filhas usam a chave composta `(projeto_id, id_prevision)`, pois IDs da Prevision podem se repetir entre projetos.
O PostgreSQL fica acessível somente pela rede interna do Compose; nenhuma porta do banco é publicada na VPS.

## Execução com Docker

1. Copie as variáveis de ambiente e substitua senhas e credenciais:

```bash
cp .env.example .env
```

Variáveis obrigatórias:

```env
POSTGRES_DB=dadosprevision
POSTGRES_USER=postgres
POSTGRES_PASSWORD=uma_senha_forte
PREVISION_API_KEY=sua_chave_graphql
PREVISION_REST_TOKEN=seu_jwt_rest_opcional
CRON_SYNC_SCHEDULE=0 6,18 * * *
```

`POSTGRES_PASSWORD` é obrigatória: o Compose recusa a configuração quando ela está vazia ou ausente.

2. Construa e inicie a aplicação:

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f app
```

O painel fica disponível em `http://localhost:3000`. O endpoint `GET /api/health` permite verificar o servidor.

## Sincronização

O botão **Sincronizar Prevision** chama `POST /api/sync-prevision`. Sem `projectId`, todos os projetos são atualizados; com um ID, apenas o projeto solicitado é atualizado.

```bash
curl -X POST http://localhost:3000/api/sync-prevision \
  -H "Content-Type: application/json" \
  -d '{"projectId":"123"}'
```

`PREVISION_API_KEY` consulta GraphQL. `PREVISION_REST_TOKEN` é opcional e complementa atividades com o relatório REST de cronograma. Falhas por projeto são registradas nos logs e retornadas em `totals.failures` quando outras obras conseguem concluir.

## Desenvolvimento e validação

```bash
npm ci
npm run lint
npm run build
node --check server/index.js
node --check server/sync.js
node --check server/normalizers.js
docker compose config
```

Para executar o servidor Node fora do Docker, disponibilize um PostgreSQL, configure `DATABASE_URL`, rode `npm run build` e depois `npm start`.

## Deploy na VPS

Consulte [deploy.md](deploy.md) para instalação, atualização, proxy Nginx, HTTPS e backup do volume PostgreSQL. Para o serviço `mega`, consulte [mega/deploy/DEPLOY_VPS.md](mega/deploy/DEPLOY_VPS.md).

## Firebase e Vercel (legado)

Os arquivos em `api/`, os utilitários Firebase e os scripts `sync:*` permanecem para compatibilidade com a implantação anterior. Eles usam Firestore, `FIREBASE_SERVICE_ACCOUNT_BASE64` e funções da Vercel, mas não fazem parte do caminho principal Docker/PostgreSQL. Novas implantações devem usar a stack da VPS descrita acima.

## Diário de Obra

O app sincroniza os diários de obra (RDO) da API do App Diário de Obra para o schema `diario` do Postgres.
Requer `TOKEN_DIARIO` no `.env` (gerado no sistema do Diário em Cadastros > Empresa > Gerar token).
A sincronização roda pelo cron do servidor (`CRON_SCHEDULE_DIARIO`, padrão 21:00) e é incremental: baixa só o que é novo ou mudou.
Primeira carga (~20 min por causa do limite de 150 req/min): `docker compose exec app node scripts/sync-diario-local.mjs`
ou, no desenvolvimento, `npm run sync:diario`. A aba **Dados Diário** consulta o banco; os indicadores estão na Gestão à Vista.

## Catracas (Autodoc)

O app coleta as catracas da Autodoc (CatracaView/GD4) para o schema `catraca` do Postgres, só lendo.
Requer `AUTODOC_USUARIO`/`AUTODOC_SENHA` no ambiente: é a conta do usuário no Autodoc. Uma senha com `#` vai entre aspas simples no `.env`.
A coleta roda pelo cron do servidor (`CRON_SCHEDULE_CATRACA`, padrão 09:30 e 17:30 de Brasília) e busca sempre ontem e hoje.
Primeira carga, com o histórico que a API ainda guarda (cerca de 2,5 min):
`docker compose exec app node scripts/sync-catraca-local.mjs --de 2026-11-01`
Catracas instaladas com entrada e saída trocadas são corrigidas na leitura por `CATRACA_SENTIDO_INVERTIDO` (veja `.env.example`).
Design: `docs/superpowers/specs/2026-12-02-catraca-coleta-design.md` e `...-catraca-painel-design.md`.

### Equipes e tela do mestre

Cada obra tem um link do mestre, que abre no celular uma tela para colocar as pessoas que passaram na catraca nos serviços (macroetapas) do projeto da Prevision ligado à obra: o mestre marca uma ou várias pessoas e toca no serviço. Em paisagem, pessoas à esquerda e serviços à direita; no topo ficam os serviços cuja data cobre o dia. Quem não entra num serviço da EAP (apoio, limpeza) vai para um grupo "Outro (fora da EAP)" com nome livre. Por dentro, cada serviço é uma equipe (`catraca.equipe` com `servico_id`) criada na primeira vez que alguém é colocado nele.
- A pessoa fica no serviço até alguém mudar. A primeira classificação vale desde o primeiro dia em que ela passou na catraca, então classificar com atraso não perde horas; uma mudança vale a partir do dia que o mestre está olhando.
- O link abre no dia atual e mostra os dias recentes (14) com gente sem serviço.
- No painel "Dados catracas", selecione a obra para ligar o projeto da Prevision e copiar, abrir ou trocar o link. Gerar um link novo derruba o antigo.
- Requer `EQUIPES_SEGREDO` (texto longo e aleatório) no ambiente; sem ele a tela do mestre fica desativada. Trocar o valor derruba os links de todas as obras.
- As abas "Empreiteira × função" e "Serviços" do painel mostram as horas do dia agrupadas.
Design: `docs/superpowers/specs/2026-12-05-catraca-equipes-design.md` e `docs/superpowers/specs/2026-12-07-mestre-por-servico-design.md`.
