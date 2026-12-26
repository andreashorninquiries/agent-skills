import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { AppError } from '../src/lib/core.js';
import { createRequestHandler } from '../src/lib/router.js';

const dir = mkdtempSync(join(tmpdir(), 'spare-http-'));
const publicDir = join(dir, 'public');
mkdirSync(join(publicDir, 'views'), { recursive: true });
writeFileSync(join(publicDir, 'index.html'), '<h1>Spare</h1>');
writeFileSync(join(publicDir, 'views', 'a.js'), 'export {};');
writeFileSync(join(publicDir, '.hidden'), 'secret');
writeFileSync(join(dir, 'secret.txt'), 'secret');
symlinkSync(join(dir, 'secret.txt'), join(publicDir, 'link.txt'));
after(() => rmSync(dir, { recursive: true }));

const accounts = {
  authenticate(token) {
    if (!token?.startsWith('good')) throw new AppError(401, 'invalid_api_key', 'Invalid key');
    return { user: { id: 'usr_1' }, key: { id: token, spend_limit_uusd: token.includes('limited') ? 0 : null } };
  },
};

async function start(t, routes, config = {}) {
  const time = { now: 0 };
  const ctx = {
    config: { maxBodyBytes: 100, rateLimitPerMin: 1000, ...config }, clock: () => time.now, services: { accounts },
  };
  const server = createServer(createRequestHandler(ctx, routes, { publicDir }));
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address();
  const call = async (method, path, { body, token } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method, body, headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, json: /json/.test(res.headers.get('content-type')) ? JSON.parse(text) : null };
  };
  return { call, port, time };
}

// fetch normalises paths, so traversal attempts need a raw request.
const rawGet = (port, path) => new Promise((resolve, reject) => {
  request({ port, host: '127.0.0.1', path }, (res) => {
    let text = '';
    res.on('data', (c) => { text += c; }).on('end', () => resolve({ status: res.statusCode, text }));
  }).on('error', reject).end();
});

const echo = ({ params, query, body, user }) => ({ body: { params, query, body, user } });

test('routes decode params and pass query, body and status', async (t) => {
  const { call } = await start(t, [
    { method: 'GET', path: '/api/markets/:id/book', handler: echo },
    { method: 'POST', path: '/api/things', handler: ({ body }) => ({ status: 201, body }) },
    { method: 'DELETE', path: '/api/things/:id', handler: () => ({ status: 204 }) },
  ]);
  const got = await call('GET', '/api/markets/org%2Fmodel%201/book?units=2&q=a%20b');
  assert.deepEqual(got.json, { params: { id: 'org/model 1' }, query: { units: '2', q: 'a b' } });
  assert.equal(got.headers.get('cache-control'), 'no-store');

  const created = await call('POST', '/api/things', { body: '{"a":1}' });
  assert.equal(created.status, 201);
  assert.deepEqual(created.json, { a: 1 });
  assert.deepEqual((await call('POST', '/api/things')).json, {});
  assert.equal((await call('DELETE', '/api/things/x')).status, 204);
});

test('unknown paths, wrong methods and bad encoding use the error shape', async (t) => {
  const { call } = await start(t, [{ method: 'GET', path: '/api/x/:id', handler: echo }]);
  const missing = await call('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.json, { error: { code: 'not_found', message: 'Not found', type: 'invalid_request_error' } });
  assert.equal((await call('GET', '/v1/nope')).status, 404);
  assert.equal((await call('GET', '/api/x/')).status, 404);
  const wrong = await call('POST', '/api/x/1');
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get('allow'), 'GET');
  assert.equal((await call('GET', '/api/x/%zz')).json.error.code, 'invalid_path');
});

test('auth routes need a valid bearer key and it is checked before the body', async (t) => {
  const { call } = await start(t, [{ method: 'POST', path: '/api/me', auth: true, handler: echo }]);
  for (const token of [undefined, 'bad']) {
    const res = await call('POST', '/api/me', { token, body: 'not json' });
    assert.equal(res.status, 401);
    assert.equal(res.json.error.type, 'authentication_error');
  }
  assert.equal((await call('POST', '/api/me', { token: 'good' })).json.user.id, 'usr_1');
});

