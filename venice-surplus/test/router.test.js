import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/lib/core.js';
import { createHealth } from '../src/services/health.js';
import { createRouter } from '../src/services/router.js';

const offer = (id, input, output, extra = {}) => ({
  id, seller_id: `s_${id}`, input_uusd_per_mtok: input, output_uusd_per_mtok: output, max_concurrency: 4, ...extra,
});

function setup(t, offers = [offer('a', 1, 1)]) {
  const db = openDb();
  t.after(() => db.close());
  db.exec(`INSERT INTO users VALUES ('u', 'u', NULL, 0);
    INSERT INTO models VALUES ('m', 'm', 'text', 1000, 1000, 1, 1)`);
  const insert = db.prepare(`INSERT INTO offers
    VALUES (?, 'u', 'm', 'mock', NULL, 'mock', NULL, 1, 1, 1, 4, 'active', 0)`);
  for (const o of offers) insert.run(o.id);

  let now = 1_000_000;
  const ctx = { db, clock: () => now, services: {} };
  const side = (price, tokens) => Math.ceil((price * tokens) / 1_000_000);
  ctx.services.offers = { candidates: (id) => (id === 'm' ? offers : []) };
  ctx.services.metering = {
    cost: (o, p, c) => side(o.input_uusd_per_mtok, p) + side(o.output_uusd_per_mtok, c),
  };
  ctx.services.health = createHealth(ctx);
  const router = createRouter(ctx);
  const rank = (opts) =>
    router.rank('m', { promptTokens: 1_000_000, maxTokens: 1_000_000, ...opts }).map((o) => o.id);
  return { ctx, health: ctx.services.health, router, rank, advance: (ms) => { now += ms; } };
}

const fail = (health, times) => { for (let i = 0; i < times; i++) health.failure('a'); };

test('circuit opens on the third consecutive failure for 30s', (t) => {
  const { health, advance } = setup(t);
  fail(health, 2);
  assert.equal(health.isAvailable('a'), true);
  fail(health, 1);
  assert.equal(health.isAvailable('a'), false);
  assert.equal(health.acquire('a', 4), false);
  advance(29_999);
  assert.equal(health.isAvailable('a'), false);
  advance(1);
  assert.equal(health.isAvailable('a'), true);
});

test('a success resets the consecutive count', (t) => {
  const { health } = setup(t);
  fail(health, 2);
  health.success('a', 10);
  fail(health, 2);
  assert.equal(health.snapshot('a').state, 'closed');
});

test('only one probe runs after the cooldown, and checking does not consume it', (t) => {
  const { health, advance } = setup(t);
  fail(health, 3);
  advance(30_000);
  for (let i = 0; i < 3; i++) assert.equal(health.isAvailable('a'), true);
  assert.equal(health.acquire('a', 4), true);
  assert.equal(health.isAvailable('a'), false);
  assert.equal(health.acquire('a', 4), false);

  // An abandoned probe (no outcome) frees the way for another one.
  health.releaseSlot('a');
  assert.equal(health.acquire('a', 4), true);
  health.success('a', 5);
  assert.equal(health.acquire('a', 4), true);
});

test('failed probes double the cooldown up to 10 minutes', (t) => {
  const { health, advance, ctx } = setup(t);
  fail(health, 3);
  const waits = [];
  for (let i = 0; i < 7; i++) {
    const wait = health.snapshot('a').open_until - ctx.clock();
    waits.push(wait);
    advance(wait);
    assert.equal(health.acquire('a', 4), true);
    health.failure('a');
    health.releaseSlot('a');
  }
  assert.deepEqual(waits, [30_000, 60_000, 120_000, 240_000, 480_000, 600_000, 600_000]);
});

test('late failures while open are counted but do not extend the cooldown', (t) => {
  const { health } = setup(t);
  fail(health, 3);
  const { open_until } = health.snapshot('a');
  fail(health, 2);
  assert.equal(health.snapshot('a').open_until, open_until);
  assert.equal(health.snapshot('a').failures, 5);
});

test('breaker state survives a restart', (t) => {
  const { health, ctx } = setup(t);
  fail(health, 3);
  assert.equal(createHealth(ctx).isAvailable('a'), false);
});

test('latency is a moving average that ignores invalid samples', (t) => {
  const { health } = setup(t);
  assert.equal(health.snapshot('a').latency_ms_ewma, null);
  health.success('a', 100);
  health.success('a', 200);
  health.success('a', NaN);
  assert.equal(health.snapshot('a').latency_ms_ewma, 120);
  assert.equal(health.snapshot('a').successes, 3);
});

test('slots respect the maximum and never go negative', (t) => {
  const { health } = setup(t);
  health.releaseSlot('a');
  assert.equal(health.acquire('a', 2), true);
  assert.equal(health.acquire('a', 2), true);
  assert.equal(health.acquire('a', 2), false);
  health.releaseSlot('a');
  assert.equal(health.acquire('a', 2), true);
});

test('ranking uses expected cost for the request shape', (t) => {
  const { rank, router } = setup(t, [offer('a', 10, 100), offer('b', 50, 20)]);
  assert.deepEqual(rank({ maxTokens: 0 }), ['a', 'b']);
  assert.deepEqual(rank(), ['b', 'a']);
  assert.equal(router.rank('m', { promptTokens: 1_000_000, maxTokens: 0 })[0].expected_cost_uusd, 10);
});

test('ties go to the lower latency, then the id', (t) => {
  const { rank, health } = setup(t, [offer('d', 5, 5), offer('c', 5, 5), offer('b', 5, 5), offer('a', 5, 5)]);
  health.success('c', 50);
  health.success('d', 20);
  assert.deepEqual(rank(), ['d', 'c', 'a', 'b']);
});

test('own, unhealthy and saturated offers are skipped', (t) => {
  const { rank, health } = setup(t, [
    offer('a', 1, 1), offer('b', 2, 2, { seller_id: 'me' }), offer('c', 3, 3, { max_concurrency: 1 }), offer('d', 4, 4),
  ]);
  assert.deepEqual(rank({ excludeSellerId: 'me' }), ['a', 'c', 'd']);
  fail(health, 3);
  health.acquire('c', 1);
  assert.deepEqual(rank({ excludeSellerId: 'me' }), ['d']);
});

test('max_price is an inclusive ceiling per side', (t) => {
  const { rank } = setup(t, [offer('a', 10, 100), offer('b', 50, 20)]);
  assert.deepEqual(rank({ max_price: { input_uusd_per_mtok: 10 } }), ['a']);
  assert.deepEqual(rank({ max_price: { output_uusd_per_mtok: 20 } }), ['b']);
  assert.deepEqual(rank({ max_price: { input_uusd_per_mtok: 10, output_uusd_per_mtok: 20 } }), []);
});

test('invalid input is rejected and an unknown model has no candidates', (t) => {
  const { rank, router } = setup(t);
  const bad = [
    { promptTokens: -1 }, { maxTokens: 1.5 }, { max_price: 5 }, { max_price: [] },
    { max_price: { input_uusd_per_mtok: '5' } }, { max_price: { prompt: 5 } },
  ];
  for (const opts of bad) assert.throws(() => rank(opts), { status: 400, code: 'invalid_request' });
  assert.deepEqual(router.rank('nope', { promptTokens: 1, maxTokens: 1 }), []);
});
