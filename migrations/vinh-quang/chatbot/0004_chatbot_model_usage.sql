-- Privacy-preserving model usage measurements for chatbot comparisons.
--
-- Question text and answer text are deliberately not stored. A normalized
-- SHA-256 question hash is enough to confirm that two models answered the
-- same test question without retaining visitor content.

CREATE TABLE IF NOT EXISTS chatbot_model_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL UNIQUE,
  question_hash TEXT NOT NULL
    CHECK (length(question_hash) = 64),
  model TEXT NOT NULL,
  provider TEXT NOT NULL,
  locale TEXT NOT NULL,
  prompt_tokens INTEGER
    CHECK (prompt_tokens IS NULL OR prompt_tokens >= 0),
  completion_tokens INTEGER
    CHECK (completion_tokens IS NULL OR completion_tokens >= 0),
  total_tokens INTEGER
    CHECK (total_tokens IS NULL OR total_tokens >= 0),
  usage_complete INTEGER NOT NULL DEFAULT 0
    CHECK (usage_complete IN (0, 1)),
  duration_ms INTEGER NOT NULL
    CHECK (duration_ms >= 0),
  status TEXT NOT NULL
    CHECK (status IN ('success', 'fallback')),
  finish_reason TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 1
    CHECK (attempt_count >= 1),
  timed_out INTEGER NOT NULL DEFAULT 0
    CHECK (timed_out IN (0, 1)),
  truncated INTEGER NOT NULL DEFAULT 0
    CHECK (truncated IN (0, 1)),
  source_count INTEGER NOT NULL DEFAULT 0
    CHECK (source_count >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    usage_complete = 0 OR (
      prompt_tokens IS NOT NULL AND
      completion_tokens IS NOT NULL AND
      total_tokens IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS chatbot_model_usage_model_latest
  ON chatbot_model_usage (model, id DESC);

CREATE INDEX IF NOT EXISTS chatbot_model_usage_question_model
  ON chatbot_model_usage (question_hash, model, id DESC);
