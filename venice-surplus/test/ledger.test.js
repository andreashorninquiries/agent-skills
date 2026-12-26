import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, tx } from '../src/lib/core.js';
import { createLedger } from '../src/services/ledger.js';

const NOW = 1_700_000_000_000;

function setup(config = {}) {
  const db = openDb();
  for (const id of ['buyer', 'seller']) {
    db.prepare('INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)').run(id, id, NOW);
  }
  const ctx = { db, clock: () => NOW, config: { feeBps: 0, faucetMaxUusd: 100_000_000, ...config }, services: {} };
  const ledger = createLedger(ctx);
  const fees = () => db.prepare("SELECT COALESCE(SUM(amount_uusd), 0) AS n FROM ledger_entries WHERE account = 'platform:fees'").get().n;
  const assertClean = () => assert.deepEqual(ledger.audit(), { ok: true, problems: [] });
  return { db, ledger, fees, assertClean };
}

const bal = (available_uusd, held_uusd = 0, earned_uusd = 0) => ({ available_uusd, held_uusd, earned_uusd });
const fails = (fn, status, code) => assert.throws(fn, (e) => {
  assert.equal(e.status, status, e.stack);
  assert.equal(e.code, code);
  return true;
});

test('faucet credits available and enforces its limit', () => {
  const { ledger, assertClean } = setup({ faucetMaxUusd: 1000 });
  assert.deepEqual(ledger.balances('buyer'), bal(0));
  assert.deepEqual(ledger.faucet('buyer', 1000), bal(1000));
  fails(() => ledger.faucet('buyer', 1001), 400, 'faucet_limit_exceeded');
  fails(() => ledger.faucet('nobody', 1), 404, 'user_not_found');
  assert.deepEqual(ledger.balances('buyer'), bal(1000));
  assertClean();
});

test('hold, several captures, close returns the remainder', () => {
  const { ledger, assertClean } = setup();
  ledger.faucet('buyer', 1000);
  const id = ledger.hold('buyer', 600, 'req_1');
  assert.deepEqual(ledger.balances('buyer'), bal(400, 600));
  assertClean();
  ledger.capture(id, 100, 'seller', 'req_1');
  ledger.capture(id, 150, 'seller', 'req_1');
  assert.deepEqual(ledger.balances('buyer'), bal(400, 350));
  assert.deepEqual(ledger.balances('seller'), bal(0, 0, 250));
  assertClean();
  assert.equal(ledger.closeHold(id), 350);
  assert.deepEqual(ledger.balances('buyer'), bal(750));
  assertClean();
});

test('hold beyond the available balance fails and changes nothing', () => {
  const { db, ledger, assertClean } = setup();
  ledger.faucet('buyer', 100);
  fails(() => ledger.hold('buyer', 101, 'r'), 402, 'insufficient_balance');
  ledger.hold('buyer', 60, 'r');
  fails(() => ledger.hold('buyer', 41, 'r'), 402, 'insufficient_balance');
  ledger.hold('buyer', 40, 'r');
  assert.deepEqual(ledger.balances('buyer'), bal(0, 100));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM holds').get().n, 2);
  assertClean();
});

test('earnings are not spendable as available balance', () => {
  const { ledger } = setup();
  ledger.faucet('buyer', 100);
  ledger.capture(ledger.hold('buyer', 100, 'r'), 100, 'seller', 'r');
  fails(() => ledger.hold('seller', 1, 'r'), 402, 'insufficient_balance');
});

test('over-capture fails, including cumulatively and from other holds', () => {
  const { ledger, assertClean } = setup();
  ledger.faucet('buyer', 1000);
  const id = ledger.hold('buyer', 100, 'a');
  ledger.hold('buyer', 500, 'b');
  fails(() => ledger.capture(id, 101, 'seller', 'a'), 409, 'capture_exceeds_hold');
  ledger.capture(id, 70, 'seller', 'a');
  fails(() => ledger.capture(id, 31, 'seller', 'a'), 409, 'capture_exceeds_hold');
  ledger.capture(id, 30, 'seller', 'a');
  fails(() => ledger.capture(id, 1, 'seller', 'a'), 409, 'capture_exceeds_hold');
  assert.deepEqual(ledger.balances('seller'), bal(0, 0, 100));
  assert.equal(ledger.closeHold(id), 0);
  assertClean();
});

test('double close releases once; a closed hold cannot be captured', () => {
  const { ledger, assertClean } = setup();
  ledger.faucet('buyer', 100);
  const id = ledger.hold('buyer', 80, 'r');
  assert.equal(ledger.closeHold(id), 80);
  assert.equal(ledger.closeHold(id), 0);
  assert.deepEqual(ledger.balances('buyer'), bal(100));
  fails(() => ledger.capture(id, 1, 'seller', 'r'), 409, 'hold_closed');
  fails(() => ledger.closeHold('hold_missing'), 404, 'hold_not_found');
  fails(() => ledger.capture('hold_missing', 1, 'seller', 'r'), 404, 'hold_not_found');
  assertClean();
});

