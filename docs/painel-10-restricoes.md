# Painel 10 — Restrições dos cards da Prevision

O usuário esclareceu que a fonte desejada são os cards da Prevision. O painel não
deriva restrições de compras do Mega nem tenta vincular automaticamente seus itens
aos cards.

## Decisão visual

Uma matriz de calor cruza projetos com sete colunas: prazo vencido e seis semanas
futuras de sete dias cada, a partir da data de referência (hoje por padrão).
Semana 1 inclui a referência e os seis dias seguintes; semana 6 termina no dia 41.
O dia 42 em diante fica em “Após seis semanas”. Sem prazo e após o horizonte têm
indicadores clicáveis próprios e atalhos em cada projeto, fora das sete colunas.
O total “No quadro” soma vencidas e as seis semanas, sem incluir esses dois grupos.
Projetos com mais cards atrasados vêm primeiro. Cor identifica a faixa e intensidade
compara quantidade. Cada célula abre os cards correspondentes; o nome do projeto
abre todas as suas restrições abertas. Números, rótulos e foco por teclado complementam
a cor. O painel herda os tokens Piemonte, o tema e a navegação existentes.

A tabela inicial prioriza atrasos e permite ordenar por projeto, título e vencimento.
Alternar para cards preserva o recorte. Os detalhes mostram datas de criação,
vencimento e conclusão, responsáveis, etapa, serviço, pavimento, EAP, descrição,
etiquetas e os itens de checklist com seus próprios responsáveis e prazos.

## Regras dos indicadores

- Uma restrição = um card identificado por projeto + ID Prevision.
- Concluída = `concluido_em` preenchido ou `etapa_fase = done`; não entra em atraso.
- Atrasada = card aberto com prazo próprio vencido ou ao menos um item pendente do
  checklist vencido. Várias etapas vencidas continuam contando como um único card
  atrasado. Os nomes, prazos e dias de atraso das etapas aparecem na tabela e no card.
- O prazo de controle é a menor data entre o vencimento do card e os prazos dos itens
  pendentes do checklist. Define uma única faixa e um único atraso para cada card.
  A diferença usa dias corridos e datas civis; hoje não conta como atraso. Itens
  concluídos do checklist não definem o prazo de controle.
- Referência inicial = hoje em America/Sao_Paulo. Alterá-la recalcula os prazos
  da situação disponível, sem reconstruir estados históricos.
- A data original do card é preservada e exibida separadamente do prazo de controle.
  Sem qualquer prazo válido no card e nos itens pendentes = sem prazo.
- Checklist atrasado = item ainda pendente, em card aberto, com prazo vencido.
  A contagem de itens é separada da contagem de cards.
- Sem responsável considera as pessoas atribuídas ao card. O filtro de pessoa
  também encontra os responsáveis por itens do checklist.
- Indicadores de prazo, falta de responsável e checklist podem se sobrepor.
- O filtro global de projetos ativos e a busca afetam gráfico, contagens e lista.
- Todas as páginas de `/api/data?type=restrictions` são lidas antes de divulgar
  totais. Erro em qualquer página impede contagens parciais.
- A consulta não grava alterações nem dispara sincronização ou acesso ao ERP.
- CSV e o modo “Listagem do recorte” exportam todo o recorte, independentemente da paginação da tela,
  com o prazo original do card, o prazo de controle e as etapas atrasadas.

## Quadro de impressão

“Ver quadro de impressão” apresenta sete colunas: “Atrasadas” e seis semanas, com
cabeçalhos coloridos, número da semana e datas completas. Os post-its mostram
somente obra, atividade, prazo da tarefa, responsável e etapa do prazo. Não exibem
o ID, o pacote/pavimento do cronograma ou uma segunda data do card. Cada card aparece uma
única vez, mesmo com vários itens pendentes ou vencidos no checklist.

Quando o prazo vem de um item pendente do checklist, o responsável e a etapa
impressos são os desse item. Se não houver responsável nele, mantém-se o do card.
Os detalhes completos e todas as etapas vencidas continuam disponíveis ao clicar.

O modo “Quadro de seis semanas” é o padrão de impressão. Considera os filtros de
projeto, busca, responsável e etapa; o recorte de prazo da listagem não esconde
as outras semanas do quadro. As vencidas aparecem sempre na primeira coluna,
com post-its vermelhos, junto das seis semanas na mesma tabela. A impressão informa
quantos cards estão sem prazo ou após seis semanas; seus detalhes ficam nos
indicadores e na listagem. A opção “Listagem do recorte” mantém a exportação tabular
anterior, incluindo todo o recorte e não apenas a página visível.

O quadro imprime em A4 paisagem com sete colunas iguais. Cabeçalhos se repetem
nas páginas seguintes, e as linhas de post-its quebram entre cards, sem cortar
o conteúdo por paginação da tela. A prévia utiliza o mesmo HTML da impressão.

## Referências pesquisadas

Pesquisa bibliográfica e de imagens de controles visuais de restrições realizada
em 05/11/2026. As imagens serviram de referência de organização, sem copiar ativos.

- [Lean Construction Institute — Last Planner System](https://leanconstruction.org/lean-topics/last-planner-system/):
  identificação e remoção antecipada de restrições no processo make-ready.
- [LCI — Glossary](https://leanconstruction.org/glossary/):
  o registro de restrições associa o impedimento, um responsável e a data acordada.
- [O3 — Construction & WorkFace Planning](https://o3.solutions/blog/the-benefits-of-a-purpose-built-solution-that-support-awp-for-construction-and-workface-planning):
  referência visual de painéis que distinguem restrições vencidas e futuras.

A matriz de calor é uma escolha de interface para comparar projetos e permitir
exploração dos cards, não um indicador prescrito pelo Last Planner. Não se calcula
PPC, impacto no caminho crítico ou prioridade sem dados que os sustentem.

## Verificação

`node --test server/restricoes-painel.test.js` verifica datas, limites das faixas,
conclusão, identidade por projeto, checklist e carga paginada. O fluxo visual foi
exercitado em navegador com 225 cards sintéticos em duas páginas da API e três
projetos, incluindo pesquisa, filtros, seleção no mapa, abertura de detalhes,
paginação, exportação, vazio e erro. Não representa uma análise dos dados reais
de produção: o PostgreSQL local não estava disponível durante a implementação.

Na correção da contagem por card, a validação em navegador usou a API real de
produção, com referência em 19/11/2026: o QOYA passou de 18 para 20 cards com atraso;
um card com seis etapas vencidas conta uma vez e exibe as seis etapas com suas
datas. Os projetos ativos somaram 115 cards com algum prazo vencido, mantendo os
mesmos 458 cards abertos. Os oito testes cobrem também os novos critérios.

Em 02/12/2026, dez testes verificaram também todos os limites semanais, virada do
ano e ano bissexto, e a distribuição exclusiva de cards no quadro. O teste em
navegador isolado com 40 cards nas semanas, um vencido e dois fora do quadro
verificou filtros, detalhes, impressão em quatro páginas, colunas iguais e
alternância para listagem. As quatro folhas foram renderizadas e revisadas.
