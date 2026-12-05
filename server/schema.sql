-- Dados Prevision: esquema PostgreSQL idempotente para a aplicacao VPS.

CREATE TABLE IF NOT EXISTS projetos (
  id_prevision TEXT PRIMARY KEY,
  nome_projeto TEXT NOT NULL,
  empresa_nome TEXT DEFAULT '-',
  endereco TEXT,
  area NUMERIC,
  tipologia TEXT,
  fase TEXT,
  tipo_entrega TEXT,
  tipo_cronograma TEXT,
  imagem_url TEXT,
  secao_id TEXT,
  secao_nome TEXT,
  criado_em TIMESTAMPTZ,
  data_inicio DATE,
  data_fim DATE,
  ultima_medicao DATE,
  progresso_esperado NUMERIC,
  progresso_realizado NUMERIC,
  custo_orcado NUMERIC,
  custo_realizado NUMERIC,
  atraso_dias NUMERIC,
  idp NUMERIC,
  dias_desde_inicio NUMERIC,
  dias_ate_fim NUMERIC,
  status_dashboard TEXT,
  status TEXT,
  desativado BOOLEAN DEFAULT FALSE,
  total_atividades INTEGER DEFAULT 0,
  total_medicoes INTEGER DEFAULT 0,
  total_microservicos INTEGER DEFAULT 0,
  total_pavimentos INTEGER DEFAULT 0,
  total_servicos INTEGER DEFAULT 0,
  total_marcos INTEGER DEFAULT 0,
  total_linhas_base INTEGER DEFAULT 0,
  total_responsaveis INTEGER DEFAULT 0,
  total_restricoes INTEGER DEFAULT 0,
  total_orcamentos INTEGER DEFAULT 0,
  total_itens_cff INTEGER DEFAULT 0,
  total_pesos_orcamento INTEGER DEFAULT 0,
  total_dashboards INTEGER DEFAULT 0,
  restricoes JSONB DEFAULT '[]'::jsonb,
  resumo JSONB DEFAULT '{}'::jsonb,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS atividades (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  codigo_eap TEXT,
  servico_id TEXT,
  servico_nome TEXT,
  pavimento_id TEXT,
  pavimento_nome TEXT,
  grupo_repeticao TEXT,
  posicao_servico INTEGER,
  posicao_pavimento INTEGER,
  contador_parte TEXT,
  nivel_atividade TEXT,
  categorizacao TEXT,
  caminho_critico TEXT,
  linha_base_inicio DATE,
  linha_base_fim DATE,
  data_inicio DATE,
  data_fim DATE,
  duracao_dias NUMERIC,
  recursos_materiais TEXT,
  responsavel TEXT,
  custo_vinculado NUMERIC,
  custo_linha_base NUMERIC,
  primeira_medicao_em DATE,
  ultima_medicao_em DATE,
  predecessoras TEXT,
  sucessoras TEXT,
  ultima_medicao_data DATE,
  ultima_medicao_base NUMERIC,
  ultima_medicao_esperado NUMERIC,
  ultima_medicao_realizado NUMERIC,
  data_referencia DATE,
  progresso_fisico_base NUMERIC,
  progresso_esperado NUMERIC,
  progresso_realizado NUMERIC,
  data_referencia_unidade DATE,
  unidade_nome TEXT,
  unidade_simbolo TEXT,
  progresso_unidade_base NUMERIC,
  progresso_unidade_esperado NUMERIC,
  progresso_unidade_realizado NUMERIC,
  progresso_unidade_descricao TEXT,
  quantidade_unidade NUMERIC,
  saldo_unidade NUMERIC,
  ultima_medicao_progresso_unidade NUMERIC,
  data_real_inicio DATE,
  data_real_fim DATE,
  duracao_real TEXT,
  motivos_atraso TEXT,
  parte NUMERIC,
  possui_etapas BOOLEAN DEFAULT FALSE,
  total_microservicos INTEGER DEFAULT 0,
  microservicos_nomes TEXT,
  microservicos JSONB DEFAULT '[]'::jsonb,
  excluido_em TIMESTAMPTZ,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS medicoes (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  atividade_id TEXT,
  codigo_eap TEXT,
  atividade_nome TEXT,
  servico_id TEXT,
  servico_nome TEXT,
  pavimento_id TEXT,
  pavimento_nome TEXT,
  unidade_simbolo TEXT,
  data_medicao DATE,
  progresso_base NUMERIC,
  progresso_esperado NUMERIC,
  progresso_realizado NUMERIC,
  motivos_atraso TEXT,
  observacoes TEXT,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS pavimentos (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  nome TEXT,
  posicao INTEGER,
  area NUMERIC,
  tag TEXT,
  grupo_repeticao TEXT,
  data_inicio DATE,
  data_fim DATE,
  excluido_em TIMESTAMPTZ,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS servicos (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  nome TEXT,
  posicao INTEGER,
  cor TEXT,
  unidade TEXT,
  data_inicio DATE,
  data_fim DATE,
  possui_atividades BOOLEAN DEFAULT FALSE,
  possui_etapas BOOLEAN DEFAULT FALSE,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS marcos (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  nome TEXT,
  data DATE,
  cor TEXT,
  atributo_base TEXT,
  defasagem_dias NUMERIC,
  operacao_tempo TEXT,
  visivel_na_obra BOOLEAN DEFAULT FALSE,
  origem_incorporacao BOOLEAN DEFAULT FALSE,
  atividade_id TEXT,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS linhas_base (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  nome TEXT,
  descricao TEXT,
  ativa BOOLEAN DEFAULT FALSE,
  criado_em TIMESTAMPTZ,
  restaurada_em TIMESTAMPTZ,
  versao_lob_id TEXT,
  origem_versao TEXT,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS responsaveis (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  nome TEXT,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS cff_itens (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  orcamento_id TEXT,
  orcamento_nome TEXT,
  codigo TEXT,
  descricao TEXT,
  nivel INTEGER,
  tipo_grupo TEXT,
  data_inicio_obra DATE,
  data_fim_obra DATE,
  data_inicio DATE,
  data_fim DATE,
  custo_mao_obra NUMERIC,
  custo_material NUMERIC,
  custo_total NUMERIC,
  ignorado_erp BOOLEAN DEFAULT FALSE,
  peso_base NUMERIC,
  peso_previsto NUMERIC,
  peso_realizado NUMERIC,
  peso_vinculado NUMERIC,
  total_pesos_atividades INTEGER DEFAULT 0,
  total_pesos_etapas INTEGER DEFAULT 0,
  atividades TEXT,
  servicos TEXT,
  lotes TEXT,
  pontos_mensais JSONB DEFAULT '[]'::jsonb,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS pesos_orcamento (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  orcamento_id TEXT,
  orcamento_nome TEXT,
  id_item_orcamento TEXT,
  codigo TEXT,
  descricao TEXT,
  nivel INTEGER,
  porcentagem NUMERIC,
  id_atividade TEXT,
  servico_nome TEXT,
  pavimento_nome TEXT,
  microservicos JSONB DEFAULT '[]'::jsonb,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS analiticos (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  id_prevision TEXT NOT NULL,
  projeto_nome TEXT,
  orcamentos JSONB DEFAULT '[]'::jsonb,
  cff_resumo JSONB DEFAULT '[]'::jsonb,
  dashboard_geral JSONB DEFAULT '[]'::jsonb,
  dashboard_semanal JSONB DEFAULT '[]'::jsonb,
  dashboard_mensal JSONB DEFAULT '[]'::jsonb,
  dashboard_servicos JSONB DEFAULT '[]'::jsonb,
  dashboard_lotes JSONB DEFAULT '[]'::jsonb,
  dashboard_estados JSONB DEFAULT '[]'::jsonb,
  curvas_linhas_base JSONB DEFAULT '[]'::jsonb,
  raw_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (projeto_id, id_prevision)
);

CREATE TABLE IF NOT EXISTS curvas_config (
  projeto_id TEXT PRIMARY KEY REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  config JSONB NOT NULL DEFAULT '{"curvas": []}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS curvas_config_global (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  config JSONB NOT NULL DEFAULT '{"curvas": []}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_preferences (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  config JSONB NOT NULL DEFAULT '{"activeProjectIds": null, "activeCurveEnterprises": null}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migra volumes criados pelas primeiras versoes da stack VPS.
ALTER TABLE projetos
  ADD COLUMN IF NOT EXISTS area NUMERIC,
  ADD COLUMN IF NOT EXISTS tipologia TEXT,
  ADD COLUMN IF NOT EXISTS fase TEXT,
  ADD COLUMN IF NOT EXISTS tipo_entrega TEXT,
  ADD COLUMN IF NOT EXISTS tipo_cronograma TEXT,
  ADD COLUMN IF NOT EXISTS imagem_url TEXT,
  ADD COLUMN IF NOT EXISTS secao_id TEXT,
  ADD COLUMN IF NOT EXISTS secao_nome TEXT,
  ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ultima_medicao DATE,
  ADD COLUMN IF NOT EXISTS progresso_esperado NUMERIC,
  ADD COLUMN IF NOT EXISTS custo_orcado NUMERIC,
  ADD COLUMN IF NOT EXISTS custo_realizado NUMERIC,
  ADD COLUMN IF NOT EXISTS atraso_dias NUMERIC,
  ADD COLUMN IF NOT EXISTS idp NUMERIC,
  ADD COLUMN IF NOT EXISTS dias_desde_inicio NUMERIC,
  ADD COLUMN IF NOT EXISTS dias_ate_fim NUMERIC,
  ADD COLUMN IF NOT EXISTS status_dashboard TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS desativado BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS total_atividades INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_medicoes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_microservicos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pavimentos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_servicos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_marcos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_linhas_base INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_responsaveis INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_restricoes INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_orcamentos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_itens_cff INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pesos_orcamento INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_dashboards INTEGER DEFAULT 0;

ALTER TABLE atividades
  ADD COLUMN IF NOT EXISTS posicao_pavimento INTEGER,
  ADD COLUMN IF NOT EXISTS contador_parte TEXT, ADD COLUMN IF NOT EXISTS nivel_atividade TEXT,
  ADD COLUMN IF NOT EXISTS categorizacao TEXT, ADD COLUMN IF NOT EXISTS caminho_critico TEXT,
  ADD COLUMN IF NOT EXISTS linha_base_inicio DATE, ADD COLUMN IF NOT EXISTS linha_base_fim DATE,
  ADD COLUMN IF NOT EXISTS recursos_materiais TEXT, ADD COLUMN IF NOT EXISTS responsavel TEXT,
  ADD COLUMN IF NOT EXISTS custo_vinculado NUMERIC, ADD COLUMN IF NOT EXISTS custo_linha_base NUMERIC,
  ADD COLUMN IF NOT EXISTS primeira_medicao_em DATE, ADD COLUMN IF NOT EXISTS ultima_medicao_em DATE,
  ADD COLUMN IF NOT EXISTS predecessoras TEXT, ADD COLUMN IF NOT EXISTS sucessoras TEXT,
  ADD COLUMN IF NOT EXISTS ultima_medicao_data DATE, ADD COLUMN IF NOT EXISTS ultima_medicao_base NUMERIC,
  ADD COLUMN IF NOT EXISTS ultima_medicao_esperado NUMERIC, ADD COLUMN IF NOT EXISTS ultima_medicao_realizado NUMERIC,
  ADD COLUMN IF NOT EXISTS data_referencia DATE, ADD COLUMN IF NOT EXISTS progresso_fisico_base NUMERIC,
  ADD COLUMN IF NOT EXISTS progresso_esperado NUMERIC, ADD COLUMN IF NOT EXISTS data_referencia_unidade DATE,
  ADD COLUMN IF NOT EXISTS unidade_nome TEXT, ADD COLUMN IF NOT EXISTS unidade_simbolo TEXT,
  ADD COLUMN IF NOT EXISTS progresso_unidade_base NUMERIC, ADD COLUMN IF NOT EXISTS progresso_unidade_esperado NUMERIC,
  ADD COLUMN IF NOT EXISTS progresso_unidade_realizado NUMERIC, ADD COLUMN IF NOT EXISTS progresso_unidade_descricao TEXT,
  ADD COLUMN IF NOT EXISTS quantidade_unidade NUMERIC, ADD COLUMN IF NOT EXISTS saldo_unidade NUMERIC,
  ADD COLUMN IF NOT EXISTS ultima_medicao_progresso_unidade NUMERIC, ADD COLUMN IF NOT EXISTS data_real_inicio DATE,
  ADD COLUMN IF NOT EXISTS data_real_fim DATE, ADD COLUMN IF NOT EXISTS duracao_real TEXT,
  ADD COLUMN IF NOT EXISTS motivos_atraso TEXT, ADD COLUMN IF NOT EXISTS parte NUMERIC,
  ADD COLUMN IF NOT EXISTS possui_etapas BOOLEAN DEFAULT FALSE, ADD COLUMN IF NOT EXISTS total_microservicos INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS microservicos_nomes TEXT, ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;

ALTER TABLE medicoes
  ADD COLUMN IF NOT EXISTS codigo_eap TEXT, ADD COLUMN IF NOT EXISTS atividade_nome TEXT,
  ADD COLUMN IF NOT EXISTS servico_id TEXT, ADD COLUMN IF NOT EXISTS servico_nome TEXT,
  ADD COLUMN IF NOT EXISTS pavimento_id TEXT, ADD COLUMN IF NOT EXISTS pavimento_nome TEXT,
  ADD COLUMN IF NOT EXISTS unidade_simbolo TEXT, ADD COLUMN IF NOT EXISTS progresso_base NUMERIC,
  ADD COLUMN IF NOT EXISTS progresso_esperado NUMERIC, ADD COLUMN IF NOT EXISTS progresso_realizado NUMERIC,
  ADD COLUMN IF NOT EXISTS motivos_atraso TEXT, ADD COLUMN IF NOT EXISTS observacoes TEXT;
ALTER TABLE medicoes ALTER COLUMN data_medicao DROP NOT NULL;

ALTER TABLE pavimentos
  ADD COLUMN IF NOT EXISTS area NUMERIC, ADD COLUMN IF NOT EXISTS tag TEXT,
  ADD COLUMN IF NOT EXISTS data_inicio DATE, ADD COLUMN IF NOT EXISTS data_fim DATE,
  ADD COLUMN IF NOT EXISTS excluido_em TIMESTAMPTZ;
ALTER TABLE servicos
  ADD COLUMN IF NOT EXISTS cor TEXT, ADD COLUMN IF NOT EXISTS unidade TEXT,
  ADD COLUMN IF NOT EXISTS data_inicio DATE, ADD COLUMN IF NOT EXISTS data_fim DATE,
  ADD COLUMN IF NOT EXISTS possui_atividades BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS possui_etapas BOOLEAN DEFAULT FALSE;
ALTER TABLE marcos
  ADD COLUMN IF NOT EXISTS data DATE, ADD COLUMN IF NOT EXISTS cor TEXT,
  ADD COLUMN IF NOT EXISTS atributo_base TEXT, ADD COLUMN IF NOT EXISTS defasagem_dias NUMERIC,
  ADD COLUMN IF NOT EXISTS operacao_tempo TEXT, ADD COLUMN IF NOT EXISTS visivel_na_obra BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS origem_incorporacao BOOLEAN DEFAULT FALSE, ADD COLUMN IF NOT EXISTS atividade_id TEXT;
ALTER TABLE linhas_base
  ADD COLUMN IF NOT EXISTS descricao TEXT, ADD COLUMN IF NOT EXISTS ativa BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS restaurada_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS versao_lob_id TEXT, ADD COLUMN IF NOT EXISTS origem_versao TEXT;
ALTER TABLE linhas_base ALTER COLUMN nome DROP NOT NULL;

ALTER TABLE analiticos
  ADD COLUMN IF NOT EXISTS curvas_linhas_base JSONB DEFAULT '[]'::jsonb;

ALTER TABLE cff_itens
  ADD COLUMN IF NOT EXISTS orcamento_id TEXT, ADD COLUMN IF NOT EXISTS orcamento_nome TEXT,
  ADD COLUMN IF NOT EXISTS tipo_grupo TEXT, ADD COLUMN IF NOT EXISTS data_inicio_obra DATE,
  ADD COLUMN IF NOT EXISTS data_fim_obra DATE, ADD COLUMN IF NOT EXISTS data_inicio DATE,
  ADD COLUMN IF NOT EXISTS data_fim DATE, ADD COLUMN IF NOT EXISTS custo_mao_obra NUMERIC,
  ADD COLUMN IF NOT EXISTS custo_material NUMERIC, ADD COLUMN IF NOT EXISTS custo_total NUMERIC,
  ADD COLUMN IF NOT EXISTS ignorado_erp BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS peso_base NUMERIC, ADD COLUMN IF NOT EXISTS peso_previsto NUMERIC,
  ADD COLUMN IF NOT EXISTS peso_realizado NUMERIC, ADD COLUMN IF NOT EXISTS peso_vinculado NUMERIC,
  ADD COLUMN IF NOT EXISTS total_pesos_atividades INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pesos_etapas INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS atividades TEXT, ADD COLUMN IF NOT EXISTS servicos TEXT,
  ADD COLUMN IF NOT EXISTS lotes TEXT, ADD COLUMN IF NOT EXISTS pontos_mensais JSONB DEFAULT '[]'::jsonb;
ALTER TABLE pesos_orcamento
  ADD COLUMN IF NOT EXISTS orcamento_id TEXT, ADD COLUMN IF NOT EXISTS orcamento_nome TEXT,
  ADD COLUMN IF NOT EXISTS id_item_orcamento TEXT, ADD COLUMN IF NOT EXISTS codigo TEXT,
  ADD COLUMN IF NOT EXISTS descricao TEXT, ADD COLUMN IF NOT EXISTS nivel INTEGER,
  ADD COLUMN IF NOT EXISTS porcentagem NUMERIC, ADD COLUMN IF NOT EXISTS id_atividade TEXT,
  ADD COLUMN IF NOT EXISTS servico_nome TEXT, ADD COLUMN IF NOT EXISTS pavimento_nome TEXT,
  ADD COLUMN IF NOT EXISTS microservicos JSONB DEFAULT '[]'::jsonb;

-- IDs da Prevision podem se repetir entre projetos; toda entidade filha usa chave composta.
DO $$
DECLARE
  item RECORD;
  current_constraint_name TEXT;
  current_definition TEXT;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('atividades'), ('medicoes'), ('pavimentos'), ('servicos'), ('marcos'),
      ('linhas_base'), ('responsaveis'), ('cff_itens'), ('pesos_orcamento'), ('analiticos')
    ) AS keys(table_name)
  LOOP
    SELECT conname, pg_get_constraintdef(oid)
      INTO current_constraint_name, current_definition
      FROM pg_constraint
     WHERE conrelid = to_regclass(item.table_name) AND contype = 'p';

    IF current_definition IS DISTINCT FROM 'PRIMARY KEY (projeto_id, id_prevision)' THEN
      IF current_constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', item.table_name, current_constraint_name);
      END IF;
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I PRIMARY KEY (projeto_id, id_prevision)',
        item.table_name,
        item.table_name || '_pkey'
      );
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_atividades_projeto ON atividades(projeto_id);
CREATE INDEX IF NOT EXISTS idx_atividades_ordem_v2
  ON atividades(projeto_id, posicao_servico, posicao_pavimento, servico_nome, pavimento_nome);
CREATE INDEX IF NOT EXISTS idx_medicoes_projeto_data ON medicoes(projeto_id, data_medicao);
CREATE INDEX IF NOT EXISTS idx_medicoes_atividade_data ON medicoes(projeto_id, atividade_id, data_medicao);
CREATE INDEX IF NOT EXISTS idx_pavimentos_projeto ON pavimentos(projeto_id);
CREATE INDEX IF NOT EXISTS idx_servicos_projeto ON servicos(projeto_id);
CREATE INDEX IF NOT EXISTS idx_marcos_projeto ON marcos(projeto_id);
CREATE INDEX IF NOT EXISTS idx_linhas_base_projeto ON linhas_base(projeto_id);
CREATE INDEX IF NOT EXISTS idx_responsaveis_projeto ON responsaveis(projeto_id);
CREATE INDEX IF NOT EXISTS idx_cff_itens_projeto ON cff_itens(projeto_id, nivel);
CREATE INDEX IF NOT EXISTS idx_pesos_orcamento_projeto ON pesos_orcamento(projeto_id);
CREATE INDEX IF NOT EXISTS idx_analiticos_projeto ON analiticos(projeto_id);

-- ---------------------------------------------------------------------------
-- Gestão de Contratações (ver docs/superpowers/specs/2026-09-28-gestao-contratacoes-design.md)
-- projeto_id NULL = padrão; obra recebe cópia do padrão.
CREATE TABLE IF NOT EXISTS contratacao_grupos (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT,
  padrao_grupo_id INTEGER,
  tipo TEXT NOT NULL CHECK (tipo IN ('MATERIAL', 'MAO_DE_OBRA')),
  item TEXT NOT NULL,
  insumos TEXT,
  pacote_servicos TEXT,
  ordem INTEGER NOT NULL DEFAULT 0,
  prazo_levantamento INTEGER NOT NULL DEFAULT 0,
  prazo_solicitacao INTEGER NOT NULL DEFAULT 0,
  prazo_negociacao INTEGER NOT NULL DEFAULT 0,
  prazo_emissao INTEGER NOT NULL DEFAULT 0,
  prazo_entrega INTEGER NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contratacao_grupos_projeto ON contratacao_grupos (projeto_id);

-- Padrão guarda o código como na planilha (nível 4 ou 5); obra guarda nível 5 expandido.
CREATE TABLE IF NOT EXISTS contratacao_grupo_etapas (
  id SERIAL PRIMARY KEY,
  grupo_id INTEGER NOT NULL REFERENCES contratacao_grupos (id) ON DELETE CASCADE,
  projeto_id TEXT,
  codigo_etapa TEXT NOT NULL,
  nivel INTEGER NOT NULL,
  situacao TEXT NOT NULL DEFAULT 'CONFIRMADO' CHECK (situacao IN ('CONFIRMADO', 'SUGERIDO')),
  nome_padrao TEXT,
  nome_obra TEXT,
  origem_nivel4 TEXT
);
-- Unicidade por etapa e tipo: ver revisão 2026-10-01 no fim do bloco de contratações.

CREATE TABLE IF NOT EXISTS custo_projetado_importacoes (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT NOT NULL,
  referencia DATE NOT NULL,
  arquivo TEXT,
  total NUMERIC NOT NULL DEFAULT 0,
  importado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_custo_projetado_imp_projeto ON custo_projetado_importacoes (projeto_id, importado_em DESC);

CREATE TABLE IF NOT EXISTS custo_projetado_itens (
  importacao_id INTEGER NOT NULL REFERENCES custo_projetado_importacoes (id) ON DELETE CASCADE,
  codigo_etapa TEXT NOT NULL,
  custo_projetado NUMERIC NOT NULL,
  PRIMARY KEY (importacao_id, codigo_etapa)
);

CREATE TABLE IF NOT EXISTS aprovacao_alcadas (
  id SERIAL PRIMARY KEY,
  tipo_documento TEXT NOT NULL,
  ordem INTEGER NOT NULL,
  valor_minimo NUMERIC NOT NULL DEFAULT 0,
  aprovador TEXT NOT NULL,
  substituto TEXT,
  UNIQUE (tipo_documento, ordem)
);
INSERT INTO aprovacao_alcadas (tipo_documento, ordem, valor_minimo, aprovador, substituto) VALUES
  ('Pedido de Compra', 1, 0, 'Luis Bronqueti', NULL),
  ('Pedido de Compra', 2, 50000, 'Rafael Medeiros', 'Ricardo Kitamura'),
  ('Pedido de Compra', 3, 100000, 'Filipe Biscaia Demeterco', NULL),
  ('Contrato de Cotação e Materiais', 1, 0, 'Luis Bronqueti', 'Natalia Barbosa A'),
  ('Contrato de Cotação e Materiais', 2, 50000, 'Rafael Medeiros', 'Ricardo Kitamura'),
  ('Contrato de Cotação e Materiais', 3, 100000, 'Filipe Biscaia Demeterco', NULL)
ON CONFLICT (tipo_documento, ordem) DO NOTHING;

-- Revisão 2026-09-29: lead time (solicitação → entrega em obra) e levantamento.
ALTER TABLE contratacao_grupos ADD COLUMN IF NOT EXISTS lead_time INTEGER;
ALTER TABLE contratacao_grupos ADD COLUMN IF NOT EXISTS levantamento INTEGER;
UPDATE contratacao_grupos
   SET lead_time = CASE WHEN tipo = 'MATERIAL'
                        THEN prazo_solicitacao + prazo_negociacao + prazo_emissao + prazo_entrega
                        ELSE prazo_entrega + prazo_negociacao + prazo_emissao END,
       levantamento = prazo_levantamento
 WHERE lead_time IS NULL;

-- Diário de Obra (API externa): schema de dono exclusivo do sincronizador (server/diario-sync.js).
CREATE SCHEMA IF NOT EXISTS diario;

CREATE TABLE IF NOT EXISTS diario.carga (
  id SERIAL PRIMARY KEY,
  iniciada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalizada_em TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'executando',
  obras INTEGER NOT NULL DEFAULT 0,
  novos INTEGER NOT NULL DEFAULT 0,
  alterados INTEGER NOT NULL DEFAULT 0,
  removidos INTEGER NOT NULL DEFAULT 0,
  erros JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS diario.obra (
  obra_id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  status_id INTEGER,
  status TEXT,
  grupo TEXT,
  endereco TEXT,
  numero_contrato TEXT,
  data_inicio DATE,
  data_fim DATE,
  responsavel TEXT,
  cliente TEXT,
  total_relatorios INTEGER,
  total_fotos INTEGER,
  modified_api TEXT,
  raw JSONB,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS diario.relatorio (
  relatorio_id TEXT PRIMARY KEY,
  obra_id TEXT NOT NULL REFERENCES diario.obra(obra_id),
  data DATE NOT NULL,
  data_fim DATE,
  numero INTEGER,
  dia_semana TEXT,
  status_id INTEGER,
  status TEXT,
  clima_manha TEXT,
  condicao_manha TEXT,
  clima_tarde TEXT,
  condicao_tarde TEXT,
  clima_noite TEXT,
  condicao_noite TEXT,
  indice_pluviometrico NUMERIC,
  dia_parado BOOLEAN NOT NULL DEFAULT false,
  dia_chuvoso BOOLEAN NOT NULL DEFAULT false,
  dia_impraticavel BOOLEAN NOT NULL DEFAULT false,
  criado_por TEXT,
  criado_em TIMESTAMP,
  modificado_por TEXT,
  modificado_em TIMESTAMP,
  created_api TEXT,
  modified_api TEXT,
  link_pdf TEXT,
  total_fotos INTEGER NOT NULL DEFAULT 0,
  removido_em TIMESTAMPTZ,
  raw JSONB NOT NULL,
  sincronizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_diario_relatorio_obra_data ON diario.relatorio (obra_id, data);

CREATE TABLE IF NOT EXISTS diario.mao_obra (
  id BIGSERIAL PRIMARY KEY,
  relatorio_id TEXT NOT NULL REFERENCES diario.relatorio(relatorio_id) ON DELETE CASCADE,
  funcao TEXT,
  quantidade INTEGER NOT NULL DEFAULT 0,
  empreiteira TEXT,
  empreiteira_norm TEXT
);
CREATE INDEX IF NOT EXISTS idx_diario_mao_obra_relatorio ON diario.mao_obra (relatorio_id);

CREATE TABLE IF NOT EXISTS diario.equipamento (
  id BIGSERIAL PRIMARY KEY,
  relatorio_id TEXT NOT NULL REFERENCES diario.relatorio(relatorio_id) ON DELETE CASCADE,
  descricao TEXT,
  quantidade INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_diario_equipamento_relatorio ON diario.equipamento (relatorio_id);

CREATE TABLE IF NOT EXISTS diario.ocorrencia (
  id BIGSERIAL PRIMARY KEY,
  relatorio_id TEXT NOT NULL REFERENCES diario.relatorio(relatorio_id) ON DELETE CASCADE,
  descricao TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  paralisacao BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_diario_ocorrencia_relatorio ON diario.ocorrencia (relatorio_id);

CREATE TABLE IF NOT EXISTS diario.atividade (
  id BIGSERIAL PRIMARY KEY,
  relatorio_id TEXT NOT NULL REFERENCES diario.relatorio(relatorio_id) ON DELETE CASCADE,
  descricao TEXT,
  observacao TEXT,
  status TEXT,
  porcentagem NUMERIC,
  total_fotos INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_diario_atividade_relatorio ON diario.atividade (relatorio_id);

CREATE TABLE IF NOT EXISTS diario.foto (
  id BIGSERIAL PRIMARY KEY,
  relatorio_id TEXT NOT NULL REFERENCES diario.relatorio(relatorio_id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  url_miniatura TEXT,
  descricao TEXT,
  origem TEXT
);
CREATE INDEX IF NOT EXISTS idx_diario_foto_relatorio ON diario.foto (relatorio_id);

-- Quantas aprovações cada passo do Approvo exige, por obra (spec seção 12).
CREATE TABLE IF NOT EXISTS contratacao_aprovacao_regras (
  projeto_id TEXT PRIMARY KEY,
  regras JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Revisão 2026-10-01: material × mão de obra (docs/superpowers/specs/2026-09-30-contratacoes-material-mao-de-obra-design.md).
-- Projeção por insumo (descrição) para separar material e mão de obra.
CREATE TABLE IF NOT EXISTS custo_projetado_insumos (
  importacao_id INTEGER NOT NULL REFERENCES custo_projetado_importacoes (id) ON DELETE CASCADE,
  codigo_etapa TEXT NOT NULL,
  descricao TEXT NOT NULL,
  custo_projetado NUMERIC NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_custo_projetado_insumos_imp ON custo_projetado_insumos (importacao_id);

-- Classificação de insumos: projeto_id NULL = empresa; da obra = ajuste por descrição.
CREATE TABLE IF NOT EXISTS insumo_classificacao (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT,
  cod_insumo BIGINT,
  descricao TEXT NOT NULL,
  definicao TEXT,
  tipo TEXT NOT NULL CHECK (tipo IN ('MATERIAL', 'MAO_DE_OBRA')),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_insumo_classificacao ON insumo_classificacao ((COALESCE(projeto_id, '')), descricao);

-- Uma etapa pode estar num grupo de material e num de mão de obra.
ALTER TABLE contratacao_grupo_etapas ADD COLUMN IF NOT EXISTS tipo TEXT;
UPDATE contratacao_grupo_etapas e SET tipo = g.tipo FROM contratacao_grupos g WHERE g.id = e.grupo_id AND e.tipo IS NULL;
DROP INDEX IF EXISTS uq_contratacao_etapa_obra;
CREATE UNIQUE INDEX IF NOT EXISTS uq_contratacao_etapa_obra_tipo
  ON contratacao_grupo_etapas (projeto_id, codigo_etapa, tipo) WHERE projeto_id IS NOT NULL;

-- Curvas de Competência e Financeira: Parâmetros de projeção por obra e etapa
CREATE TABLE IF NOT EXISTS curva_parametros_obra (
  projeto_id TEXT PRIMARY KEY REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  dias_antecedencia_padrao INTEGER NOT NULL DEFAULT 10,
  prazo_pagamento_padrao_dias INTEGER NOT NULL DEFAULT 28,
  dia_corte_medicao_mo INTEGER NOT NULL DEFAULT 20,
  dia_pagamento_mo INTEGER NOT NULL DEFAULT 5,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS curva_parametros_etapa (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  codigo_etapa TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('MATERIAL', 'MAO_DE_OBRA')),
  dias_antecedencia INTEGER,
  num_entregas INTEGER,
  tipo_pagamento TEXT DEFAULT 'DIAS',
  prazo_dias INTEGER DEFAULT 28,
  parcelas_dias INTEGER[],
  observacao TEXT,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (projeto_id, codigo_etapa, tipo)
);
CREATE INDEX IF NOT EXISTS idx_curva_param_etapa ON curva_parametros_etapa (projeto_id, codigo_etapa);

-- Curvas: retenção técnica de MO, data de fim da obra e versões salvas
ALTER TABLE curva_parametros_obra ADD COLUMN IF NOT EXISTS retencao_mo_ativa BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE curva_parametros_obra ADD COLUMN IF NOT EXISTS retencao_mo_percentual NUMERIC NOT NULL DEFAULT 5;
ALTER TABLE curva_parametros_obra ADD COLUMN IF NOT EXISTS data_fim_obra DATE;
ALTER TABLE curva_parametros_etapa ADD COLUMN IF NOT EXISTS retencao_ativa BOOLEAN;
ALTER TABLE curva_parametros_etapa ADD COLUMN IF NOT EXISTS retencao_percentual NUMERIC;
-- % de cada parcela (mesmo tamanho de parcelas_dias); nulo = parcelas iguais
ALTER TABLE curva_parametros_etapa ADD COLUMN IF NOT EXISTS parcelas_pct NUMERIC[];

CREATE TABLE IF NOT EXISTS curva_versoes (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  payload JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_curva_versoes_projeto ON curva_versoes (projeto_id, criado_em DESC);

-- Painel 9 (Teórico x Físico): INCC-DI do Banco Central (SGS 192) e mês-base do orçamento por obra
CREATE TABLE IF NOT EXISTS indices_incc (
  mes DATE PRIMARY KEY,
  variacao NUMERIC NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orcamento_reajuste_obra (
  projeto_id TEXT PRIMARY KEY REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  mes_base DATE NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Curvas, Realizado + projeção: relatório "Conciliação Financeira" do Mega (vencimento por AP), por obra.
-- Cada upload substitui o anterior do projeto.
CREATE TABLE IF NOT EXISTS pagamentos_ap (
  id SERIAL PRIMARY KEY,
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  ap INTEGER NOT NULL,
  parcela TEXT,
  tipo_documento TEXT,
  vencimento DATE,
  valor_rateado NUMERIC NOT NULL DEFAULT 0,
  pago NUMERIC NOT NULL DEFAULT 0,
  saldo NUMERIC NOT NULL DEFAULT 0,
  cod_estruturado TEXT,
  arquivo TEXT,
  importado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pagamentos_ap_projeto ON pagamentos_ap (projeto_id, ap);

-- Curvas: vínculo manual de um código do custo projetado/Mega a uma etapa do cronograma da Prevision.
-- Vale para o custo projetado e para o realizado (competência e financeiro).
CREATE TABLE IF NOT EXISTS curva_vinculo_etapa (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  codigo_origem TEXT NOT NULL,
  codigo_destino TEXT NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (projeto_id, codigo_origem)
);

-- Curvas: em quantos meses (a partir do corte) o saldo de uma etapa atrasada é apropriado. Sem linha = 1.
CREATE TABLE IF NOT EXISTS curva_atraso_etapa (
  projeto_id TEXT NOT NULL REFERENCES projetos(id_prevision) ON DELETE CASCADE,
  codigo_etapa TEXT NOT NULL,
  meses INTEGER NOT NULL CHECK (meses BETWEEN 1 AND 24),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (projeto_id, codigo_etapa)
);

-- Curvas: níveis 1 do orçamento fora das curvas (previsão e realizado). Vazio = todos considerados.
ALTER TABLE curva_parametros_obra ADD COLUMN IF NOT EXISTS niveis1_excluidos TEXT[] NOT NULL DEFAULT '{}';

-- Nome da etapa (descrição da linha N4 da planilha do custo projetado); nulo nas importações antigas.
ALTER TABLE custo_projetado_itens ADD COLUMN IF NOT EXISTS nome_etapa TEXT;

-- Catracas (CatracaView/GD4 da Autodoc): schema de dono exclusivo da coleta (server/catraca-sync.js). Somente leitura na origem.
-- IDs vindos da API ficam como TEXT (formato não documentado); employee_id é o id do colaborador no GD4.
CREATE SCHEMA IF NOT EXISTS catraca;

CREATE TABLE IF NOT EXISTS catraca.carga (
  id SERIAL PRIMARY KEY,
  iniciada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalizada_em TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'executando',
  catracas INTEGER NOT NULL DEFAULT 0,
  passagens_novas INTEGER NOT NULL DEFAULT 0,
  pessoas INTEGER NOT NULL DEFAULT 0,
  colaboradores INTEGER NOT NULL DEFAULT 0,
  erros JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS catraca.catraca (
  device_id TEXT PRIMARY KEY,
  device_project_id TEXT,
  patrimonio TEXT,
  mac TEXT,
  ip TEXT,
  tipo INTEGER,
  project_id TEXT,
  obra_nome TEXT,
  customer_id TEXT,
  customer_nome TEXT,
  cidade TEXT,
  uf TEXT,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw JSONB
);

CREATE TABLE IF NOT EXISTS catraca.catraca_dia (
  device_id TEXT NOT NULL,
  data DATE NOT NULL,
  online BOOLEAN,
  device_status TEXT,
  ultimo_contato_em TIMESTAMPTZ,
  disponibilidade_pct NUMERIC,
  fora_horario BOOLEAN,
  entradas_api INTEGER,
  saidas_api INTEGER,
  bloqueios_api INTEGER,
  coletado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, data)
);

CREATE TABLE IF NOT EXISTS catraca.passagem (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  project_id TEXT,
  log_id TEXT,
  entity_id TEXT,
  person_id TEXT,
  pessoa_nome TEXT,
  pessoa_tipo TEXT,
  evento INTEGER,
  portal_id TEXT,
  sentido TEXT,
  ocorrida_em TIMESTAMPTZ NOT NULL,
  coletado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw JSONB
);
CREATE INDEX IF NOT EXISTS idx_catraca_passagem_device_data ON catraca.passagem (device_id, ocorrida_em);
CREATE INDEX IF NOT EXISTS idx_catraca_passagem_pessoa_data ON catraca.passagem (person_id, ocorrida_em);

CREATE TABLE IF NOT EXISTS catraca.pessoa_catraca (
  device_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  nome TEXT,
  tipo INTEGER,
  employee_id BIGINT,
  person_device_id TEXT,
  bloqueado BOOLEAN,
  tem_foto BOOLEAN,
  status TEXT,
  registro_sincronizado_em TIMESTAMPTZ,
  registro_tentativas INTEGER,
  foto_sincronizada_em TIMESTAMPTZ,
  foto_tentativas INTEGER,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, person_id)
);

-- Sem CPF ou outro documento pessoal (decisão do design).
CREATE TABLE IF NOT EXISTS catraca.colaborador (
  employee_id BIGINT PRIMARY KEY,
  nome TEXT,
  empreiteira TEXT,
  funcao TEXT,
  cbo TEXT,
  status TEXT,
  ativo BOOLEAN,
  facial BOOLEAN,
  obras_vinculadas TEXT,
  registro TEXT,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Equipes das catracas (escritas pela funcionalidade de equipes do app: painel e tela do mestre).
-- Ligação da obra (catraca) com o projeto da Prevision e versão do link do mestre.
CREATE TABLE IF NOT EXISTS catraca.obra_config (
  device_id TEXT PRIMARY KEY,
  projeto_id TEXT,
  link_versao INTEGER NOT NULL DEFAULT 1,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS catraca.equipe (
  id SERIAL PRIMARY KEY,
  device_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  servico_id TEXT,
  servico_nome TEXT,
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
  alterado_por TEXT NOT NULL,
  PRIMARY KEY (device_id, person_id, desde)
);
