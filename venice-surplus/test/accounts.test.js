import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { openDb } from '../src/lib/core.js';
import { createAccounts } from '../src/services/accounts.js';

const ADDRESS = `0x${'aB'.repeat(20)}`;

function setup() {
  let now = 1_000;
  const ctx = { db: openDb(), clock: () => now, config: {}, services: {} };
  return { db: ctx.db, accounts: createAccounts(ctx), advance: (ms) => { now += ms; } };
}
const fails = (status, code) => (err) => err.status === status && err.code === code;

test('register returns a working key and stores only its hash', () => {
  const { db, accounts } = setup();
  const { user, api_key } = accounts.register({ handle: ' Alice ', payout_address: ADDRESS });
  assert.equal(user.handle, 'alice');
  assert.equal(user.payout_address, ADDRESS);
  assert.equal(user.created_at, 1_000);
  assert.match(api_key, /^sk-spare-/);

  const row = db.prepare('SELECT * FROM api_keys').get();
  assert.equal(row.key_hash, createHash('sha256').update(api_key).digest('hex'));
  assert.ok(!JSON.stringify(row).includes(api_key));

  const auth = accounts.authenticate(api_key);
  assert.equal(auth.user.id, user.id);
  assert.equal(auth.key.id, row.id);
  assert.ok(!('key_hash' in auth.key));
});

test('register validates input and rejects duplicate handles in any case', () => {
  const { db, accounts } = setup();
  for (const handle of [undefined, 5, '', 'ab', '-abc', 'a b c', '<script>', 'x'.repeat(33)]) {
    assert.throws(() => accounts.register({ handle }), fails(400, 'invalid_handle'));
  }
  for (const input of [undefined, null, 'x', []]) {
    assert.throws(() => accounts.register(input), fails(400, 'invalid_input'));
  }
  assert.throws(() => accounts.register({ handle: 'alice', payout_address: '0x1' }), fails(400, 'invalid_payout_address'));
  accounts.register({ handle: 'alice' });
  assert.throws(() => accounts.register({ handle: 'ALICE' }), fails(409, 'handle_taken'));
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM api_keys').get().n, 1);
});

test('authenticate rejects malformed and unknown tokens', () => {
  const { accounts } = setup();
  const { api_key } = accounts.register({ handle: 'alice' });
  const unknown = `sk-spare-${'0'.repeat(64)}`;
  for (const token of [undefined, null, {}, '', 'sk-spare-', unknown, `${api_key} `, api_key.slice(0, -1)]) {
    assert.throws(() => accounts.authenticate(token), fails(401, 'invalid_api_key'));
  }
});

test('keys can be created, listed without secrets, and revoked by their owner only', () => {
  const { accounts, advance } = setup();
  const alice = accounts.register({ handle: 'alice' });
  const bob = accounts.register({ handle: 'bob' });
  const created = accounts.createKey(alice.user.id, { name: ' ci ', spend_limit_uusd: 500 });
  assert.equal(created.name, 'ci');
  assert.equal(accounts.authenticate(created.api_key).key.id, created.id);

  const keys = accounts.listKeys(alice.user.id);
  assert.deepEqual(keys.map((k) => k.name), ['default', 'ci']);
  assert.ok(keys.every((k) => !('key_hash' in k) && !('api_key' in k)));

  assert.throws(() => accounts.revokeKey(bob.user.id, created.id), fails(404, 'key_not_found'));
  accounts.authenticate(created.api_key);
  assert.equal(accounts.revokeKey(alice.user.id, created.id).revoked_at, 1_000);
  advance(50);
  assert.equal(accounts.revokeKey(alice.user.id, created.id).revoked_at, 1_000);
  assert.throws(() => accounts.authenticate(created.api_key), fails(401, 'invalid_api_key'));
  accounts.authenticate(alice.api_key);
});

test('createKey validates its input', () => {
  const { accounts } = setup();
  const { user } = accounts.register({ handle: 'alice' });
  for (const name of [undefined, '  ', 7, 'x'.repeat(65)]) {
    assert.throws(() => accounts.createKey(user.id, { name }), fails(400, 'invalid_name'));
  }
  for (const spend_limit_uusd of [-1, 1.5, '10', NaN, 2 ** 53]) {
    assert.throws(() => accounts.createKey(user.id, { name: 'k', spend_limit_uusd }), fails(400, 'invalid_amount'));
  }
  assert.throws(() => accounts.createKey('usr_none', { name: 'k' }), fails(404, 'user_not_found'));
});

test('key budget allows spending exactly the limit and no more', () => {
  const { accounts } = setup();
  const { user } = accounts.register({ handle: 'alice' });
  const { id } = accounts.createKey(user.id, { name: 'k', spend_limit_uusd: 100 });
  accounts.addKeySpend(id, 60);
  accounts.assertKeyBudget(id, 40);
  assert.throws(() => accounts.assertKeyBudget(id, 41), fails(402, 'key_limit_exceeded'));
  accounts.revokeKey(user.id, id);
  accounts.addKeySpend(id, 40);
  assert.equal(accounts.listKeys(user.id)[1].spent_uusd, 100);
  assert.throws(() => accounts.assertKeyBudget(id, 1), fails(402, 'key_limit_exceeded'));

  const zero = accounts.createKey(user.id, { name: 'zero', spend_limit_uusd: 0 });
  assert.throws(() => accounts.assertKeyBudget(zero.id, 1), fails(402, 'key_limit_exceeded'));
  const unlimited = accounts.listKeys(user.id)[0];
  accounts.assertKeyBudget(unlimited.id, Number.MAX_SAFE_INTEGER);

  for (const amount of [-1, 0.5, '1']) {
    assert.throws(() => accounts.addKeySpend(id, amount), fails(400, 'invalid_amount'));
    assert.throws(() => accounts.assertKeyBudget(id, amount), fails(400, 'invalid_amount'));
  }
  assert.throws(() => accounts.addKeySpend('key_none', 1), fails(404, 'key_not_found'));
});

test('setPayoutAddress validates and updates', () => {
  const { accounts } = setup();
  const { user } = accounts.register({ handle: 'alice' });
  assert.equal(accounts.setPayoutAddress(user.id, ADDRESS).payout_address, ADDRESS);
  for (const address of [null, '', ADDRESS.slice(2), `${ADDRESS}0`, `${ADDRESS}\n`, `0x${'g'.repeat(40)}`]) {
    assert.throws(() => accounts.setPayoutAddress(user.id, address), fails(400, 'invalid_payout_address'));
  }
  assert.throws(() => accounts.setPayoutAddress('usr_none', ADDRESS), fails(404, 'user_not_found'));
});
