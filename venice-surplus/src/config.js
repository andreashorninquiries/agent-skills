import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

function int(env, name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = env[name];
  if (raw === undefined) return fallback;
  const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function bool(env, name, fallback) {
  const raw = env[name];
  if (raw === undefined) return fallback;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  throw new Error(`${name} must be true or false`);
}

// Error text names the source only, never the value.
function parseKey(hex, source) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${source} must be exactly 64 hex characters`);
  return Buffer.from(hex, 'hex');
}

function loadVaultKey(env) {
  if (env.SPARE_VAULT_KEY !== undefined) return parseKey(env.SPARE_VAULT_KEY, 'SPARE_VAULT_KEY');
  const file = env.SPARE_VAULT_KEY_FILE ?? 'data/vault.key';
  mkdirSync(dirname(file), { recursive: true });
  try {
    // 'wx' never overwrites: replacing an existing key would make stored seller keys unreadable.
    writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  return parseKey(readFileSync(file, 'utf8').trim(), file);
}

export function loadConfig(env = process.env) {
  return {
    port: int(env, 'SPARE_PORT', 8787, { max: 65_535 }),
    host: env.SPARE_HOST ?? '127.0.0.1',
    dbPath: env.SPARE_DB_PATH ?? 'data/spare.db',
    vaultKey: loadVaultKey(env),
    feeBps: int(env, 'SPARE_FEE_BPS', 0, { max: 10_000 }),
    faucetMaxUusd: int(env, 'SPARE_FAUCET_MAX_UUSD', 100_000_000),
    payoutMinUusd: int(env, 'SPARE_PAYOUT_MIN_UUSD', 5_000_000),
    payoutMaxAgeMs: int(env, 'SPARE_PAYOUT_MAX_AGE_MS', 259_200_000),
    allowPrivateUpstreams: bool(env, 'SPARE_ALLOW_PRIVATE_UPSTREAMS', false),
    upstreamTimeoutMs: int(env, 'SPARE_UPSTREAM_TIMEOUT_MS', 60_000, { min: 1 }),
    maxBodyBytes: int(env, 'SPARE_MAX_BODY_BYTES', 2_000_000, { min: 1 }),
    rateLimitPerMin: int(env, 'SPARE_RATE_LIMIT_PER_MIN', 120, { min: 1 }),
  };
}
