import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/lib/core.js';
import { routes } from '../src/routes/compute.js';
import { createCompute } from '../src/services/compute.js';

const LISTING = {
  title: 'Spare H100', gpu_model: 'H100', gpus_per_unit: 1, vram_gb: 80, vcpus: 16, ram_gb: 128, disk_gb: 500,
  region: 'eu-west', price_uusd_per_hour: 2_000_000, units_total: 2,
};

// Real compute service on an in-memory database; leases are a recording fake.
function setup(t) {
  const db = openDb();
  t.after(() => db.close());
  for (const id of ['alice', 'bob']) db.prepare('INSERT INTO users VALUES (?, ?, NULL, 0)').run(id, id);
  const calls = [];
  const fake = (name, result) => (...args) => { calls.push([name, ...args]); return result; };
  const ctx = { db, clock: () => 1000, services: {
    leases: {
      start: fake('start', { id: 'lease_1', status: 'running' }), stop: fake('stop', { id: 'lease_1', status: 'ended' }),
      listForBuyer: fake('listForBuyer', [{ id: 'bought' }]), listForSeller: fake('listForSeller', [{ id: 'sold' }]),
    },
  } };
  ctx.services.compute = createCompute(ctx);
  const call = async (method, path, { user = 'alice', limit = null, params = {}, query = {}, body } = {}) => {
    const route = routes.find((r) => r.method === method && r.path === `/api/compute/${path}`);
    assert.ok(route, `${method} ${path} exists`);
    return route.handler({ params, query, body, user: route.auth ? { id: user } : undefined,
      key: route.auth ? { spend_limit_uusd: limit } : undefined, ctx });
  };
  return { call, calls };
}

test('exposes exactly the contract routes; only search is public', () => {
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path} ${r.auth}`).sort(), [
    'DELETE /api/compute/listings/:id true', 'GET /api/compute/leases true', 'GET /api/compute/listings true',
    'GET /api/compute/search false', 'PATCH /api/compute/listings/:id true', 'POST /api/compute/leases true',
    'POST /api/compute/leases/:id/stop true', 'POST /api/compute/listings true',
  ]);
});

test('listing can be created, found, edited and deleted by its owner', async (t) => {
  const { call } = setup(t);
  const created = await call('POST', 'listings', { body: LISTING });
  assert.equal(created.status, 201);
  const params = { id: created.body.id };
  assert.deepEqual((await call('GET', 'listings')).body.data.map((l) => l.id), [params.id]);
  assert.deepEqual((await call('GET', 'listings', { user: 'bob' })).body.data, []);

  const [found] = (await call('GET', 'search')).body.data;
  assert.equal(found.units_available, 2);
  assert.equal('seller_id' in found, false);

  const patched = await call('PATCH', 'listings/:id', { params, body: { price_uusd_per_hour: 1_500_000, status: 'paused' } });
  assert.equal(patched.body.price_uusd_per_hour, 1_500_000);
  assert.equal(patched.body.status, 'paused');
  assert.deepEqual((await call('GET', 'search')).body.data, []);

  assert.equal((await call('DELETE', 'listings/:id', { params })).body.status, 'deleted');
  assert.deepEqual((await call('GET', 'listings')).body.data, []);
});

test('other users cannot edit or delete a listing', async (t) => {
  const { call } = setup(t);
  const params = { id: (await call('POST', 'listings', { body: LISTING })).body.id };
  await assert.rejects(call('PATCH', 'listings/:id', { user: 'bob', params, body: { title: 'x' } }), { status: 404 });
  await assert.rejects(call('DELETE', 'listings/:id', { user: 'bob', params }), { status: 404 });
});

test('search applies string filters, ignores unknown ones and rejects bad values', async (t) => {
  const { call } = setup(t);
  await call('POST', 'listings', { body: LISTING });
  await call('POST', 'listings', { body: { ...LISTING, gpu_model: 'RTX 4090', vram_gb: 24, price_uusd_per_hour: 400_000 } });
  const models = async (query) => (await call('GET', 'search', { query })).body.data.map((l) => l.gpu_model);
  assert.deepEqual(await models({ utm: 'x' }), ['RTX 4090', 'H100']);
  assert.deepEqual(await models({ min_vram_gb: '48' }), ['H100']);
  assert.deepEqual(await models({ max_price_uusd_per_hour: '500000' }), ['RTX 4090']);
  assert.deepEqual(await models({ units: '3' }), []);
  assert.deepEqual(await models({ sort: 'price_desc' }), ['H100', 'RTX 4090']);
  await assert.rejects(call('GET', 'search', { query: { min_vram_gb: 'lots' } }), { status: 400 });
});

test('missing bodies are rejected as invalid input', async (t) => {
  const { call } = setup(t);
  await assert.rejects(call('POST', 'listings'), { status: 400 });
});

test('leases start and stop as the authenticated user', async (t) => {
  const { call, calls } = setup(t);
  const body = { listing_id: 'gpu_1', units: 1, hours: 2, image: 'ubuntu' };
  assert.deepEqual(await call('POST', 'leases', { user: 'bob', body }), { status: 201, body: { id: 'lease_1', status: 'running' } });
  assert.deepEqual(await call('POST', 'leases/:id/stop', { user: 'bob', params: { id: 'lease_1' } }), { body: { id: 'lease_1', status: 'ended' } });
  assert.deepEqual(calls, [['start', 'bob', body], ['stop', 'bob', 'lease_1']]);
});

test('a key with a spend limit cannot start a lease', async (t) => {
  const { call, calls } = setup(t);
  await assert.rejects(call('POST', 'leases', { limit: 0, body: {} }), { status: 403, code: 'key_has_spend_limit' });
  assert.deepEqual(calls, []);
});

test('lease list defaults to the buyer view; role selects the seller view', async (t) => {
  const { call } = setup(t);
  assert.deepEqual((await call('GET', 'leases')).body, { data: [{ id: 'bought' }] });
  assert.deepEqual((await call('GET', 'leases', { query: { role: 'seller' } })).body, { data: [{ id: 'sold' }] });
  await assert.rejects(call('GET', 'leases', { query: { role: 'admin' } }), { status: 400, code: 'invalid_request' });
});
