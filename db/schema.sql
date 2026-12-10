-- Esquema do banco FB Cycling (PostgreSQL / Neon)
-- Pode ser executado várias vezes sem problema (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS usuarios (
  id            serial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  nome          text NOT NULL,
  senha_hash    text NOT NULL,
  criado_em     timestamptz NOT NULL DEFAULT now()
);

-- Senha inicial precisa ser trocada no primeiro acesso
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS trocar_senha boolean NOT NULL DEFAULT true;

-- Lançamentos financeiros: escopo 'pf' (Felipe, pessoa física) ou 'pj' (FB Cycling)
CREATE TABLE IF NOT EXISTS lancamentos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escopo      text NOT NULL CHECK (escopo IN ('pf','pj')),
  data        date NOT NULL,
  tipo        text NOT NULL CHECK (tipo IN ('in','out')),
  categoria   text NOT NULL,
  descricao   text NOT NULL DEFAULT '',
  valor       numeric(12,2) NOT NULL CHECK (valor > 0),
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lancamentos_escopo_data ON lancamentos (escopo, data);

CREATE TABLE IF NOT EXISTS patrocinadores (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL,
  whatsapp      text NOT NULL DEFAULT '',
  valor_mensal  numeric(12,2) NOT NULL CHECK (valor_mensal >= 0),
  criado_em     timestamptz NOT NULL DEFAULT now()
);

-- Contrato e proposta de cada patrocinador (um de cada tipo por patrocinador)
CREATE TABLE IF NOT EXISTS arquivos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patrocinador_id  uuid NOT NULL REFERENCES patrocinadores(id) ON DELETE CASCADE,
  tipo             text NOT NULL CHECK (tipo IN ('contract','proposal')),
  nome             text NOT NULL,
  mime             text NOT NULL,
  tamanho          integer NOT NULL,
  conteudo         bytea NOT NULL,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (patrocinador_id, tipo)
);

CREATE TABLE IF NOT EXISTS provas (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data        date NOT NULL,
  nome        text NOT NULL,
  cidade      text NOT NULL DEFAULT '',
  modalidade  text NOT NULL,
  status      text NOT NULL CHECK (status IN ('Planejada','Inscrito','Concluída')),
  criado_em   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS treinos (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data          date NOT NULL,
  tipo          text NOT NULL,
  duracao_min   integer NOT NULL CHECK (duracao_min > 0),
  distancia_km  numeric(8,2) NOT NULL DEFAULT 0,
  esforco       integer NOT NULL DEFAULT 0 CHECK (esforco BETWEEN 0 AND 10),
  criado_em     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treinos_data ON treinos (data);

-- Links de "esqueci minha senha" (guarda só o hash do token; vale 1 hora, uso único)
CREATE TABLE IF NOT EXISTS redefinicoes_senha (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  integer NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expira_em   timestamptz NOT NULL,
  usado_em    timestamptz,
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS redefinicoes_usuario ON redefinicoes_senha (usuario_id, criado_em);
