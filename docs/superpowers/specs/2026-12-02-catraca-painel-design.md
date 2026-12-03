# Painel "Dados catracas" — design

Data: 2026-12-02. Peça 2 de 3 da integração das catracas. A peça 1, a coleta, está em
`2026-12-02-catraca-coleta-design.md` (PR #27). A peça 3 serão os resumos por WhatsApp.

## Intenção

O usuário quer ver, no app, quem está nas obras e como elas estão, a partir das passagens das catracas da
Autodoc. A mesma conta de horas vai alimentar depois os resumos do WhatsApp para o grupo de gestores, com
quem entrou de manhã e, no fim do dia, equipes e horas trabalhadas. Por isso a regra de horas é uma peça
única, reutilizável e testada.

Ele quer **histórico de todas as pessoas desde o começo do controle**, guardado no Postgres do app. A coleta
da peça 1 já grava cada passagem de forma permanente, sem apagar nada. A primeira carga roda com período
(`npm run sync:catraca -- --de 2026-11-01`) para trazer tudo o que a API ainda tiver; no ensaio, a API tinha
dados desde 24/11. O painel lê qualquer dia desse histórico.

## Objetivos

- Botão **"Dados catracas"** no topo do app, ao lado de "Dados Mega" e "Dados Diário".
- **Resumo por obra** (cartões) para o dia escolhido. O padrão é hoje.
- **Tabelas** embaixo, no estilo do Dados Diário: abas, busca, paginação, colunas configuráveis e exportação.
- **Horas úteis por pessoa por dia**, com a regra abaixo, e ⚠️ quando houver estimativa.

## Não objetivos (por ora)

- Comparar com o efetivo declarado no Diário de Obra. É uma boa ideia para depois, mas fica fora desta versão.
- Resumos de WhatsApp (peça 3).
- Gráficos de tendência entre dias e visões de período (semana, mês). Esta versão é um dia por vez.
- Mudar a coleta ou o agendamento (09:30 e 17:30).

## Antiobjetivos

- Hora inventada sem aviso: toda hora estimada (saída fechada às 15:00) leva ⚠️ na pessoa, no cartão e no
  total da empreiteira.
- Painel e futuro resumo do WhatsApp discordando: os dois usam a mesma função de horas.
- Contar passagens como se fossem pessoas: "entraram" conta pessoas distintas.
- Mostrar CPF: não existe no banco.

## Regra das horas úteis (decidida pelo usuário)

Por pessoa (`person_id`, na mesma obra) e por dia de Brasília, só com passagens de `sentido` `entrada`/`saida`.
Bloqueios ficam de fora da conta.

**Só colaboradores** (`pessoa_tipo = 'EMPLOYEE'`) entram em "pessoas que entraram", "na obra agora", horas,
média e ranking de empreiteiras (*decisão do usuário, 2026-12-02*). Usuários (`USER`) e visitantes
(`VISITOR`) aparecem à parte no cartão ("+3 visitantes, 2 usuários", pessoas distintas que entraram) e
continuam na aba Passagens, mas ficam fora das horas e das abas Pessoas do dia e Por empreiteira.

1. Ordenar as passagens do dia por horário. **Passagens repetidas se juntam:** numa sequência de entradas
   seguidas fica a **primeira**; numa sequência de saídas seguidas fica a **última**. *(Proposta aceita.)*
2. **Saída sem entrada antes** (a primeira passagem do dia é saída, ou duas saídas sem entrada entre elas
   depois da junção): é ignorada no cálculo e a pessoa ganha ⚠️ "registro incompleto". *(Proposta aceita.)*
3. **Horas úteis = soma dos pares entrada→saída.**
4. **Almoço:** desconta **1h** de um par **só quando ele começa antes das 11:00 e termina depois das
   14:00**. Quem saiu para almoçar tem dois pares e nenhum desconto. Quem entrou às 7h e saiu às 14h, sem
   almoço, fica com 7h e nenhum desconto.
5. **Saída não registrada:** a última entrada sem saída é fechada às **15:00**, com ⚠️ "saída estimada". Se essa
   entrada for **depois** das 15:00, o trecho conta 0h, também com ⚠️.
6. **Dia corrente:** a regra 5 só vale quando o dia está "fechado para estimativa": dia já encerrado, ou dia
   corrente cuja **última coleta foi depois das 17:00** (a das 17:30). Antes disso, a entrada sem saída é
   "na obra agora": conta até o horário da última coleta, com marcador "em andamento", não ⚠️.
   *Decisão do design:* com a coleta só às 09:30 e às 17:30, olhar o relógio (`agora ≥ 15:00`) faria todo
   mundo da manhã aparecer com saída estimada entre 15:00 e 17:30, só porque o banco ainda tem os dados das
   09:30. O critério é a última coleta, não a hora atual.

Exemplos que viram teste:
- 7:00→12:00 e 13:00→17:00 = 9h.
- 7:00→17:00 = 9h.
- 8:00→8:20 e 14:00→17:00 = 3h20.
- 7:00→14:00 = 7h.
- 7:00→12:00 e 13:00→(sem saída) = 5h + 2h até 15:00 = 7h ⚠️.
- 16:00→(sem saída) = 0h ⚠️.
- entrada, entrada, saída = um par da primeira entrada à saída.
- saída às 7:00, depois entrada 8:00→12:00 = 4h ⚠️.

## Abordagens consideradas

- **Calcular na consulta, no servidor (escolhida pelo usuário).** O endpoint busca as passagens do dia (umas
  mil) e aplica uma função pura de horas. Não precisa de tabela nova, e mudar a regra vale também para os
  dias passados. A mesma função serve ao WhatsApp. Foi aceita "se for rápido", e é: um dia tem ~1.000 linhas
  com índice por `ocorrida_em`.
- **Gravar as horas numa tabela durante a coleta.** Exige recalcular o histórico a cada mudança de regra, e o
  dia muda quando a saída chega na coleta seguinte. Descartada.
- **Calcular no navegador.** Duplicaria a regra quando o WhatsApp precisar dela no servidor. Descartada.

## Desenho

### Servidor

- **`server/catraca-horas.js`** (função pura):
  `calcularJornadas(passagens, { dia, agora, ultimaColeta }) → [{ person_id, horas_min, pares, estimada, incompleta, em_andamento, primeira_entrada, ultima_saida }]`.
  Recebe linhas de `catraca.passagem` de um dia e uma obra. Todos os horários são calculados em Brasília
  (UTC−3 fixo, como na coleta).
- **`server/catraca-painel-db.js`:** consultas do painel. Lê só o schema `catraca`.
- **Rotas novas em `server/index.js`**, no padrão `rota()` do Diário:
  - `GET /api/catraca/resumo?dia=AAAA-MM-DD` → cartões por obra (abaixo) e `ultimaCarga` (última linha de
    `catraca.carga`).
  - `GET /api/catraca/data?table=…&dia=…&obra=…&search=…&page=…&pageSize=…` → tabelas paginadas.
  - `dia` é validado (formato e data real); o padrão é hoje em Brasília.

### Cartão por obra (obra = `catraca.obra_nome` da catraca; uma catraca por obra hoje)

- Nome da obra, **online/offline** (`catraca_dia.online` do dia ou da última coleta) e "sem contato desde
  …" quando offline.
- **Pessoas que entraram** (distintas, com pelo menos uma entrada no dia).
- **Na obra agora** (só no dia corrente: última passagem é entrada) ou **⚠️ N com saída estimada** (dias
  encerrados).
- **Horas úteis totais** e **média por pessoa**.
- **Top 3 empreiteiras** por pessoas, com horas. Empreiteira = `colaborador.empreiteira` via
  `pessoa_catraca.employee_id`; quem não liga a um colaborador aparece como **"Sem cadastro no GD4"**.
- Clicar no cartão filtra as tabelas por aquela obra.

### Tabelas (abas)

1. **Pessoas do dia:** uma linha por pessoa e obra.
   - Colunas: nome, empreiteira, função, primeira entrada, última saída, nº de pares, horas úteis.
   - Marcadores ⚠️ / "em andamento".
   - Ordenada por obra e nome.
2. **Por empreiteira:** obra, empreiteira, pessoas, horas úteis, ⚠️ se alguma hora for estimada.
3. **Passagens:** as passagens brutas do dia (hora, obra, nome, tipo, sentido).
4. **Catracas:** estado de cada catraca no dia (online, último contato, disponibilidade).

As abas 1 e 2 vêm do cálculo de horas, feito em memória sobre o dia inteiro. Busca e paginação nelas são
feitas depois do cálculo. A aba 3 é SQL paginado direto.

### Tela

- `src/CatracaView.tsx` e `src/components/catraca/` (API, colunas, cartões), reaproveitando o que o
  `DiarioView` já usa: `MegaColumnModal`, estilos `MegaView.css`/`Diario.css`, formatos e exportação.
- Seletor de dia com setas ‹ ›, como em outras telas do app.
- **"Última coleta: HH:MM ✓/✗"** sempre visível.
- `App.tsx`: novo valor `'dados_catraca'` no tipo de visão e um botão no topo, ao lado de "Dados Diário",
  seguindo o mesmo padrão de `isTelaExterna`.

### Testes

- `catraca-horas.test.js`: cada exemplo da regra, mais dia corrente antes e depois das 15:00, virada de dia
  em UTC e pessoa só com bloqueios.
- Consultas do painel: montagem pura de SQL testada sem banco, e teste de integração opcional com
  `CATRACA_TEST_DB`.
- Rotas: validação de `dia`, `table` desconhecida → 400.

## Restrições

- Somente leitura no schema `catraca`. Nada escreve em `public`, `diario` ou `mega`.
- Sem dependências novas.
- Português em nomes, rótulos e mensagens.
- **Depende da PR #27** (coleta). *Decisão do design:* trabalhar numa branch nova (`feat/catraca-painel`) a
  partir de `feat/catraca-coleta`, com PR própria.
- Dados reais só aparecem depois da coleta no servidor gravando no banco. Localmente não há Postgres, então a
  tela é verificada com o teste de integração e, se possível, com um banco descartável.

## Catracas com sentido trocado (decisão do usuário, 2026-12-02)

Na verificação com dados reais, a catraca da **Qoya (patrimônio 000322)** registrou saídas às 6–7h e entradas às
16–17h: entrada e saída estão trocadas na instalação. O usuário escolheu **inverter no sistema**:

- Variável `CATRACA_SENTIDO_INVERTIDO` com patrimônios separados por vírgula. `PATRIMONIO` inverte sempre;
  `PATRIMONIO:AAAA-MM-DD` inverte só antes desse dia (a data em que a catraca for corrigida na obra).
- A troca `entrada ↔ saida` é feita **na leitura**: no cálculo de horas e na aba Passagens. Bloqueios não
  mudam. O banco continua guardando o que a catraca mandou.
- Na Poty, a catraca registra quase só saídas. Isso não se corrige no sistema e precisa ser verificado na obra.

## Decisões menores do design (podem ser revistas)

- **Obras nos cartões:** todas as catracas em `catraca.catraca`. Obra sem passagens no dia aparece com zero.
- **Online/offline em dia passado sem `catraca_dia`:** mostra "sem dado do dia".
- **Desconto do almoço** vale também para o par fechado às 15:00 (ex.: 7:00→sem saída = 8h − 1h = 7h ⚠️).
- **Média de horas** = horas úteis ÷ colaboradores com pelo menos um par no dia.

## Deixado para quem for construir

- Layout fino dos cartões e responsividade, seguindo o visual das telas Mega e Diário.
- Se a exportação reusa o `DiarioExportModal` ou um botão simples de CSV.
- Ordem das abas e colunas padrão visíveis.
