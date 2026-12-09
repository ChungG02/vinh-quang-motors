-- Additive migration: existing EmDash collections, revisions, media and settings untouched.
-- Apply to an isolated staging DB first. Production remains DISABLED after installation.
CREATE TABLE IF NOT EXISTS vq_customer_form_policy (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  calendar_valid_through TEXT,
  closed_dates_json TEXT NOT NULL DEFAULT '[]'
);
INSERT OR IGNORE INTO vq_customer_form_policy (id, enabled) VALUES (1, 0);

CREATE TABLE IF NOT EXISTS vq_customer_requests (
  id TEXT PRIMARY KEY,
  request_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('appointment','contact','question')),
  payload_json TEXT NOT NULL,
  payload_digest TEXT NOT NULL,
  ip_digest TEXT NOT NULL,
  phone_digest TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','resolved','rejected')),
  created_at INTEGER NOT NULL,
  consent_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS vq_requests_status_time ON vq_customer_requests(status, created_at);
CREATE INDEX IF NOT EXISTS vq_requests_ip_time ON vq_customer_requests(ip_digest, created_at);
CREATE INDEX IF NOT EXISTS vq_requests_phone_time ON vq_customer_requests(phone_digest, created_at);
CREATE INDEX IF NOT EXISTS vq_requests_payload_time ON vq_customer_requests(payload_digest, created_at);
