-- Separate public request quota; no CMS/customer data changed.
CREATE TABLE IF NOT EXISTS chatbot_daily_budget (
 day TEXT PRIMARY KEY,
 used INTEGER NOT NULL DEFAULT 0 CHECK(used >= 0)
);
