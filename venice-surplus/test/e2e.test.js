// The whole marketplace over real HTTP, with mock providers and an in-memory database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';

const MODEL = 'llama-3.3-70b';
const USD = 1_000_000;
const MINUTE = 60_000;

async function start(t) {
  const time = { now: Date.UTC(2026, 0, 15, 12) };
  const app = createApp({
    dbPath: ':memory:', clock: () => time.now, config: { feeBps: 100 },
    fetch: () => assert.fail('mock providers must not use the network'),
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.server.address().port}`;

  const request = (method, path, { key, body } = {}) => fetch(base + path, {
    method,
    headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  async function call(method, path, options, status = 200) {
    const res = await request(method, path, options);
    const json = await res.json();
    assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(json)}`);
    return json;
  }
  const register = async (handle) => (await call('POST', '/api/register', { body: { handle } }, 201)).api_key;
  const balances = async (key) => (await call('GET', '/api/me', { key })).balances;
  // Buys a streamed completion and returns its events, parsed except for the final [DONE].
  async function stream(key, extra = {}) {
    const res = await request('POST', '/v1/chat/completions', { key, body: { ...chat('Stream me'), stream: true, ...extra } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/event-stream/);
    const events = (await res.text()).split('\n\n').filter(Boolean).map((line) => line.replace(/^data: /, ''));
    return events.map((data) => (data === '[DONE]' ? data : JSON.parse(data)));
  }
  return { ...app, time, request, call, register, balances, stream };
}

const chat = (content) => ({ model: MODEL, max_tokens: 50, messages: [{ role: 'user', content }] });
const mockOffer = (extra) => ({ model_id: MODEL, provider: 'mock', discount_percent: 40, daily_cap_uusd: 10 * USD, ...extra });
const textOf = (events) => events.map((e) => e.choices?.[0]?.delta?.content ?? '').join('');

test('register, fund, sell, buy inference and compute, pay out, audit', async (t) => {
  const { ctx, time, request, call, register, balances, stream } = await start(t);
  const seller = await register('e2e-seller');
  const buyer = await register('e2e-buyer');
  await call('POST', '/api/faucet', { key: buyer, body: { amount_uusd: 50 * USD } });

  const offer = await call('POST', '/api/offers', { key: seller, body: mockOffer() }, 201);
  const { data: book } = await call('GET', `/api/markets/${MODEL}/book`);
  assert.deepEqual(book.map((o) => o.id), [offer.id]);
  assert.equal(book[0].seller_id, undefined);

  // Non-streamed purchase: the header, the request row and the balance agree on the price.
  const res = await request('POST', '/v1/chat/completions', { key: buyer, body: chat('Hello') });
  assert.equal(res.status, 200);
  const cost = Number(res.headers.get('x-spare-cost-uusd'));
  assert.ok(cost > 0);
  assert.match((await res.json()).choices[0].message.content, /mock reply.*Hello/);
  assert.deepEqual(await balances(buyer), { available_uusd: 50 * USD - cost, held_uusd: 0, earned_uusd: 0 });

  // Streamed purchase.
  const events = await stream(buyer, { stream_options: { include_usage: true } });
  assert.equal(events.at(-1), '[DONE]');
  assert.ok(events.at(-2).usage.completion_tokens > 0);
  assert.match(textOf(events), /mock reply.*Stream me/);
  const { data: requests } = await call('GET', '/api/requests', { key: buyer });
  assert.equal(requests[0].id, events[0].id);
  assert.deepEqual(requests.map((r) => r.status), ['succeeded', 'succeeded']);
  assert.equal(requests.at(-1).id, res.headers.get('x-spare-request-id'));
  assert.equal(requests.at(-1).cost_uusd, cost);
  const inferenceCost = requests.reduce((sum, r) => sum + r.cost_uusd, 0);
  const { data: sales } = await call('GET', '/api/sales', { key: seller });
  assert.equal(sales.reduce((sum, r) => sum + r.cost_uusd, 0), inferenceCost);
  assert.equal(sales[0].buyer_id, undefined);

  // Compute: hold 4 unit-hours, use 90 minutes of 2 units, get the rest back.
  const listing = await call('POST', '/api/compute/listings', { key: seller, body: {
    title: 'Test H100', gpu_model: 'NVIDIA H100', gpus_per_unit: 1, vram_gb: 80, vcpus: 16, ram_gb: 128, disk_gb: 500,
    region: 'us-east', price_uusd_per_hour: 2 * USD, units_total: 2,
  } }, 201);
  const order = { listing_id: listing.id, units: 2, hours: 2, image: 'ubuntu:24.04' };
  await call('POST', '/api/compute/leases', { key: seller, body: order }, 403);
  const lease = await call('POST', '/api/compute/leases', { key: buyer, body: order }, 201);
  assert.equal(lease.access.simulated, true);
  assert.equal((await balances(buyer)).held_uusd, 8 * USD);
  assert.deepEqual((await call('GET', '/api/compute/search?gpu_model=h100')).data, []);
  time.now += 90 * MINUTE;
  const stopped = await call('POST', `/api/compute/leases/${lease.id}/stop`, { key: buyer });
  assert.equal(stopped.cost_uusd, 6 * USD);
  const spent = inferenceCost + 6 * USD;
  assert.deepEqual(await balances(buyer), { available_uusd: 50 * USD - spent, held_uusd: 0, earned_uusd: 0 });

  // Payout: refused without an address, then pays everything earned (sales minus fees) once.
  const { earned_uusd: earned } = await balances(seller);
  const fees = ctx.db.prepare("SELECT SUM(amount_uusd) AS total FROM ledger_entries WHERE account = 'platform:fees'").get().total;
  assert.ok(fees >= 60_000);
  assert.equal(earned + fees, spent);
  assert.deepEqual((await call('POST', '/api/payouts/run', { key: seller })).data, []);
  await call('PUT', '/api/payout-address', { key: seller, body: { payout_address: `0x${'a'.repeat(40)}` } });
  const { data: [payout] } = await call('POST', '/api/payouts/run', { key: seller });
  assert.equal(payout.amount_uusd, earned);
  assert.equal(payout.status, 'simulated');
  assert.deepEqual((await call('POST', '/api/payouts/run', { key: seller })).data, []);
  assert.equal((await balances(seller)).earned_uusd, 0);

  assert.equal((await call('GET', '/api/stats')).volume_uusd, spent);
  assert.deepEqual(ctx.services.ledger.audit(), { ok: true, problems: [] });
});