test('rejects invalid, non-object and oversized bodies', async (t) => {
  const { call, port } = await start(t, [{ method: 'POST', path: '/api/x', handler: echo }]);
  for (const body of ['{', '[1]', 'null', '"x"', Buffer.from([0x22, 0xff, 0x22])]) {
    const res = await call('POST', '/api/x', { body });
    assert.equal(res.status, 400);
    assert.equal(res.json.error.code, 'invalid_json');
  }
  assert.equal((await call('POST', '/api/x', { body: JSON.stringify({ a: 'x'.repeat(200) }) })).status, 413);

  // No content-length: the limit is enforced while reading.
  const status = await new Promise((resolve, reject) => {
    const req = request({ port, host: '127.0.0.1', path: '/api/x', method: 'POST' }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.write('x'.repeat(80));
    req.end('x'.repeat(80));
  });
  assert.equal(status, 413);
});

test('AppErrors are shown, unknown errors are hidden', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { call } = await start(t, [
    { method: 'GET', path: '/api/poor', handler: () => { throw new AppError(402, 'insufficient_balance', 'Top up'); } },
    { method: 'GET', path: '/api/boom', handler: async () => { throw new Error('db password'); } },
    { method: 'GET', path: '/api/silent', handler: () => {} },
  ]);
  const poor = await call('GET', '/api/poor');
  assert.equal(poor.status, 402);
  assert.equal(poor.json.error.code, 'insufficient_balance');
  assert.equal(log.mock.callCount(), 0);

  const boom = await call('GET', '/api/boom?token=abc');
  assert.equal(boom.status, 500);
  assert.equal(boom.json.error.code, 'internal_error');
  assert.doesNotMatch(boom.text, /password/);
  assert.doesNotMatch(log.mock.calls[0].arguments[0], /abc/);
  assert.equal((await call('GET', '/api/silent')).status, 500);
});

test('rate limits per key, and per IP for public calls and failed logins', async (t) => {
  const { call, time } = await start(t, [
    { method: 'GET', path: '/api/me', auth: true, handler: echo },
    { method: 'GET', path: '/api/open', handler: echo },
  ], { rateLimitPerMin: 2 });
  const status = async (path, token) => (await call('GET', path, { token })).status;

  assert.deepEqual([await status('/api/me', 'good1'), await status('/api/me', 'good1'), await status('/api/me', 'good1')], [200, 200, 429]);
  assert.equal(await status('/api/me', 'good2'), 200);
  assert.deepEqual([await status('/api/me', 'bad'), await status('/api/open'), await status('/api/me', 'bad')], [401, 200, 429]);

  time.now = 45_000;
  const limited = await call('GET', '/api/open');
  assert.equal(limited.headers.get('retry-after'), '15');
  assert.equal(limited.json.error.type, 'rate_limit_error');
  time.now = 60_000;
  assert.equal(await status('/api/open'), 200);
});

test('more keys do not lift the rate limit without bound', async (t) => {
  const { call } = await start(t, [{ method: 'GET', path: '/api/me', auth: true, handler: echo }], { rateLimitPerMin: 2 });
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await call('GET', '/api/me', { token: `good${i}` })).status);
  assert.deepEqual(statuses, [...Array(10).fill(200), 429, 429]);
});

test('a key with a spend limit cannot manage the account', async (t) => {
  const { routes: accountRoutes } = await import('../src/routes/accounts.js');
  const { routes: sellerRoutes } = await import('../src/routes/seller.js');
  const routes = [...accountRoutes, ...sellerRoutes].map((r) => ({ ...r, handler: echo }));
  const { call } = await start(t, routes);
  for (const [method, path] of [['POST', '/api/keys'], ['DELETE', '/api/keys/k'], ['PUT', '/api/payout-address'],
    ['POST', '/api/offers'], ['PATCH', '/api/offers/o'], ['DELETE', '/api/offers/o']]) {
    const refused = await call(method, path, { token: 'good-limited' });
    assert.equal(refused.status, 403, `${method} ${path}`);
    assert.equal(refused.json.error.code, 'key_has_spend_limit');
    assert.equal((await call(method, path, { token: 'good' })).status, 200);
  }
  assert.equal((await call('GET', '/api/me', { token: 'good-limited' })).status, 200);
});

test('a chunked upload that is too large leaves the connection usable', async (t) => {
  const { port } = await start(t, [{ method: 'POST', path: '/api/x', handler: echo }, { method: 'GET', path: '/api/ok', handler: echo }]);
  const socket = connect(port, '127.0.0.1');
  t.after(() => socket.destroy());
  const got = new Promise((resolve, reject) => {
    let text = '';
    socket.setTimeout(3000, () => reject(new Error(`stalled after: ${text}`)));
    socket.on('error', reject).on('data', (d) => { text += d; if (text.includes('200 OK')) resolve(text); });
  });
  socket.write('POST /api/x HTTP/1.1\r\nhost: x\r\ntransfer-encoding: chunked\r\n\r\n');
  for (let i = 0; i < 100; i++) socket.write(`186a0\r\n${'x'.repeat(100_000)}\r\n`);
  socket.write('0\r\n\r\nGET /api/ok HTTP/1.1\r\nhost: x\r\n\r\n');
  assert.match(await got, /^HTTP\/1\.1 413/);
});

