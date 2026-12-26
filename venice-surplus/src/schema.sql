-- Money: INTEGER micro-USD (uusd). Times: INTEGER epoch ms UTC. IDs: prefixed text.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, payout_address TEXT, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE, key_prefix TEXT NOT NULL,
  spend_limit_uusd INTEGER, spent_uusd INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS ledger_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, txn_id TEXT NOT NULL, kind TEXT NOT NULL,
  account TEXT NOT NULL, amount_uusd INTEGER NOT NULL, ref TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ledger_account ON ledger_entries(account);
CREATE INDEX IF NOT EXISTS ledger_txn ON ledger_entries(txn_id);
CREATE TABLE IF NOT EXISTS holds (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  amount_uusd INTEGER NOT NULL CHECK (amount_uusd >= 0), captured_uusd INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('open','closed')), ref TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, modality TEXT NOT NULL DEFAULT 'text',
  context_tokens INTEGER NOT NULL, max_output_tokens INTEGER NOT NULL,
  ref_input_uusd_per_mtok INTEGER NOT NULL, ref_output_uusd_per_mtok INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY, seller_id TEXT NOT NULL REFERENCES users(id), model_id TEXT NOT NULL REFERENCES models(id),
  provider TEXT NOT NULL CHECK (provider IN ('mock','venice','openai_compatible')),
  base_url TEXT, upstream_model TEXT NOT NULL, encrypted_key TEXT,
  input_uusd_per_mtok INTEGER NOT NULL CHECK (input_uusd_per_mtok >= 0),
  output_uusd_per_mtok INTEGER NOT NULL CHECK (output_uusd_per_mtok >= 0),
  daily_cap_uusd INTEGER NOT NULL CHECK (daily_cap_uusd > 0),
  max_concurrency INTEGER NOT NULL DEFAULT 4,
  status TEXT NOT NULL CHECK (status IN ('active','paused','deleted')), created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS offers_model ON offers(model_id, status);
-- Daily capacity resets at 00:00 UTC. day = 'YYYY-MM-DD' (UTC).
CREATE TABLE IF NOT EXISTS offer_usage (
  offer_id TEXT NOT NULL REFERENCES offers(id), day TEXT NOT NULL,
  reserved_uusd INTEGER NOT NULL DEFAULT 0, used_uusd INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (offer_id, day));
CREATE TABLE IF NOT EXISTS offer_health (
  offer_id TEXT PRIMARY KEY REFERENCES offers(id), consecutive_failures INTEGER NOT NULL DEFAULT 0,
  open_until INTEGER NOT NULL DEFAULT 0, successes INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0,
  latency_ms_ewma REAL);
CREATE TABLE IF NOT EXISTS inference_requests (
  id TEXT PRIMARY KEY, buyer_id TEXT NOT NULL REFERENCES users(id), api_key_id TEXT NOT NULL,
  model_id TEXT NOT NULL, offer_id TEXT, seller_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed','partial')),
  prompt_tokens INTEGER, completion_tokens INTEGER, cost_uusd INTEGER NOT NULL DEFAULT 0,
  ref_cost_uusd INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, error_code TEXT,
  created_at INTEGER NOT NULL, finished_at INTEGER);
CREATE INDEX IF NOT EXISTS inf_buyer ON inference_requests(buyer_id, created_at);
CREATE INDEX IF NOT EXISTS inf_seller ON inference_requests(seller_id, created_at);
CREATE TABLE IF NOT EXISTS compute_listings (
  id TEXT PRIMARY KEY, seller_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL,
  gpu_model TEXT NOT NULL, gpus_per_unit INTEGER NOT NULL CHECK (gpus_per_unit > 0), vram_gb INTEGER NOT NULL,
  vcpus INTEGER NOT NULL, ram_gb INTEGER NOT NULL, disk_gb INTEGER NOT NULL, region TEXT NOT NULL,
  price_uusd_per_hour INTEGER NOT NULL CHECK (price_uusd_per_hour > 0), -- per unit
  units_total INTEGER NOT NULL CHECK (units_total > 0), min_hours INTEGER NOT NULL DEFAULT 1, max_hours INTEGER NOT NULL DEFAULT 168,
  status TEXT NOT NULL CHECK (status IN ('active','paused','deleted')), created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS compute_leases (
  id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES compute_listings(id),
  buyer_id TEXT NOT NULL REFERENCES users(id), seller_id TEXT NOT NULL, units INTEGER NOT NULL CHECK (units > 0),
  hours INTEGER NOT NULL CHECK (hours > 0), price_uusd_per_hour INTEGER NOT NULL, hold_id TEXT NOT NULL,
  image TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('running','ended','failed')),
  end_reason TEXT, access_json TEXT, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
  ended_at INTEGER, cost_uusd INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS leases_listing ON compute_leases(listing_id, status);
CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY, seller_id TEXT NOT NULL REFERENCES users(id), amount_uusd INTEGER NOT NULL,
  address TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('simulated')), reference TEXT NOT NULL, created_at INTEGER NOT NULL);
