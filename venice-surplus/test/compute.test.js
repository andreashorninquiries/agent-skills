import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { openDb } from '../src/lib/core.js';
import { createCompute } from '../src/services/compute.js';

const BASE = {
  title: 'Spare 4090', gpu_model: 'RTX 4090', gpus_per_unit: 1, vram_gb: 24, vcpus: 8, ram_gb: 64, disk_gb: 500,
  region: 'eu-west', price_uusd_per_hour: 400_000, units_total: 4,
};
let db, compute, now;

beforeEach(() => {
  db = openDb();
  now = 1_000;
  for (const id of ['seller', 'other', 'buyer']) {
    db.prepare('INSERT INTO users (id, handle, created_at) VALUES (?, ?, 0)').run(id, id);
  }
  compute = createCompute({ db, clock: () => now, services: {} });
});

const create = (extra = {}, seller = 'seller') => compute.createListing(seller, { ...BASE, ...extra });
const ids = (query) => compute.search(query).map((row) => row.id);
const fails = (fn, status, code) => assert.throws(fn, (e) => e.status === status && e.code === code);
const invalid = (fn) => fails(fn, 400, 'invalid_request');

function lease(listingId, units, status = 'running', access = null) {
  db.prepare(`INSERT INTO compute_leases (id, listing_id, buyer_id, seller_id, units, hours, price_uusd_per_hour,
    hold_id, image, status, access_json, started_at, ends_at) VALUES (?, ?, 'buyer', 'seller', ?, 1, 1, 'h', 'img', ?, ?, 0, 1)`)
    .run(`lease-${Math.random()}`, listingId, units, status, access);
}

test('creates an active listing with defaults and no seller id', () => {
  const row = create({ title: '  Trimmed  ' });
  assert.equal(row.title, 'Trimmed');
  assert.equal(row.status, 'active');
  assert.equal(row.created_at, 1_000);
  assert.deepEqual([row.min_hours, row.max_hours, row.units_available], [1, 168, 4]);
  assert.ok(!('seller_id' in row));
  assert.deepEqual(compute.search({}), [row]);
});

test('rejects missing, malformed and unknown fields', () => {
  for (const name of Object.keys(BASE)) invalid(() => create({ [name]: undefined }));
  for (const value of [0, -1, 1.5, '4', NaN, 2 ** 53, null]) {
    invalid(() => create({ price_uusd_per_hour: value }));
    invalid(() => create({ units_total: value }));
  }
  invalid(() => create({ title: '   ' }));
  invalid(() => create({ title: 'a\nb' }));
  invalid(() => create({ region: 'x'.repeat(61) }));
  invalid(() => create({ min_hours: 10, max_hours: 5 }));
  invalid(() => create({ seller_id: 'other' }));
  for (const input of [null, [], 'x', undefined]) invalid(() => compute.createListing('seller', input));
  assert.deepEqual(compute.search({}), []);
});

test('the largest allowed lease total is a safe integer', () => {
  const row = create({ price_uusd_per_hour: 1_000_000_000, units_total: 1000, max_hours: 8760 });
  assert.ok(Number.isSafeInteger(row.price_uusd_per_hour * row.units_total * row.max_hours));
});

test('only running leases reduce availability', () => {
  const { id } = create();
  lease(id, 3);
  lease(id, 2, 'ended');
  lease(id, 1, 'failed');
  assert.equal(compute.search({})[0].units_available, 1);
  assert.equal(compute.listMine('seller')[0].units_available, 1);
  assert.deepEqual(ids({ units: 2 }), []);
  lease(id, 1);
  assert.deepEqual(ids({}), []);
});

test('search filters and accepts query strings', () => {
  const a = create().id;
  const b = create({ gpu_model: 'H100 SXM', vram_gb: 80, region: 'us-east', price_uusd_per_hour: 2_000_000 }).id;
  assert.deepEqual(ids({ gpu_model: 'h100' }), [b]);
  assert.deepEqual(ids({ gpu_model: '%' }), []);
  assert.deepEqual(ids({ region: 'EU-WEST' }), [a]);
  assert.deepEqual(ids({ min_vram_gb: '80' }), [b]);
  assert.deepEqual(ids({ max_price_uusd_per_hour: '400000' }), [a]);
  assert.deepEqual(ids({ units: '5' }), []);
  assert.deepEqual(ids({ gpu_model: '', region: '', min_vram_gb: '', units: '', sort: '' }), [a, b]);
  assert.equal(compute.search().length, 2);
  for (const q of [{ units: '0' }, { units: '1.5' }, { min_vram_gb: 'abc' }, { max_price_uusd_per_hour: '-1' },
    { region: ['a'] }, { sort: 'id; DROP TABLE users' }, { sort: 'constructor' }]) invalid(() => compute.search(q));
});

