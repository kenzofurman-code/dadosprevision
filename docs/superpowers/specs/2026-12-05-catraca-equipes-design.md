# Equipes das catracas e tela do mestre — design

Data: 2026-12-05. Projeto 1 de 3 (1: equipes + tela do mestre; 2: WhatsApp; 3: produtividade).

## Por quê

O objetivo final é **produtividade**: somar as horas que cada equipe trabalhou (catracas) e cruzar com o que
ela produziu na semana (medições da Prevision), chegando a algo como horas-homem por m². Para isso, cada pessoa
que passa na catraca precisa estar numa **equipe**, e cada equipe ligada a um **serviço da Prevision**.

Quem sabe quem está em qual equipe é o **mestre de obra**, e ele trabalha pelo celular. Então a classificação
acontece numa tela simples de celular, aberta por um link que depois o WhatsApp manda todo dia (projeto 2).

## Como a obra funciona (do usuário)

- Uma atividade costuma começar antes da outra. Na semana em que só há alvenaria, os pedreiros que entraram
  são da alvenaria. Quando o emboço começa, em geral entram **pedreiros novos** para ele.
- A equipe de alvenaria tende a se manter a mesma enquanto o empreiteiro não muda.
- É raro a mesma pessoa se dividir entre dois serviços na mesma semana. Quando muda, muda num momento.
- Logo: **a função ajuda a montar a equipe, mas a equipe é um grupo de pessoas**, e a pessoa fica na equipe
  até alguém mudar.

## Objetivos

1. Equipes por obra: nome, empreiteira (informativa), serviço da Prevision (opcional até a obra ser ligada a um
   projeto da Prevision).
2. Tela do mestre no celular, por **um link fixo por obra**:
   - abre sempre no **dia atual**; dá para voltar aos dias anteriores;
   - topo mostra os dias recentes com gente sem equipe ("2 dias com gente sem equipe"), com atalho para cada um;
   - lista "Sem equipe" daquele dia e as equipes com seus membros;
   - **tocar na pessoa → escolher a equipe numa lista** (não arrastar: no celular a tela rola e o item escapa);
   - criar equipe (nome + serviço) na mesma tela, com sugestão "adicionar todos os Pedreiros da Pereira
     Barbosa que estão sem equipe".
3. No painel "Dados catracas":
   - visão de horas do dia **por empreiteira × função** (pedido original do usuário);
   - visão de horas do dia **por equipe**, com "Sem equipe" como uma linha;
   - por obra: ligar a um projeto da Prevision, ver/copiar o link do mestre e gerar um novo (o antigo deixa de
     funcionar).

## Fora deste projeto

- Envio pelo WhatsApp (projeto 2). Até lá, o usuário copia o link no painel e manda à mão.
- Produção semanal, horas por semana por equipe e horas-homem por unidade (projeto 3).
- Login de usuários no app.

## Anti-objetivos (seria fracasso mesmo funcionando)

- O mestre precisar refazer a classificação toda semana: a pessoa **fica** na equipe até ser movida.
- Classificar com atraso perder horas: classificar hoje alguém que entrou semana passada leva as horas da
  semana passada para a equipe certa.
- A tela do mestre deixar ver ou mexer em outra obra, ou em qualquer coisa além das equipes daquela obra.

## Decisões do usuário

- O mestre classifica, pelo celular.
- Um link só por obra, que **nunca muda** (até ser regenerado); o WhatsApp mandará esse mesmo link todo dia.
- O link abre no dia atual e permite voltar dias para ver o que ficou pendente.
- Ordem dos projetos: equipes → WhatsApp → produtividade.

## Abordagens consideradas para o acesso do mestre

| Abordagem | Troca | Escolha |
|---|---|---|
| A) Link fixo por obra com chave secreta | Simples, não depende do WhatsApp; se vazar, regenera | **Escolhida** (o usuário chegou nela ao pedir "um link só" que abre no dia atual e volta dias) |
| B) Link novo a cada dia pelo WhatsApp | Mais resistente a vazamento, mas sem WhatsApp não há acesso, e não dá para voltar dias com o link antigo | Descartada pelo usuário em favor do link único |
| C) Login por mestre | Mais controle; o app não tem login hoje e alguém teria de cuidar de senhas | Descartada: trabalho demais para o ganho |