test('handlers can stream; a client disconnect aborts the signal', async (t) => {
  let aborted;
  const gone = new Promise((resolve) => { aborted = resolve; });
  const { call, port } = await start(t, [
    { method: 'GET', path: '/api/sse', handler: ({ res }) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: 1\n\n');
      res.end('data: [DONE]\n\n');
    } },
    { method: 'GET', path: '/api/hang', handler: ({ res, signal }) => new Promise((resolve) => {
      signal.addEventListener('abort', () => { aborted(true); resolve(); });
      res.write('x');
    }) },
  ]);
  const res = await call('GET', '/api/sse');
  assert.equal(res.text, 'data: 1\n\ndata: [DONE]\n\n');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');

  const req = request({ port, host: '127.0.0.1', path: '/api/hang' }, (r) => { r.on('error', () => {}); req.destroy(); });
  req.on('error', () => {});
  req.end();
  assert.equal(await gone, true);
});

test('an error after streaming began truncates the response', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { call } = await start(t, [{ method: 'GET', path: '/api/cut', handler: async ({ res }) => {
    await new Promise((resolve) => { res.write('partial', resolve); });
    throw new Error('late');
  } }]);
  await assert.rejects(call('GET', '/api/cut'));
});

test('serves static files with security headers and blocks traversal', async (t) => {
  const { call, port } = await start(t, []);
  const index = await call('GET', '/');
  assert.equal(index.text, '<h1>Spare</h1>');
  assert.match(index.headers.get('content-type'), /^text\/html/);
  assert.match(index.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(index.headers.get('x-content-type-options'), 'nosniff');
  assert.match((await call('GET', '/views/a.js')).headers.get('content-type'), /^text\/javascript/);
  assert.equal((await call('HEAD', '/')).text, '');
  assert.equal((await call('POST', '/')).status, 405);

  for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/views/../../secret.txt',
    '/..%5csecret.txt', '/link.txt', '/.hidden', '/views', '/views/', '//secret.txt', '/a%00b', '/missing.js']) {
    const res = await rawGet(port, path);
    assert.equal(res.status, 404, path);
    assert.doesNotMatch(res.text, /secret/, path);
  }
});

test('over the real routes, a limited key can read and spend but not change the account', async (t) => {
  const { createApp } = await import('../src/app.js');
  const app = createApp({ dbPath: ':memory:', clock: () => 1_000 });
  t.after(() => app.close());
  await new Promise((resolve) => { app.server.listen(0, '127.0.0.1', resolve); });
  const { accounts: real } = app.ctx.services;
  const { user } = real.register({ handle: 'alice' });
  const { id, api_key } = real.createKey(user.id, { name: 'capped', spend_limit_uusd: 0 });
  const call = async (method, path) => {
    const res = await fetch(`http://127.0.0.1:${app.server.address().port}${path}`, {
      method, headers: { authorization: `Bearer ${api_key}` }, body: method === 'GET' ? undefined : '{"name":"x"}',
    });
    return { status: res.status, code: (await res.json()).error?.code };
  };
  for (const route of ['POST /api/keys', `DELETE /api/keys/${id}`, 'PUT /api/payout-address',
    'POST /api/offers', 'PATCH /api/offers/x', 'DELETE /api/offers/x', 'POST /api/compute/listings',
    'PATCH /api/compute/listings/x', 'DELETE /api/compute/listings/x', 'POST /api/compute/leases', 'POST /api/compute/leases/x/stop']) {
    assert.deepEqual(await call(...route.split(' ')), { status: 403, code: 'key_has_spend_limit' }, route);
  }
  assert.equal(real.listKeys(user.id).length, 2);
  for (const path of ['/api/me', '/api/keys', '/api/offers', '/api/compute/leases']) assert.equal((await call('GET', path)).status, 200, path);
});

test('createApp wires every service and route, seeds the catalog and closes', async (t) => {
  const { createApp } = await import('../src/app.js');
  const app = createApp({ dbPath: ':memory:', config: { rateLimitPerMin: 50 }, clock: () => 1_000 });
  t.after(() => app.close());
  assert.equal(app.ctx.config.rateLimitPerMin, 50);
  assert.equal(app.ctx.config.maxBodyBytes, 2_000_000);
  assert.ok(app.ctx.services.catalog.list().length >= 8);

  await new Promise((resolve) => { app.server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const post = await fetch(`${base}/api/register`, { method: 'POST', body: JSON.stringify({ handle: 'alice' }) });
  assert.ok(post.ok);
  const { api_key } = await post.json();
  const headers = { authorization: `Bearer ${api_key}` };
  for (const path of ['/api/stats', '/api/markets', '/v1/models', '/api/compute/search',
    '/api/me', '/api/offers', '/api/requests', '/api/compute/leases', '/api/payouts']) {
    const res = await fetch(base + path, { headers });
    assert.equal(res.status, 200, path);
    await res.json();
  }
  await app.close();
  await assert.rejects(fetch(`${base}/api/stats`));
});
