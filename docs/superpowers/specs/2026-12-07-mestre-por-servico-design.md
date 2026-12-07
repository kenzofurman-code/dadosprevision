# Tela do mestre por serviço — design curto

**Por quê:** o mestre pensa "estou executando Estrutura, esse cara vai para lá", não "crio uma equipe e ponho gente
nela". O passo "Nova equipe" sai; o destino é o próprio serviço. Base: `2026-12-05-catraca-equipes-design.md`.

**Decidido com o usuário (2026-12-06/07):**
- Destino = macroetapa, isto é, o `servico` da Prevision (Estrutura, Alvenaria…), não a atividade por pavimento — o
  mestre classifica uma vez e só mexe quando a pessoa muda de serviço. A produtividade somará as medições do serviço.
- Em paisagem, pessoas à esquerda e serviços à direita; o mestre marca e toca no serviço.

**Decisões minhas (aprovadas junto com o desenho):**
- Tocar para marcar (várias de uma vez) e tocar no serviço, em vez de arrastar — arrastar no celular rola a tela.
  Em retrato, a barra "Mover para…" abre a lista de serviços.
- No topo, os serviços cuja data (`data_inicio`/`data_fim`) cobre o dia ou que têm gente hoje; o resto em
  "Ver todos". Sem datas, mostra todos.
- "Outro (fora da EAP)": grupo de nome livre (equipe sem serviço) para apoio/limpeza/administração. Só ele pode ser
  arquivado.
- Banco sem mudança: cada serviço é uma `catraca.equipe` com `servico_id`, achada ou criada por
  `repoEquipes.equipeDoServico` (reaproveita a ativa mais antiga). Histórico, pendências e painel seguem iguais.
  `POST /api/mestre/.../atribuir` aceita `servico_id` além de `equipe_id`.
- Textos: "Sem serviço"; a aba "Equipes" do painel vira "Serviços".
- Obra sem projeto ligado: aviso para ligar no painel; só "Outro" disponível.