test('search sorts', () => {
  const mid = create({ price_uusd_per_hour: 200, vram_gb: 10 }).id;
  now = 2_000;
  const cheap = create({ price_uusd_per_hour: 100, vram_gb: 20 }).id;
  now = 3_000;
  const dear = create({ price_uusd_per_hour: 300, vram_gb: 30 }).id;
  assert.deepEqual(ids({}), [cheap, mid, dear]);
  assert.deepEqual(ids({ sort: 'price_desc' }), [dear, mid, cheap]);
  assert.deepEqual(ids({ sort: 'vram' }), [dear, cheap, mid]);
  assert.deepEqual(ids({ sort: 'newest' }), [dear, cheap, mid]);
});

test('update validates against the stored listing', () => {
  const { id } = create();
  lease(id, 2);
  const row = compute.updateListing('seller', id, { price_uusd_per_hour: 5, units_total: 2 });
  assert.deepEqual([row.price_uusd_per_hour, row.units_available], [5, 0]);
  assert.deepEqual(compute.listMine('seller'), [row]);
  fails(() => compute.updateListing('seller', id, { units_total: 1 }), 409, 'units_in_use');
  invalid(() => compute.updateListing('seller', id, { min_hours: 200 }));
  invalid(() => compute.updateListing('seller', id, { created_at: 1 }));
  invalid(() => compute.updateListing('seller', id, { status: 'gone' }));
  assert.deepEqual(compute.updateListing('seller', id, {}), row);
});

test('only the owner can change a listing', () => {
  const { id } = create();
  fails(() => compute.updateListing('other', id, { title: 'x' }), 404, 'listing_not_found');
  fails(() => compute.setListingStatus('other', id, 'deleted'), 404, 'listing_not_found');
  fails(() => compute.updateListing('seller', 'nope', {}), 404, 'listing_not_found');
  assert.deepEqual(compute.listMine('other'), []);
});

test('paused listings are hidden from search and deletion is final', () => {
  const { id } = create();
  assert.equal(compute.setListingStatus('seller', id, 'paused').status, 'paused');
  assert.deepEqual(ids({}), []);
  assert.equal(compute.listMine('seller').length, 1);
  compute.updateListing('seller', id, { status: 'active' });
  assert.deepEqual(ids({}), [id]);
  invalid(() => compute.setListingStatus('seller', id, undefined));
  assert.equal(compute.setListingStatus('seller', id, 'deleted').status, 'deleted');
  assert.deepEqual(compute.listMine('seller'), []);
  fails(() => compute.setListingStatus('seller', id, 'active'), 404, 'listing_not_found');
});

test('a lease waiting for teardown still takes its units', () => {
  const { id } = create();
  lease(id, 3, 'ended', '{}');
  assert.equal(compute.search({})[0].units_available, 1);
  fails(() => compute.updateListing('seller', id, { units_total: 2 }), 409, 'units_in_use');
});

test('title, hardware and region are frozen once a lease refers to the listing', () => {
  const { id } = create();
  compute.updateListing('seller', id, { gpu_model: 'RTX 4090 D' });
  lease(id, 1, 'ended');
  for (const patch of [{ title: 'x' }, { gpu_model: 'GTX 1050' }, { gpus_per_unit: 2 }, { vram_gb: 1 }, { region: 'mars' }]) {
    fails(() => compute.updateListing('seller', id, patch), 409, 'listing_leased');
  }
  const row = compute.updateListing('seller', id, { gpu_model: 'RTX 4090 D', price_uusd_per_hour: 7, max_hours: 5 });
  assert.deepEqual([row.price_uusd_per_hour, row.max_hours], [7, 5]);
});

test('every listing response is labelled simulated', () => {
  const row = create();
  for (const r of [row, compute.search({})[0], compute.listMine('seller')[0], compute.updateListing('seller', row.id, {})]) {
    assert.equal(r.simulated, true);
  }
});
