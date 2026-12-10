-- Evidence-backed graph retrieval for the Vinh Quang chatbot.
--
-- The graph stays inside D1 and is derived only from published chatbot
-- chunks. Every edge keeps the chunk and revision that support it so graph
-- retrieval can reuse the existing live-revision and citation checks.

CREATE TABLE IF NOT EXISTS chatbot_graph_nodes (
  node_id TEXT PRIMARY KEY,
  locale TEXT NOT NULL,
  kind TEXT NOT NULL
    CHECK (
      kind IN (
        'document',
        'brand', 'model', 'fault_code', 'symptom', 'component', 'service', 'system'
      )
    ),
  canonical_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  collection TEXT,
  entry_id TEXT,
  source_revision_id TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (locale, kind, normalized_name)
);

CREATE INDEX IF NOT EXISTS chatbot_graph_nodes_entry
  ON chatbot_graph_nodes (locale, collection, entry_id);

CREATE TABLE IF NOT EXISTS chatbot_graph_aliases (
  locale TEXT NOT NULL,
  normalized_alias TEXT NOT NULL,
  node_id TEXT NOT NULL,
  display_alias TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (locale, normalized_alias, node_id)
);

CREATE INDEX IF NOT EXISTS chatbot_graph_aliases_node
  ON chatbot_graph_aliases (node_id);

CREATE TABLE IF NOT EXISTS chatbot_graph_edges (
  source_node_id TEXT NOT NULL,
  target_node_id TEXT NOT NULL,
  relation_type TEXT NOT NULL
    CHECK (relation_type IN ('mentions', 'co_occurs')),
  source_chunk_id TEXT NOT NULL,
  source_revision_id TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 1.0
    CHECK (confidence >= 0.0 AND confidence <= 1.0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (source_node_id <> target_node_id),
  PRIMARY KEY (
    source_node_id,
    target_node_id,
    relation_type,
    source_chunk_id
  )
);

CREATE INDEX IF NOT EXISTS chatbot_graph_edges_target
  ON chatbot_graph_edges (
    target_node_id,
    relation_type,
    source_chunk_id
  );

CREATE INDEX IF NOT EXISTS chatbot_graph_edges_source
  ON chatbot_graph_edges (
    source_node_id,
    relation_type,
    source_chunk_id
  );

CREATE INDEX IF NOT EXISTS chatbot_graph_edges_chunk
  ON chatbot_graph_edges (source_chunk_id);

-- Chunk rows are the authoritative evidence. Removing or replacing a chunk
-- must immediately make its graph edges unreachable.
CREATE TRIGGER IF NOT EXISTS chatbot_graph_chunk_delete
AFTER DELETE ON chatbot_chunks
BEGIN
  DELETE FROM chatbot_graph_edges
  WHERE source_chunk_id = old.chunk_id;
END;

CREATE TRIGGER IF NOT EXISTS chatbot_graph_chunk_id_update
AFTER UPDATE OF chunk_id ON chatbot_chunks
WHEN old.chunk_id <> new.chunk_id
BEGIN
  DELETE FROM chatbot_graph_edges
  WHERE source_chunk_id = old.chunk_id;
END;

CREATE TRIGGER IF NOT EXISTS chatbot_graph_node_delete
AFTER DELETE ON chatbot_graph_nodes
BEGIN
  DELETE FROM chatbot_graph_aliases
  WHERE node_id = old.node_id;

  DELETE FROM chatbot_graph_edges
  WHERE source_node_id = old.node_id
     OR target_node_id = old.node_id;
END;

-- Existing chunks are indexed incrementally by the five-minute Worker cron.
CREATE TABLE IF NOT EXISTS chatbot_graph_backfill_cursor (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  after_chunk_id TEXT NOT NULL DEFAULT '',
  next_run_at TEXT NOT NULL DEFAULT (datetime('now')),
  lease_until TEXT,
  cycle_count INTEGER NOT NULL DEFAULT 0
    CHECK (cycle_count >= 0),
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO chatbot_graph_backfill_cursor (id)
VALUES (1);
