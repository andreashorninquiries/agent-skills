import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config.js';
import { createVault } from '../src/services/vault.js';

const HEX = 'ab'.repeat(32);
const vaultWith = (vaultKey) => createVault({ config: { vaultKey } });
const decryptFailed = { status: 500, code: 'vault_decrypt_failed' };

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'spare-vault-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('vault round-trips text, including empty and unicode', () => {
  const vault = vaultWith(randomBytes(32));
  for (const text of ['sk-secret', '', 'clé-密钥-🔑', 'x'.repeat(10_000)]) {
    assert.equal(vault.decrypt(vault.encrypt(text)), text);
  }
});

test('blobs are versioned, randomised and hide the plaintext', () => {
  const vault = vaultWith(randomBytes(32));
  const a = vault.encrypt('sk-secret');
  assert.match(a, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.notEqual(a, vault.encrypt('sk-secret'));
  assert.ok(!a.includes('sk-secret') && !a.includes(Buffer.from('sk-secret').toString('base64url')));
});

test('decrypt rejects tampering in every part, truncated tags and malformed input', () => {
  const vault = vaultWith(randomBytes(32));
  const parts = vault.encrypt('sk-secret').split('.');
  for (const i of [1, 2, 3]) {
    const bytes = Buffer.from(parts[i], 'base64url');
    bytes[0] ^= 1;
    assert.throws(() => vault.decrypt(parts.with(i, bytes.toString('base64url')).join('.')), decryptFailed);
  }
  const shortTag = Buffer.from(parts[2], 'base64url').subarray(0, 4).toString('base64url');
  assert.throws(() => vault.decrypt(parts.with(2, shortTag).join('.')), decryptFailed);
  assert.throws(() => vault.decrypt(parts.with(0, 'v2').join('.')), decryptFailed);
  for (const bad of ['', 'v1', 'v1...', 'garbage', null, undefined, 5]) {
    assert.throws(() => vault.decrypt(bad), decryptFailed);
  }
});

test('decrypt fails with a different key', () => {
  const blob = vaultWith(randomBytes(32)).encrypt('sk-secret');
  assert.throws(() => vaultWith(randomBytes(32)).decrypt(blob), decryptFailed);
});

test('vault rejects bad keys and non-string plaintext', () => {
  for (const key of [undefined, HEX, randomBytes(16)]) assert.throws(() => vaultWith(key), /32-byte/);
  assert.throws(() => vaultWith(randomBytes(32)).encrypt(undefined), TypeError);
});

test('loadConfig returns contract defaults', () => {
  assert.deepEqual(loadConfig({ SPARE_VAULT_KEY: HEX }), {
    port: 8787, host: '127.0.0.1', dbPath: 'data/spare.db', vaultKey: Buffer.from(HEX, 'hex'),
    feeBps: 0, faucetMaxUusd: 100_000_000, payoutMinUusd: 5_000_000, payoutMaxAgeMs: 259_200_000,
    allowPrivateUpstreams: false, upstreamTimeoutMs: 60_000, maxBodyBytes: 2_000_000, rateLimitPerMin: 120,
  });
});

test('loadConfig applies and validates environment overrides', () => {
  const load = (extra) => loadConfig({ SPARE_VAULT_KEY: HEX, ...extra });
  const config = load({ SPARE_PORT: '0', SPARE_FEE_BPS: '250', SPARE_ALLOW_PRIVATE_UPSTREAMS: 'true' });
  assert.deepEqual([config.port, config.feeBps, config.allowPrivateUpstreams], [0, 250, true]);
  for (const bad of [
    { SPARE_PORT: '70000' }, { SPARE_PORT: '' }, { SPARE_FEE_BPS: '10001' }, { SPARE_FEE_BPS: '1.5' },
    { SPARE_MAX_BODY_BYTES: '-1' }, { SPARE_FAUCET_MAX_UUSD: '9007199254740993' },
    { SPARE_ALLOW_PRIVATE_UPSTREAMS: 'yes' },
  ]) assert.throws(() => load(bad), new RegExp(Object.keys(bad)[0]));
});

test('an invalid SPARE_VAULT_KEY fails without echoing it', () => {
  for (const bad of ['', 'topsecret', `${HEX}00`]) {
    assert.throws(() => loadConfig({ SPARE_VAULT_KEY: bad }), {
      message: 'SPARE_VAULT_KEY must be exactly 64 hex characters',
    });
  }
});

test('a missing vault key is generated once with mode 0600 and reused', (t) => {
  const file = join(tempDir(t), 'nested', 'vault.key');
  const first = loadConfig({ SPARE_VAULT_KEY_FILE: file }).vaultKey;
  assert.equal(first.length, 32);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(readFileSync(file, 'utf8'), first.toString('hex'));
  assert.deepEqual(loadConfig({ SPARE_VAULT_KEY_FILE: file }).vaultKey, first);
});

test('a corrupt key file is an error and is left untouched', (t) => {
  const file = join(tempDir(t), 'vault.key');
  writeFileSync(file, 'corrupt');
  assert.throws(() => loadConfig({ SPARE_VAULT_KEY_FILE: file }), /64 hex/);
  assert.equal(readFileSync(file, 'utf8'), 'corrupt');
});