## Modelo

**Obra = catraca (`device_id`)**, como o filtro "obra" do painel já faz hoje. Cada obra tem uma catraca. Se uma
obra ganhar uma segunda catraca, isso é trabalho futuro (decisão minha, registrada aqui).

**Pessoa = (`device_id`, `person_id`)**, a mesma chave de `catraca.pessoa_catraca`. Só conta `pessoa_tipo =
'EMPLOYEE'` (regra já vigente no painel); USER e VISITOR não aparecem na tela do mestre. Pessoas "Sem cadastro
no GD4" aparecem normalmente, só sem empreiteira/função.

Tabelas novas no schema `catraca` (escritas pelo mesmo app, pela funcionalidade de equipes; o `AGENTS.md` deve
dizer isso no parágrafo do schema `catraca`):

```sql
-- Ligação da obra (catraca) com o projeto da Prevision e versão do link do mestre.
CREATE TABLE IF NOT EXISTS catraca.obra_config (
  device_id TEXT PRIMARY KEY,
  projeto_id TEXT,            -- projetos.id_prevision; nulo = obra ainda não ligada
  link_versao INTEGER NOT NULL DEFAULT 1,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catraca.equipe (
  id SERIAL PRIMARY KEY,
  device_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  servico_id TEXT,            -- servicos.id_prevision do projeto ligado; opcional
  servico_nome TEXT,          -- cópia do nome para exibir mesmo sem o projeto sincronizado
  criada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  arquivada_em TIMESTAMPTZ
);

-- Histórico: cada linha diz "a partir de `desde`, esta pessoa está nesta equipe" (equipe_id nulo = tirada da equipe).
CREATE TABLE IF NOT EXISTS catraca.equipe_membro (
  device_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  desde DATE NOT NULL,
  equipe_id INTEGER REFERENCES catraca.equipe(id),
  alterado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  alterado_por TEXT NOT NULL,  -- 'mestre' ou 'painel'
  PRIMARY KEY (device_id, person_id, desde)
);
```

**Equipe da pessoa num dia D** = a linha de `equipe_membro` com o maior `desde <= D`. Sem linha → "Sem equipe".

**Regra de atribuição** (quando o mestre, olhando o dia D, coloca a pessoa na equipe E):
- se a pessoa **nunca teve equipe**: grava `desde` = primeiro dia em que ela passou nesta catraca (assim as
  horas antigas vão para E);
- se **já tinha equipe**: grava `desde = D` (vale do dia que ele está olhando em diante); linhas com `desde`
  posterior a D continuam valendo depois delas;
- regravar no mesmo `(device_id, person_id, desde)` sobrescreve (upsert).

**Arquivar equipe**: some da lista de escolha; os membros e o histórico ficam. Não há exclusão.

## Link do mestre

- Formato: `/mestre/<device_id>/<chave>`.
- `chave` = HMAC-SHA256(`EQUIPES_SEGREDO`, `device_id + ':' + link_versao`), em base64url, primeiros 32
  caracteres. **Não é guardada no banco**: o servidor recalcula para conferir (comparação em tempo constante) e
  o painel (e depois o WhatsApp) recalcula para mostrar.
- "Gerar novo link" no painel incrementa `link_versao`; o link antigo deixa de bater.
- `EQUIPES_SEGREDO` é variável nova no `.env`/Coolify/compose (só no `.env` real, nunca no código). Sem ela, as
  rotas do mestre e o botão do link respondem que a funcionalidade está desativada.
- Risco aceito e registrado: o painel não tem login, então quem abre o painel consegue ver os links. Isso é igual
  à exposição de leitura que o painel já tem hoje; a diferença é que o link permite **escrever** equipes daquela
  obra. Se o painel passar a ter login, o link continua igual.

## Rotas

