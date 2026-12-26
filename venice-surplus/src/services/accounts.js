import { createHash, randomBytes } from 'node:crypto';
import { AppError, newId, tx } from '../lib/core.js';

const HANDLE = /^[a-z0-9][a-z0-9_-]{2,31}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TOKEN = /^sk-spare-[0-9a-f]{64}$/;
// Everything except key_hash, which never leaves this file.
const KEY_COLUMNS = 'id, user_id, name, key_prefix, spend_limit_uusd, spent_uusd, created_at, revoked_at';

const hash = (token) => createHash('sha256').update(token).digest('hex');

function checkObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError(400, 'invalid_input', 'Expected an object');
  }
  return input;
}

function checkHandle(value) {
  const handle = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!HANDLE.test(handle)) {
    throw new AppError(400, 'invalid_handle', 'handle must be 3-32 letters, digits, "-" or "_", starting with a letter or digit');
  }
  return handle;
}

function checkAddress(value) {
  if (typeof value !== 'string' || !ADDRESS.test(value)) {
    throw new AppError(400, 'invalid_payout_address', 'payout_address must be 0x followed by 40 hex characters');
  }
  return value;
}

function checkAmount(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError(400, 'invalid_amount', `${field} must be a non-negative integer (micro-USD)`);
  }
  return value;
}

export function createAccounts(ctx) {
  const { db, clock } = ctx;

  const getUser = (id) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) throw new AppError(404, 'user_not_found', 'User not found');
    return user;
  };

  const getKey = (id) => {
    const key = db.prepare(`SELECT ${KEY_COLUMNS} FROM api_keys WHERE id = ?`).get(id);
    if (!key) throw new AppError(404, 'key_not_found', 'API key not found');
    return key;
  };

  // Returns the public key row plus the plaintext api_key, which is not recoverable later.
  // The route refuses callers whose own key has a spend limit (`fullKey`): a new key would lift that limit.
  function createKey(userId, input) {
    const { name, spend_limit_uusd } = checkObject(input);
    const label = typeof name === 'string' ? name.trim() : '';
    if (!label || label.length > 64) {
      throw new AppError(400, 'invalid_name', 'name must be 1-64 characters');
    }
    const limit = spend_limit_uusd == null ? null : checkAmount(spend_limit_uusd, 'spend_limit_uusd');
    getUser(userId);

    const id = newId('key');
    const token = `sk-spare-${randomBytes(32).toString('hex')}`;
    db.prepare(`INSERT INTO api_keys (id, user_id, name, key_hash, key_prefix, spend_limit_uusd, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, userId, label, hash(token), token.slice(0, 15), limit, clock());
    return { ...getKey(id), api_key: token };
  }

  function register(input) {
    const { handle: rawHandle, payout_address } = checkObject(input);
    const handle = checkHandle(rawHandle);
    const address = payout_address == null ? null : checkAddress(payout_address);
    return tx(db, () => {
      const id = newId('usr');
      const { changes } = db.prepare(`INSERT INTO users (id, handle, payout_address, created_at)
        VALUES (?, ?, ?, ?) ON CONFLICT(handle) DO NOTHING`).run(id, handle, address, clock());
      if (!changes) throw new AppError(409, 'handle_taken', 'That handle is already taken');
      const { api_key } = createKey(id, { name: 'default' });
      return { user: getUser(id), api_key };
    });
  }

  function authenticate(token) {
    const key = typeof token === 'string' && TOKEN.test(token)
      && db.prepare(`SELECT ${KEY_COLUMNS} FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL`).get(hash(token));
    if (!key) throw new AppError(401, 'invalid_api_key', 'Invalid or revoked API key');
    return { user: getUser(key.user_id), key };
  }

  function listKeys(userId) {
    return db.prepare(`SELECT ${KEY_COLUMNS} FROM api_keys WHERE user_id = ? ORDER BY created_at, rowid`).all(userId);
  }

  // Idempotent: revoking twice keeps the first revoked_at.
  function revokeKey(userId, id) {
    const { changes } = db.prepare(`UPDATE api_keys SET revoked_at = COALESCE(revoked_at, ?)
      WHERE id = ? AND user_id = ?`).run(clock(), id, userId);
    if (!changes) throw new AppError(404, 'key_not_found', 'API key not found');
    return getKey(id);
  }

  // A check, not a reservation: requests in flight on the same key are not counted until addKeySpend.
  function assertKeyBudget(keyId, uusd) {
    checkAmount(uusd, 'uusd');
    const { spend_limit_uusd: limit, spent_uusd: spent } = getKey(keyId);
    if (limit !== null && uusd > limit - spent) {
      throw new AppError(402, 'key_limit_exceeded', 'This request could exceed the API key spend limit');
    }
  }

  // Works on revoked keys too, so a request in flight at revocation is still recorded.
  function addKeySpend(keyId, uusd) {
    checkAmount(uusd, 'uusd');
    const { changes } = db.prepare('UPDATE api_keys SET spent_uusd = spent_uusd + ? WHERE id = ?').run(uusd, keyId);
    if (!changes) throw new AppError(404, 'key_not_found', 'API key not found');
  }

  function setPayoutAddress(userId, address) {
    checkAddress(address);
    getUser(userId);
    db.prepare('UPDATE users SET payout_address = ? WHERE id = ?').run(address, userId);
    return getUser(userId);
  }

  return {
    register, authenticate, createKey, listKeys, revokeKey, assertKeyBudget, addKeySpend, setPayoutAddress,
  };
}
