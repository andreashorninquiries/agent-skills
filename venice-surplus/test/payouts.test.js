import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/lib/core.js';
import { createLedger } from '../src/services/ledger.js';
import { createPayouts } from '../src/services/payouts.js';
import { createStats } from '../src/services/stats.js';

const START = 1_700_000_000_000;
const ADDRESS = `0x${'ab'.repeat(20)}`;

function setup(config = {}) {
  const db = openDb();
  let now = START;
  const ctx = {
    db, clock: () => now, services: {},
    config: { feeBps: 0, faucetMaxUusd: 100_000, payoutMinUusd: 1000, payoutMaxAgeMs: 500, ...config },
  };
  const addUser = db.prepare('INSERT INTO users (id, handle, payout_address, created_at) VALUES (?, ?, ?, ?)');
  for (const [id, address] of [['buyer', null], ['s1', ADDRESS], ['s2', ADDRESS], ['bare', null]]) addUser.run(id, id, address, START);
  const ledger = ctx.services.ledger = createLedger(ctx);
  const payouts = ctx.services.payouts = createPayouts(ctx);
  ledger.faucet('buyer', 100_000);
  const earn = (seller, uusd) => {
    const hold = ledger.hold('buyer', uusd, 'req');
    ledger.capture(hold, uusd, seller, 'req');
    ledger.closeHold(hold);
  };
  return { db, ctx, ledger, payouts, stats: createStats(ctx), earn, advance: (ms) => { now += ms; } };
}

test('pays the full balance at the minimum, once', () => {
  const { ledger, payouts, earn } = setup();
  earn('s1', 999);
  assert.deepEqual(payouts.run(), []);
  assert.equal(payouts.pending('s1').reason, 'below_minimum');
  earn('s1', 1);
  assert.equal(payouts.pending('s1').eligible, true);

  const [paid, ...rest] = payouts.run();
  assert.equal(rest.length, 0);
  assert.equal(paid.seller_id, 's1');
  assert.equal(paid.amount_uusd, 1000);
  assert.equal(paid.address, ADDRESS);
  assert.equal(paid.status, 'simulated');
  assert.equal(paid.created_at, START);
  assert.match(paid.reference, /^sim_/);

  assert.deepEqual(payouts.run(), []);
  assert.deepEqual(payouts.list('s1'), [paid]);
  assert.deepEqual(payouts.list('s2'), []);
  assert.equal(ledger.balances('s1').earned_uusd, 0);
  assert.equal(payouts.pending('s1').reason, 'nothing_earned');
  assert.deepEqual(ledger.audit(), { ok: true, problems: [] });
});

test('small balances are paid once the oldest earning exceeds the maximum age', () => {
  const { payouts, earn, advance } = setup();
  earn('s1', 10);
  advance(500);
  earn('s1', 5);
  assert.deepEqual(payouts.run(), []);
  advance(1);
  assert.equal(payouts.pending('s1').reason, 'max_age_reached');
  assert.equal(payouts.run()[0].amount_uusd, 15);

  // Earnings that were already paid do not age the next balance.
  earn('s1', 7);
  assert.equal(payouts.pending('s1').oldest_earning_at, START + 501);
  assert.deepEqual(payouts.run(), []);
});

test('a partial ledger payout consumes the oldest earnings first', () => {
  const { ledger, payouts, earn, advance } = setup();
  earn('s1', 10);
  advance(100);
  earn('s1', 10);
  ledger.payout('s1', 9, 'manual');
  assert.equal(payouts.pending('s1').oldest_earning_at, START);
  ledger.payout('s1', 1, 'manual');
  assert.equal(payouts.pending('s1').oldest_earning_at, START + 100);
});

test('sellers without an address keep their balance', () => {
  const { ledger, payouts, earn } = setup();
  earn('bare', 5000);
  assert.deepEqual(payouts.run(), []);
  assert.deepEqual(payouts.run('bare'), []);
  assert.equal(payouts.pending('bare').reason, 'no_payout_address');
  assert.equal(ledger.balances('bare').earned_uusd, 5000);
});

test('run can be limited to one seller and rejects unknown ones', () => {
  const { payouts, earn } = setup();
  earn('s1', 2000);
  earn('s2', 3000);
  assert.deepEqual(payouts.run('s2').map((p) => p.seller_id), ['s2']);
  assert.equal(payouts.pending('s1').amount_uusd, 2000);
  for (const bad of ['nobody', null, {}]) {
    assert.throws(() => payouts.run(bad), { status: 404, code: 'user_not_found' });
  }
  assert.throws(() => payouts.list('nobody'), { status: 404 });
  assert.throws(() => payouts.pending('nobody'), { status: 404 });
});

