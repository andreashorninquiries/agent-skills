import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError, openDb } from '../src/lib/core.js';
import { createLeases } from '../src/services/leases.js';
import { createProvisioner } from '../src/services/provisioner.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const PRICE = 1_000_000;

// In-memory stand-in for the ledger contract.
function fakeLedger(available) {
  const holds = new Map();
  const state = { available, earned: 0, holds };
  return Object.assign(state, {
    hold(_user, uusd) {
      if (uusd > state.available) throw new AppError(402, 'insufficient_balance', 'Insufficient balance');
      state.available -= uusd;
      const id = `hold_${holds.size}`;
      holds.set(id, { left: uusd, open: true });
      return id;
    },
    capture(id, uusd) {
      const h = holds.get(id);
      assert.ok(h.open && uusd <= h.left, 'capture must fit an open hold');
      h.left -= uusd;
      state.earned += uusd;
    },
    closeHold(id) {
      const h = holds.get(id);
      if (!h.open) return;
      h.open = false;
      state.available += h.left;
    },
  });
}

function setup(t, { balance = 1_000_000_000, listing = {} } = {}) {
  const db = openDb();
  t.after(() => db.close());
  let now = 1_700_000_000_000;
  for (const id of ['seller', 'buyer', 'other']) {
    db.prepare('INSERT INTO users (id, handle, created_at) VALUES (?, ?, ?)').run(id, id, now);
  }
  const l = { price: PRICE, units: 4, min: 1, max: 24, status: 'active', ...listing };
  db.prepare(`INSERT INTO compute_listings (id, seller_id, title, gpu_model, gpus_per_unit, vram_gb, vcpus, ram_gb,
    disk_gb, region, price_uusd_per_hour, units_total, min_hours, max_hours, status, created_at)
    VALUES ('gpu', 'seller', 'Box', 'H100', 1, 80, 8, 64, 500, 'eu', ?, ?, ?, ?, ?, ?)`)
    .run(l.price, l.units, l.min, l.max, l.status, now);
  const ledger = fakeLedger(balance);
  const ctx = { db, clock: () => now, services: { ledger, provisioner: createProvisioner() } };
  const leases = createLeases(ctx);
  return {
    db, ctx, ledger, leases, balance,
    advance: (ms) => { now += ms; },
    start: (over = {}, user = 'buyer') =>
      leases.start(user, { listing_id: 'gpu', units: 1, hours: 2, image: 'ubuntu:24.04', ...over }),
  };
}

const code = (c, status) => (e) => e instanceof AppError && e.code === c && (!status || e.status === status);

test('start holds the full price and returns simulated access to the buyer only', (t) => {
  const s = setup(t);
  const lease = s.start({ units: 2, hours: 3 });
  assert.equal(lease.status, 'running');
  assert.equal(lease.max_cost_uusd, 6 * PRICE);
  assert.equal(s.ledger.available, s.balance - 6 * PRICE);
  assert.equal(lease.access.simulated, true);
  assert.match(lease.access.ssh_command, /^ssh renter@[a-z0-9-]+\.compute\.invalid$/);
  const sold = s.leases.listForSeller('seller')[0];
  assert.equal(sold.role, 'seller');
  for (const field of ['buyer_id', 'hold_id', 'access', 'access_json']) assert.ok(!(field in sold), field);
  assert.ok(!('seller_id' in lease));
  assert.deepEqual(s.leases.listForBuyer('buyer').map((l) => l.id), [lease.id]);
  assert.deepEqual(s.leases.listForBuyer('other'), []);
});

test('units cannot be oversold and are freed when a lease stops', (t) => {
  const s = setup(t);
  const first = s.start({ units: 3 });
  const held = s.ledger.available;
  assert.throws(() => s.start({ units: 2 }, 'other'), code('units_unavailable', 409));
  assert.equal(s.ledger.available, held);
  s.start({ units: 1 }, 'other');
  assert.throws(() => s.start(), code('units_unavailable'));
  s.leases.stop('buyer', first.id);
  assert.equal(s.start({ units: 3 }).status, 'running');
});

