import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { AppError, openDb } from '../src/lib/core.js';
import { routes as inferenceRoutes } from '../src/routes/inference.js';
import { routes as sellerRoutes } from '../src/routes/seller.js';

const all = [...inferenceRoutes, ...sellerRoutes];
const user = { id: 'user_1' };
const key = { id: 'key_1' };
const find = (method, path) => all.find((r) => r.method === method && r.path === path);
const call = (method, path, services, extra = {}) =>
  find(method, path).handler({ ctx: { db: openDb(), services }, params: {}, query: {}, user, key, ...extra });

// Runs the chat route behind a real HTTP server with a minimal stand-in for the request handler.
async function chat(t, run, body, config) {
  const server = createServer(async (req, res) => {
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    try {
      const out = await call('POST', '/v1/chat/completions', { inference: { run } }, { body, req, res, signal: ac.signal, ctx: { config, services: { inference: { run } } } });
      if (out) res.writeHead(out.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(out.body));
    } catch (err) {
      res.writeHead(err.status ?? 500).end(JSON.stringify({ error: { code: err.code } }));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return fetch(`http://127.0.0.1:${server.address().port}`);
}

const meta = { request_id: 'req_1', offer_id: 'offer_1', cost_uusd: 42, ref_cost_uusd: 100 };

test('only the model list is public', () => {
  assert.deepEqual(all.filter((r) => !r.auth).map((r) => r.path), ['/v1/models']);
});

test('models use the OpenAI list shape', async () => {
  const model = { id: 'a/b', name: 'B', context_tokens: 10, max_output_tokens: 5 };
  const { body } = await call('GET', '/v1/models', { catalog: { list: () => [model] } });
  assert.equal(body.object, 'list');
  assert.equal(body.data[0].id, 'a/b');
  assert.equal(body.data[0].object, 'model');
});

test('non-stream returns the response with cost headers', async (t) => {
  let args;
  const res = await chat(t, async (a) => { args = a; return { response: { id: 'x' }, meta }; }, { model: 'm' });
  assert.deepEqual(await res.json(), { id: 'x' });
  assert.equal(res.headers.get('x-spare-request-id'), 'req_1');
  assert.equal(res.headers.get('x-spare-cost-uusd'), '42');
  assert.equal(args.user, user);
  assert.equal(args.key, key);
  assert.equal(args.onChunk, undefined);
  assert.ok(args.signal instanceof AbortSignal);
});

test('stream sends SSE chunks and ends with [DONE]', async (t) => {
  const res = await chat(t, async ({ onChunk }) => { onChunk({ n: 'a\nb' }); onChunk({ n: 2 }); return meta; }, { stream: true });
  assert.match(res.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(await res.text(), 'data: {"n":"a\\nb"}\n\ndata: {"n":2}\n\ndata: [DONE]\n\n');
});

test('stream failure before the first chunk is a normal error response', async (t) => {
  const res = await chat(t, async () => { throw new AppError(402, 'insufficient_balance', 'no'); }, { stream: true });
  assert.equal(res.status, 402);
  assert.equal((await res.json()).error.code, 'insufficient_balance');
});

test('stream failure after a chunk sends an error event, no [DONE] and no internals', async (t) => {
  const res = await chat(t, async ({ onChunk }) => { onChunk({ n: 1 }); throw new Error('secret detail'); }, { stream: true });
  const text = await res.text();
  assert.match(text, /"code":"stream_interrupted"/);
  assert.doesNotMatch(text, /DONE|secret/);
});

test('buyer disconnect aborts the run and later chunks are ignored', async (t) => {
  let finished;
  const done = new Promise((r) => { finished = r; });
  const res = await chat(t, async ({ onChunk, signal }) => {
    onChunk({ n: 1 });
    await new Promise((r) => signal.addEventListener('abort', r));
    onChunk({ n: 2 });
    finished(signal.aborted);
    return meta;
  }, { stream: true });
  await res.body.cancel();
  assert.equal(await done, true);
});

test('a buyer who does not read holds back the upstream and is cut off in the end', async (t) => {
  let sent = 0;
  let finished;
  const done = new Promise((r) => { finished = r; });
  await chat(t, async ({ onChunk, signal }) => {
    while (!signal.aborted && sent < 2000) {
      await onChunk({ text: 'x'.repeat(100_000) });
      sent += 1;
    }
    finished(signal.aborted);
    return meta;
  }, { stream: true }, { upstreamTimeoutMs: 40 }); // the reply body is never read
  assert.equal(await done, true);
  assert.ok(sent < 2000, `${sent} chunks were written`);
});

test('chat rejects a non-object body and a non-boolean stream', async () => {
  for (const body of [undefined, null, [], 'x', { stream: 'true' }]) {
    await assert.rejects(call('POST', '/v1/chat/completions', {}, { body }), { status: 400, code: 'invalid_request' });
  }
});

test('lists are scoped to the caller', async () => {
  const echo = (id) => [id];
  const services = {
    inference: { listForBuyer: echo, listForSeller: echo }, offers: { listMine: echo },
    payouts: { list: echo, run: echo, pending: () => ({ earned_uusd: 1 }) },
  };
  for (const [method, path] of [['GET', '/api/requests'], ['GET', '/api/sales'], ['GET', '/api/offers'],
    ['GET', '/api/payouts'], ['POST', '/api/payouts/run']]) {
    const { body } = await call(method, path, services, { body: { seller_id: 'user_2' } });
    assert.deepEqual(body.data, ['user_1'], path);
  }
});

test('offer create, patch and delete call the service for the caller', async () => {
  const calls = [];
  const log = (name) => (...args) => { calls.push([name, ...args]); return { name }; };
  const services = { offers: { create: log('create'), update: log('update'), setStatus: log('setStatus') } };
  const params = { id: 'offer_1' };
  assert.equal((await call('POST', '/api/offers', services, { body: { a: 1 } })).status, 201);
  await call('PATCH', '/api/offers/:id', services, { params, body: { status: 'paused' } });
  const patched = await call('PATCH', '/api/offers/:id', services, { params, body: { daily_cap_uusd: 5 } });
  assert.equal(patched.body.name, 'update');
  await call('PATCH', '/api/offers/:id', services, { params, body: { status: 'active', daily_cap_uusd: 6 } });
  await call('DELETE', '/api/offers/:id', services, { params });
  assert.deepEqual(calls, [
    ['create', 'user_1', { a: 1 }],
    ['setStatus', 'user_1', 'offer_1', 'paused'],
    ['update', 'user_1', 'offer_1', { daily_cap_uusd: 5 }],
    ['update', 'user_1', 'offer_1', { daily_cap_uusd: 6 }],
    ['setStatus', 'user_1', 'offer_1', 'active'],
    ['setStatus', 'user_1', 'offer_1', 'deleted'],
  ]);
});

test('offer patch rejects empty bodies and unsupported statuses', () => {
  for (const body of [undefined, [], {}, { status: 'deleted' }, { status: null }]) {
    assert.throws(() => call('PATCH', '/api/offers/:id', { offers: {} }, { params: { id: 'o' }, body }), { status: 400 });
  }
});