test('a failed payout record leaves the balance untouched', () => {
  const { db, ledger, payouts, earn } = setup();
  earn('s1', 2000);
  db.exec("CREATE TRIGGER refuse BEFORE INSERT ON payouts BEGIN SELECT RAISE(ABORT, 'refused'); END");
  assert.throws(() => payouts.run(), /refused/);
  assert.equal(ledger.balances('s1').earned_uusd, 2000);
});

test('stats are zero on an empty market', () => {
  const { stats } = setup();
  for (const out of [stats.overview(), stats.buyer('buyer'), stats.seller('s1')]) {
    const { simulated, ...numbers } = out;
    for (const [name, value] of Object.entries(numbers)) assert.equal(value, 0, name);
  }
  assert.equal(stats.overview().simulated, true);
});

test('stats aggregate offers, inference, compute and earnings', () => {
  const { db, stats, payouts, earn } = setup({ feeBps: 1000 });
  db.exec(`INSERT INTO models VALUES ('m1','M1','text',1000,100,10,10), ('m2','M2','text',1000,100,10,10)`);
  const offer = db.prepare(`INSERT INTO offers (id, seller_id, model_id, provider, upstream_model, input_uusd_per_mtok,
    output_uusd_per_mtok, daily_cap_uusd, status, created_at) VALUES (?, ?, ?, 'mock', 'x', 1, 1, 100, ?, 0)`);
  offer.run('o1', 's1', 'm1', 'active');
  offer.run('o2', 's2', 'm1', 'active');
  offer.run('o3', 's1', 'm2', 'paused');

  const request = db.prepare(`INSERT INTO inference_requests (id, buyer_id, api_key_id, model_id, seller_id, status,
    prompt_tokens, completion_tokens, cost_uusd, ref_cost_uusd, created_at) VALUES (?, 'buyer', 'k', 'm1', ?, ?, ?, ?, ?, ?, 0)`);
  request.run('r1', 's1', 'succeeded', 10, 20, 600, 1000);
  request.run('r2', 's2', 'partial', 5, 1, 100, 150);
  request.run('r3', 's1', 'failed', 9, 9, 0, 999);
  request.run('r4', null, 'pending', null, null, 0, 0);

  const listing = db.prepare(`INSERT INTO compute_listings (id, seller_id, title, gpu_model, gpus_per_unit, vram_gb, vcpus,
    ram_gb, disk_gb, region, price_uusd_per_hour, units_total, status, created_at)
    VALUES (?, 's1', 't', 'H100', 8, 80, 1, 1, 1, 'eu', 100, ?, ?, 0)`);
  listing.run('l1', 5, 'active');
  listing.run('l2', 3, 'active');
  listing.run('l3', 50, 'paused');
  const lease = db.prepare(`INSERT INTO compute_leases (id, listing_id, buyer_id, seller_id, units, hours, price_uusd_per_hour,
    hold_id, image, status, started_at, ends_at, cost_uusd) VALUES (?, 'l1', 'buyer', 's1', ?, 1, 100, 'h', 'i', ?, 0, 1, ?)`);
  lease.run('c1', 2, 'running', 0);
  lease.run('c2', 1, 'running', 0);
  lease.run('c3', 4, 'ended', 400);

  assert.deepEqual(stats.overview(), {
    active_offers: 2, models: 1, requests: 2, volume_uusd: 1100, inference_volume_uusd: 700, compute_volume_uusd: 400,
    ref_cost_uusd: 1150, savings_uusd: 450, gpu_units_available: 5, active_leases: 2, simulated: true,
  });
  assert.deepEqual(stats.buyer('buyer'), {
    requests: 2, prompt_tokens: 15, completion_tokens: 21, spent_uusd: 1100, inference_spent_uusd: 700,
    compute_spent_uusd: 400, ref_cost_uusd: 1150, savings_uusd: 450, leases: 3, active_leases: 2,
  });

  earn('s1', 2000); // 1800 net of the 10% fee
  payouts.run('s1');
  earn('s1', 100);
  assert.deepEqual(stats.seller('s1'), {
    active_offers: 1, active_listings: 2, requests: 1, prompt_tokens: 10, completion_tokens: 20, sales_uusd: 1000,
    inference_sales_uusd: 600, compute_sales_uusd: 400, leases: 3, active_leases: 2,
    earned_total_uusd: 1890, unpaid_uusd: 90, paid_out_uusd: 1800,
  });

  // An ended lease whose machine is not torn down yet still takes its units.
  db.exec("UPDATE compute_leases SET access_json = '{}' WHERE id = 'c3'");
  assert.equal(stats.overview().gpu_units_available, 3); // l1 is over-full here, so only l2 counts
});
