-- Estrutura do banco D1 do sistema de estoque.
CREATE TABLE IF NOT EXISTS docs (
  col TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  atualizado INTEGER NOT NULL,
  PRIMARY KEY (col, id)
);

CREATE TABLE IF NOT EXISTS fotos (
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL,
  dados TEXT NOT NULL,
  criado INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tentativas (
  ip TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  ate INTEGER NOT NULL
);
