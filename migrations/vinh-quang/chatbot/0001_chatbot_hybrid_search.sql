-- Vinh Quang chatbot storage and locale-filtered full-text index.
--
-- The base table already exists in production. Keeping its complete,
-- idempotent definition here makes fresh local/staging databases reproducible.

CREATE TABLE IF NOT EXISTS chatbot_chunks (
  chunk_id TEXT PRIMARY KEY,

  collection TEXT NOT NULL
    CHECK (
      collection IN (
        'pages',
        'posts',
        'products',
        'services'
      )
    ),

  entry_id TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'vi',
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  heading TEXT,
  body TEXT NOT NULL,
  source_url TEXT NOT NULL,

  chunk_index INTEGER NOT NULL
    CHECK (chunk_index >= 0),

  content_hash TEXT NOT NULL,
  source_revision_id TEXT,

  indexed_at TEXT NOT NULL
    DEFAULT (datetime('now')),

  updated_at TEXT NOT NULL
    DEFAULT (datetime('now')),

  UNIQUE (
    collection,
    entry_id,
    locale,
    chunk_index
  )
);

CREATE INDEX IF NOT EXISTS chatbot_chunks_entry_revision
  ON chatbot_chunks (
    collection,
    entry_id,
    locale,
    source_revision_id
  );

-- Standalone FTS5, same rowid as authoritative chunks. Fold đ/Đ explicitly;
-- unicode61 removes remaining Vietnamese diacritics without English stemming.
CREATE VIRTUAL TABLE IF NOT EXISTS chatbot_chunks_fts USING fts5(title,heading,body,tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_insert AFTER INSERT ON chatbot_chunks BEGIN
 INSERT INTO chatbot_chunks_fts(rowid,title,heading,body) VALUES(new.rowid,replace(replace(new.title,'đ','d'),'Đ','D'),replace(replace(new.heading,'đ','d'),'Đ','D'),replace(replace(new.body,'đ','d'),'Đ','D'));
END;
CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_delete AFTER DELETE ON chatbot_chunks BEGIN
 DELETE FROM chatbot_chunks_fts WHERE rowid=old.rowid;
END;
CREATE TRIGGER IF NOT EXISTS chatbot_chunks_fts_update AFTER UPDATE OF title,heading,body ON chatbot_chunks BEGIN
 DELETE FROM chatbot_chunks_fts WHERE rowid=old.rowid;
 INSERT INTO chatbot_chunks_fts(rowid,title,heading,body) VALUES(new.rowid,replace(replace(new.title,'đ','d'),'Đ','D'),replace(replace(new.heading,'đ','d'),'Đ','D'),replace(replace(new.body,'đ','d'),'Đ','D'));
END;
INSERT INTO chatbot_chunks_fts(rowid,title,heading,body)
 SELECT c.rowid,replace(replace(c.title,'đ','d'),'Đ','D'),replace(replace(c.heading,'đ','d'),'Đ','D'),replace(replace(c.body,'đ','d'),'Đ','D') FROM chatbot_chunks c WHERE NOT EXISTS (SELECT 1 FROM chatbot_chunks_fts f WHERE f.rowid=c.rowid);