test('fees round down and always add up to the charge', () => {
  const { ledger, fees, assertClean } = setup({ feeBps: 250 });
  ledger.faucet('buyer', 10_000);
  const id = ledger.hold('buyer', 10_000, 'r');
  const cases = [[1, 0], [39, 0], [40, 1], [79, 1], [80, 2], [999, 24]];
  for (const [charge, fee] of cases) {
    assert.deepEqual(ledger.capture(id, charge, 'seller', 'r'),
      { charged_uusd: charge, seller_uusd: charge - fee, fee_uusd: fee });
  }
  assert.equal(fees(), 28);
  assert.equal(ledger.balances('seller').earned_uusd, 1238 - 28);
  assertClean();
});

test('fee is exact for amounts whose product exceeds the safe integer range', () => {
  const amount = 9_000_000_000_000_001;
  const { ledger, fees, assertClean } = setup({ feeBps: 9999, faucetMaxUusd: Number.MAX_SAFE_INTEGER });
  ledger.faucet('buyer', amount);
  ledger.capture(ledger.hold('buyer', amount, 'r'), amount, 'seller', 'r');
  assert.equal(fees(), 8_999_100_000_000_000);
  assert.equal(ledger.balances('seller').earned_uusd, 900_000_000_001);
  assertClean();
});

test('zero-value holds and captures are valid for free offers', () => {
  const { ledger, assertClean } = setup();
  const id = ledger.hold('buyer', 0, 'free');
  ledger.capture(id, 0, 'seller', 'free');
  assert.equal(ledger.closeHold(id), 0);
  assert.deepEqual(ledger.history('buyer'), []);
  assertClean();
});

test('invalid amounts are rejected everywhere', () => {
  const { ledger, assertClean } = setup();
  ledger.faucet('buyer', 100);
  const id = ledger.hold('buyer', 50, 'r');
  for (const bad of [-1, 1.5, NaN, Infinity, '10', null, undefined, 10n, Number.MAX_SAFE_INTEGER + 1]) {
    for (const fn of [
      () => ledger.faucet('buyer', bad),
      () => ledger.hold('buyer', bad, 'r'),
      () => ledger.capture(id, bad, 'seller', 'r'),
      () => ledger.payout('seller', bad, 'r'),
    ]) fails(fn, 400, 'invalid_amount');
  }
  fails(() => ledger.faucet('buyer', 0), 400, 'invalid_amount');
  fails(() => ledger.payout('seller', 0, 'r'), 400, 'invalid_amount');
  assert.deepEqual(ledger.balances('buyer'), bal(50, 50));
  assertClean();
});

test('payout moves earnings out and cannot exceed them', () => {
  const { ledger, assertClean } = setup();
  ledger.faucet('buyer', 100);
  ledger.capture(ledger.hold('buyer', 100, 'r'), 100, 'seller', 'r');
  fails(() => ledger.payout('seller', 101, 'p'), 402, 'insufficient_earnings');
  assert.deepEqual(ledger.payout('seller', 60, 'p'), bal(0, 0, 40));
  fails(() => ledger.payout('seller', 41, 'p'), 402, 'insufficient_earnings');
  assertClean();
});

test('ledger changes roll back with an enclosing transaction', () => {
  const { db, ledger, assertClean } = setup();
  ledger.faucet('buyer', 100);
  const id = ledger.hold('buyer', 50, 'r');
  assert.throws(() => tx(db, () => {
    ledger.capture(id, 50, 'seller', 'r');
    ledger.closeHold(id);
    throw new Error('later step failed');
  }), /later step failed/);
  assert.deepEqual(ledger.balances('buyer'), bal(50, 50));
  assert.deepEqual(ledger.balances('seller'), bal(0));
  assertClean();
});

test('history is newest first, limited, and shows only own entries', () => {
  const { ledger } = setup();
  ledger.faucet('buyer', 100);
  ledger.capture(ledger.hold('buyer', 100, 'req'), 100, 'seller', 'req');
  assert.deepEqual(ledger.history('buyer').map((e) => e.kind), ['capture', 'hold', 'hold', 'faucet']);
  assert.equal(ledger.history('buyer', { limit: 2 }).length, 2);
  const [earning, ...rest] = ledger.history('seller');
  assert.equal(rest.length, 0);
  assert.equal(earning.account, 'user:seller:earned');
  assert.equal(earning.amount_uusd, 100);
  assert.equal(earning.ref, 'req');
  assert.equal(earning.created_at, NOW);
  fails(() => ledger.history('buyer', { limit: -1 }), 400, 'invalid_limit');
});

test('audit detects tampering', () => {
  const cases = [
    ['UPDATE ledger_entries SET amount_uusd = amount_uusd + 1 WHERE id = 2', /sums to 1/],
    ['UPDATE holds SET captured_uusd = 5', /open holds total 45/],
    ['UPDATE holds SET captured_uusd = 51', /invalid captured amount/],
    ["UPDATE holds SET status = 'closed'", /open holds total 0/],
    [`INSERT INTO ledger_entries (txn_id, kind, account, amount_uusd, created_at)
      VALUES ('x', 'bad', 'user:seller:earned', -7, 0), ('x', 'bad', 'platform:fees', 7, 0)`, /earned is negative: -7/],
  ];
  for (const [sql, expected] of cases) {
    const { db, ledger, assertClean } = setup();
    ledger.faucet('buyer', 100);
    ledger.hold('buyer', 50, 'r');
    assertClean();
    db.exec(sql);
    const result = ledger.audit();
    assert.equal(result.ok, false);
    assert.match(result.problems.join('\n'), expected);
  }
});
