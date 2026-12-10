-- Additive, idempotent migration for the existing production D1 database.
-- Do not replay historical migrations or reset EmDash data.
CREATE TABLE IF NOT EXISTS chatbot_conversations (
  id TEXT NOT NULL,
  locale TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (id, locale)
);

CREATE TABLE IF NOT EXISTS chatbot_conversation_turns (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL,
  locale TEXT NOT NULL,
  question TEXT NOT NULL CHECK (length(question) > 0),
  answer TEXT,
  sources_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(sources_json)),
  model TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered', 'error')),
  degraded INTEGER NOT NULL DEFAULT 0 CHECK (degraded IN (0, 1)),
  incomplete INTEGER NOT NULL DEFAULT 0 CHECK (incomplete IN (0, 1)),
  http_status INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at TEXT,
  FOREIGN KEY (conversation_id, locale) REFERENCES chatbot_conversations(id, locale) ON DELETE CASCADE,
  CHECK ((status = 'pending' AND completed_at IS NULL AND answer IS NULL AND http_status IS NULL)
    OR (status = 'answered' AND completed_at IS NOT NULL AND answer IS NOT NULL AND http_status = 200)
    OR (status = 'error' AND completed_at IS NOT NULL AND answer IS NULL AND http_status >= 400))
);

CREATE INDEX IF NOT EXISTS chatbot_conversations_updated ON chatbot_conversations(updated_at DESC);
CREATE INDEX IF NOT EXISTS chatbot_conversation_turns_order ON chatbot_conversation_turns(conversation_id, locale, created_at, id);
CREATE INDEX IF NOT EXISTS chatbot_conversation_turns_created ON chatbot_conversation_turns(created_at DESC);