Do mestre (todas validam `device_id` + `chave` antes de qualquer coisa; erro → 404 sem detalhe):
- `GET  /api/mestre/:device/:chave/dia?dia=AAAA-MM-DD` → obra, dia, pendências dos últimos 14 dias
  (`[{dia, sem_equipe}]` só dos dias com > 0), pessoas do dia com equipe atual, empreiteira, função e horas,
  equipes ativas, serviços do projeto ligado (se houver).
- `POST /api/mestre/:device/:chave/equipes` `{nome, servico_id?}` → cria equipe.
- `POST /api/mestre/:device/:chave/atribuir` `{person_id, equipe_id|null, dia}` → aplica a regra acima. A pessoa
  precisa ter passado nesta catraca; a equipe precisa ser desta obra e ativa.
- `POST /api/mestre/:device/:chave/equipes/:id/arquivar`.

Do painel (mesmo padrão das rotas `/api/catraca/*` atuais):
- `GET /api/catraca/data?table=empreiteira_funcao|equipes&dia=&obra=` → horas do dia agrupadas.
- `GET/POST /api/catraca/obra-config` → ligar projeto da Prevision, devolver link atual, gerar novo link.
- O painel também pode mover pessoas de equipe (mesma regra, `alterado_por = 'painel'`) — **minha decisão**:
  útil para o usuário corrigir sem pedir ao mestre; se der trabalho demais, fica fora.

Horas vêm de `calcularJornadas` (regra de horas já definida); nada novo sobre cálculo de horas.

## Tela do mestre (celular)

```
Pace · sex 05/12  ‹ ›          [hoje]
⚠ 2 dias com gente sem equipe: 03/12 (2) · 04/12 (1)
┌ Sem equipe (3) ───────────────────┐
│ João Silva  · Pedreiro · P.Barbosa ›│  toca → lista de equipes
└────────────────────────────────────┘
┌ Alvenaria · P.Barbosa (8) ─────────┐  toca no nome → membros
┌ Emboço · P.Barbosa (4) ────────────┐
[+ Nova equipe]  nome + serviço (lista da Prevision, opcional)
   └ sugestão: "adicionar os 3 Pedreiros da P.Barbosa sem equipe"
```

- Entrada separada do painel (não carrega o resto do app): a rota `/mestre/...` cai no `index.html` pelo
  fallback já existente; o frontend decide pelo `pathname` e renderiza só a tela do mestre.
- Mostra horas do dia por pessoa (ajuda o mestre a reconhecer quem é), sem nada além disso.
- Letras grandes, um toque por ação, funciona em tela de 360 px.

## Já existe e é reaproveitado

- Schema `catraca`, coleta, `calcularJornadas`, `montarPainel`, inversão de sentido, rotas e abas do painel
  "Dados catracas" (`src/CatracaView.tsx`, `src/components/catraca/`).
- Tabelas da Prevision `projetos` e `servicos` (lista de serviços da obra ligada).

## Testes esperados

- Unidade: regra de atribuição (primeira atribuição retroage ao primeiro dia; mudança vale a partir de D;
  mudanças futuras preservadas), equipe da pessoa num dia, pendências, chave HMAC (bate, versão nova invalida,
  outra obra não bate), agrupamentos por empreiteira × função e por equipe.
- Integração (`CATRACA_TEST_DB=1`, banco descartável): tabelas novas, upsert de atribuição, rotas do mestre
  recusando chave errada e equipe de outra obra.

## Decisões minhas (para o usuário conferir)

- Obra = uma catraca; segunda catraca na mesma obra fica para depois.
- Chave do link calculada (HMAC), não guardada no banco.
- Painel também pode mover pessoas de equipe.
- Na tela do mestre, cada equipe mostra os membros **que passaram na catraca no dia aberto** (com o total da
  equipe ao lado); quem não veio não aparece no dia.
- "Primeiro dia em que passou" = dia de Brasília da passagem mais antiga daquela pessoa naquela catraca.
- Pendências olham os últimos 14 dias.
- A ligação obra ↔ projeto da Prevision é feita pelo usuário no painel, não pelo mestre.

## Deixado para quem constrói

Nomes de componentes e arquivos, layout fino, como o frontend separa a entrada do mestre, paginação (a obra tem
dezenas de pessoas por dia; provavelmente não precisa).