test('a unit whose lease expired is available without an explicit sweep', (t) => {
  const s = setup(t);
  const old = s.start({ units: 4 });
  s.advance(2 * HOUR);
  assert.equal(s.start({ units: 4 }).status, 'running');
  assert.equal(s.leases.get('buyer', old.id).end_reason, 'expired');
});

test('early stop bills each started minute, rounded up, and returns the rest', (t) => {
  for (const [elapsed, minutes] of [[0, 1], [1, 1], [MIN, 1], [MIN + 1, 2], [90 * MIN, 90]]) {
    const s = setup(t);
    const lease = s.start({ units: 2 });
    s.advance(elapsed);
    const ended = s.leases.stop('buyer', lease.id);
    const cost = Math.ceil((PRICE * 2 * minutes) / 60);
    assert.equal(ended.cost_uusd, cost, `${elapsed} ms`);
    assert.equal(ended.status, 'ended');
    assert.equal(ended.end_reason, 'stopped_by_buyer');
    assert.equal(ended.access, null);
    assert.equal(s.ledger.earned, cost);
    assert.equal(s.ledger.available, s.balance - cost);
  }
});

test('stop is idempotent, allowed for the seller, hidden from others', (t) => {
  const s = setup(t);
  const lease = s.start();
  assert.throws(() => s.leases.stop('other', lease.id), code('lease_not_found', 404));
  assert.throws(() => s.leases.get('other', lease.id), code('lease_not_found', 404));
  s.advance(10 * MIN);
  const ended = s.leases.stop('seller', lease.id);
  assert.equal(ended.end_reason, 'stopped_by_seller');
  s.advance(HOUR);
  assert.deepEqual(s.leases.stop('seller', lease.id), ended);
  assert.equal(s.ledger.earned, ended.cost_uusd);
});

test('sweep ends only expired leases and never bills past the held amount', (t) => {
  const s = setup(t);
  const short = s.start({ hours: 1 });
  const long = s.start({ hours: 5 });
  s.advance(HOUR - 1);
  assert.equal(s.leases.sweep(), 0);
  s.advance(HOUR);
  assert.equal(s.leases.sweep(), 1);
  assert.equal(s.leases.sweep(), 0);
  const ended = s.leases.get('buyer', short.id);
  assert.equal(ended.cost_uusd, PRICE);
  assert.equal(ended.ended_at, ended.ends_at);
  assert.equal(s.leases.get('buyer', long.id).status, 'running');
  assert.equal(s.ledger.earned, PRICE);
});

test('a late stop is recorded as expired and costs the full price', (t) => {
  const s = setup(t);
  const lease = s.start();
  s.advance(9 * HOUR);
  const ended = s.leases.stop('buyer', lease.id);
  assert.equal(ended.end_reason, 'expired');
  assert.equal(ended.cost_uusd, 2 * PRICE);
});

test('provisioner failure refunds in full, records a failed lease and frees units', (t) => {
  const s = setup(t);
  const real = s.ctx.services.provisioner;
  s.ctx.services.provisioner = { ...real, provision() { throw new Error('secret backend detail'); } };
  assert.throws(() => s.start({ units: 4 }), (e) => code('provision_failed', 502)(e) && !e.message.includes('secret'));
  assert.equal(s.ledger.available, s.balance);
  assert.equal(s.ledger.earned, 0);
  const [failed] = s.leases.listForBuyer('buyer');
  assert.equal(failed.status, 'failed');
  assert.equal(failed.cost_uusd, 0);
  s.ctx.services.provisioner = real;
  assert.equal(s.start({ units: 4 }).status, 'running');
});

test('sweep refunds a lease orphaned by a crash during provisioning', (t) => {
  const s = setup(t);
  const lease = s.start();
  s.db.prepare('UPDATE compute_leases SET access_json = NULL WHERE id = ?').run(lease.id);
  assert.equal(s.leases.sweep(), 1);
  assert.equal(s.leases.get('buyer', lease.id).status, 'failed');
  assert.equal(s.ledger.available, s.balance);
});

test('a failed teardown still settles billing and is retried by sweep', (t) => {
  t.mock.method(console, 'error', () => {});
  const s = setup(t);
  const lease = s.start();
  let calls = 0;
  s.ctx.services.provisioner.teardown = () => { if (++calls === 1) throw new Error('down'); };
  assert.equal(s.leases.stop('buyer', lease.id).status, 'ended');
  s.leases.sweep();
  s.leases.sweep();
  assert.equal(calls, 2);
});