test('failover is invisible; an interrupted stream is billed in part and never says [DONE]', async (t) => {
  const { ctx, call, register, balances, stream } = await start(t);
  const seller = await register('e2e-seller');
  const buyer = await register('e2e-buyer');
  await call('POST', '/api/faucet', { key: buyer, body: { amount_uusd: USD } });
  await call('POST', '/api/offers', { key: seller, body: mockOffer({ discount_percent: 90, upstream_model: 'mock-fail' }) }, 201);
  const good = await call('POST', '/api/offers', { key: seller, body: mockOffer() }, 201);

  assert.equal((await stream(buyer)).at(-1), '[DONE]');
  await call('PATCH', `/api/offers/${good.id}`, { key: seller, body: { upstream_model: 'mock-midfail' } });
  const events = await stream(buyer);
  assert.ok(textOf(events));
  assert.equal(events.at(-1).error.code, 'upstream_interrupted');

  const { data: [partial, full] } = await call('GET', '/api/requests', { key: buyer });
  assert.deepEqual([full.status, full.attempts, full.offer_id], ['succeeded', 2, good.id]);
  assert.equal(partial.status, 'partial');
  assert.ok(partial.cost_uusd > 0 && partial.cost_uusd < full.cost_uusd);
  assert.deepEqual(await balances(buyer),
    { available_uusd: USD - full.cost_uusd - partial.cost_uusd, held_uusd: 0, earned_uusd: 0 });
  assert.equal(ctx.services.ledger.audit().ok, true);
});

test('recovery after a crash refunds unfinished requests, frees capacity and leaves leases alone', async (t) => {
  const { ctx, call, register, balances } = await start(t);
  const seller = await register('e2e-seller');
  const buyer = await register('e2e-buyer');
  await call('POST', '/api/faucet', { key: buyer, body: { amount_uusd: USD } });
  const offer = await call('POST', '/api/offers', { key: seller, body: mockOffer() }, 201);
  const { user } = await call('GET', '/api/me', { key: buyer });

  // What a process that dies mid-request leaves behind.
  const { inference, ledger, offers } = ctx.services;
  ctx.db.prepare(`INSERT INTO inference_requests (id, buyer_id, api_key_id, model_id, status, created_at)
    VALUES ('req_dead', ?, 'key', ?, 'pending', 0)`).run(user.id, MODEL);
  ledger.hold(user.id, 1000, 'req_dead');
  ledger.hold(user.id, 500, 'lease_running');
  offers.reserve(offer.id, 1000);

  assert.equal(inference.recover(), 1);
  assert.equal(inference.recover(), 0);
  assert.deepEqual(await balances(buyer), { available_uusd: USD - 500, held_uusd: 500, earned_uusd: 0 });
  const { data: [row] } = await call('GET', '/api/requests', { key: buyer });
  assert.deepEqual([row.status, row.error_code, row.cost_uusd], ['failed', 'server_restarted', 0]);
  const { data: [listed] } = await call('GET', `/api/markets/${MODEL}/book`);
  assert.equal(listed.remaining_today_uusd, 10 * USD);
  assert.equal(ledger.audit().ok, true);
});
