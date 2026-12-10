-- Resumable synchronization: first release only indexes vi.

CREATE TABLE IF NOT EXISTS chatbot_sync_cursors (
  locale TEXT NOT NULL
    CHECK (locale IN ('vi')),
  collection TEXT NOT NULL
    CHECK (collection IN ('pages', 'posts', 'products', 'services')),
  after_id TEXT NOT NULL DEFAULT '',
  chunk_offset INTEGER NOT NULL DEFAULT 0
    CHECK (chunk_offset >= 0),
  expected_revision_id TEXT,
  next_run_at TEXT NOT NULL DEFAULT (datetime('now')),
  lease_until TEXT,
  cycle_count INTEGER NOT NULL DEFAULT 0
    CHECK (cycle_count >= 0),
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (locale, collection)
);

INSERT OR IGNORE INTO chatbot_sync_cursors (locale, collection)
VALUES
  ('vi', 'pages'), ('vi', 'posts'), ('vi', 'products'), ('vi', 'services');

CREATE INDEX IF NOT EXISTS chatbot_sync_cursors_due
  ON chatbot_sync_cursors (next_run_at, lease_until, updated_at);