test('a ledger error rolls the stop back, and one bad lease does not block the sweep', (t) => {
  t.mock.method(console, 'error', () => {});
  const s = setup(t);
  const bad = s.start();
  const good = s.start();
  const { capture } = s.ledger;
  s.ledger.capture = (holdId, uusd, seller, ref) => {
    if (ref === bad.id) throw new Error('ledger down');
    capture(holdId, uusd, seller, ref);
  };
  assert.throws(() => s.leases.stop('buyer', bad.id), /ledger down/);
  assert.equal(s.leases.get('buyer', bad.id).status, 'running');
  s.advance(3 * HOUR);
  assert.equal(s.leases.sweep(), 1);
  assert.equal(s.leases.get('buyer', good.id).status, 'ended');
});

test('start rejects invalid requests without holding money', (t) => {
  const s = setup(t, { listing: { min: 2, max: 10 } });
  for (const units of [0, -1, 1.5, '1', NaN, 2 ** 53, undefined]) {
    assert.throws(() => s.start({ units }), code('invalid_request', 400));
  }
  for (const image of ['', 'a b', '-x', 'x;rm', 5, undefined]) {
    assert.throws(() => s.start({ image }), code('invalid_request', 400));
  }
  assert.throws(() => s.leases.start('buyer', undefined), code('invalid_request', 400));
  assert.throws(() => s.start({ hours: 0 }), code('invalid_request'));
  for (const hours of [1, 11]) assert.throws(() => s.start({ hours }), code('invalid_hours', 400));
  assert.throws(() => s.start({ listing_id: 'nope' }), code('listing_not_found', 404));
  assert.throws(() => s.start({}, 'seller'), code('self_lease', 403));
  s.db.exec("UPDATE compute_listings SET status = 'paused'");
  assert.throws(() => s.start(), code('listing_unavailable', 409));
  assert.equal(s.ledger.available, s.balance);
});

test('insufficient balance and unsafe totals leave no lease behind', (t) => {
  const poor = setup(t, { balance: PRICE });
  assert.throws(() => poor.start(), code('insufficient_balance', 402));
  assert.deepEqual(poor.leases.listForBuyer('buyer'), []);
  const huge = setup(t, { listing: { price: Number.MAX_SAFE_INTEGER } });
  assert.throws(() => huge.start(), code('invalid_request', 400));
  assert.deepEqual(huge.leases.listForBuyer('buyer'), []);
});

test('a failed teardown after a failed provision is retried by sweep', (t) => {
  t.mock.method(console, 'error', () => {});
  const s = setup(t);
  let calls = 0;
  s.ctx.services.provisioner = {
    provision() { throw new Error('allocated, then failed'); },
    teardown() { if (++calls === 1) throw new Error('down'); },
  };
  assert.throws(() => s.start(), code('provision_failed', 502));
  assert.equal(s.leases.listForBuyer('buyer')[0].access, null);
  s.leases.sweep();
  s.leases.sweep();
  assert.equal(calls, 2);
});

test('units stay taken until their machine is torn down', (t) => {
  t.mock.method(console, 'error', () => {});
  const s = setup(t, { listing: { units: 1 } });
  const lease = s.start();
  let broken = true;
  s.ctx.services.provisioner.teardown = () => { if (broken) throw new Error('down'); };
  s.leases.stop('buyer', lease.id);
  assert.throws(() => s.start(), code('units_unavailable', 409));
  broken = false;
  assert.equal(s.start().status, 'running');
});

test('max_price_uusd_per_hour refuses a price rise and holds nothing', (t) => {
  const s = setup(t);
  assert.throws(() => s.start({ max_price_uusd_per_hour: PRICE - 1 }), code('price_changed', 409));
  for (const value of [0, '5', null]) {
    assert.throws(() => s.start({ max_price_uusd_per_hour: value }), code('invalid_request', 400));
  }
  assert.equal(s.ledger.available, s.balance);
  assert.equal(s.start({ max_price_uusd_per_hour: PRICE }).status, 'running');
});
