import test from 'node:test';
import assert from 'node:assert/strict';
import { getProvider } from '../src/providers/index.js';
import { ProviderError } from '../src/providers/errors.js';
import { createSseParser } from '../src/providers/openai.js';

const KEY = 'sk-seller-secret';
const BODY = { model: 'market/model', messages: [{ role: 'user', content: 'hello there' }], max_tokens: 50 };
// A literal public IP keeps the URL check from doing DNS. Requests only reach the fake fetch.
const OFFER = { provider: 'openai_compatible', base_url: 'https://8.8.8.8/v1/', upstream_model: 'up-model' };

function call(fetch, { name = 'openai_compatible', offer, config, ...rest } = {}) {
  const ctx = { fetch, clock: () => 5000, config: { upstreamTimeoutMs: 1000, ...config } };
  return getProvider(name).chat({ offer: { ...OFFER, ...offer }, apiKey: KEY, body: BODY, ctx, ...rest });
}
const sse = (...events) => events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join('');
const delta = (d, finish_reason = null) => ({ id: 'x', created: 1, model: 'up-model', choices: [{ index: 0, delta: d, finish_reason }] });
const usage = { prompt_tokens: 3, completion_tokens: 2 };
const neverCalled = () => assert.fail('fetch must not be called');

function streamOf(parts, { hang = false } = {}) {
  const queue = parts.map((p) => (typeof p === 'string' ? Buffer.from(p) : p));
  return new Response(new ReadableStream({
    pull(c) {
      if (queue.length) c.enqueue(new Uint8Array(queue.shift()));
      else if (!hang) c.close();
      else return new Promise(() => {});
    },
  }));
}
const fails = (expected) => (err) => {
  assert.ok(err instanceof ProviderError, String(err));
  assert.ok(!JSON.stringify([err.message, err.stack, err.cause]).includes(KEY), 'key leaked');
  for (const [k, v] of Object.entries(expected)) assert.equal(err[k], v, k);
  return true;
};

test('getProvider rejects unknown names', () => {
  assert.equal(getProvider('venice'), getProvider('openai_compatible'));
  for (const name of ['nope', '__proto__', undefined]) {
    assert.throws(() => getProvider(name), { code: 'unknown_provider' });
  }
});

test('mock is deterministic, labelled and honours max_tokens', async () => {
  const run = (body = BODY) => call(neverCalled, { name: 'mock', body });
  const a = await run();
  assert.deepEqual(a, await run());
  assert.match(a.text, /mock.*hello there/);
  assert.equal(a.response.choices[0].message.content, a.text);
  const short = await run({ ...BODY, max_tokens: 2 });
  assert.equal(short.usage.completion_tokens, 2);
  assert.equal(short.response.choices[0].finish_reason, 'length');
});

test('mock streams the same text and simulates failures', async () => {
  const run = (upstream_model, onChunk, signal) =>
    call(neverCalled, { name: 'mock', offer: { upstream_model }, onChunk, signal });
  const chunks = [];
  const out = await run('mock', (c) => chunks.push(c));
  assert.equal(chunks.map((c) => c.choices[0].delta.content ?? '').join(''), out.text);
  assert.equal(chunks.at(-1).choices[0].finish_reason, 'stop');

  await assert.rejects(run('mock-fail', neverCalled), fails({ retryable: true }));
  await assert.rejects(run('mock-midfail'), fails({ retryable: true }));
  let got = '';
  await assert.rejects(run('mock-midfail', (c) => { got += c.choices[0].delta.content; }),
    (err) => fails({ retryable: false, text: got })(err) && got.length > 0);

  const ac = new AbortController();
  await assert.rejects(run('mock', () => ac.abort(), ac.signal), fails({ status: 499 }));
});

test('non-stream request is rebuilt from known fields and response is sanitized', async () => {
  let seen;
  const out = await call(async (url, init) => {
    seen = { url, ...init, body: JSON.parse(init.body) };
    return Response.json({ id: 'x', model: 'up-model', secret: 1, usage, choices: [{ message: { role: 'assistant', content: 'hi', junk: 1 }, finish_reason: 'stop' }] });
  }, { body: { ...BODY, n: 9, user: 'buyer-identity' } });
  assert.equal(seen.url, 'https://8.8.8.8/v1/chat/completions');
  assert.equal(seen.redirect, 'manual');
  assert.equal(seen.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(seen.body, { messages: BODY.messages, max_tokens: 50, model: 'up-model', stream: false });
  assert.deepEqual(out, {
    response: {
      id: 'x', object: 'chat.completion', created: 5, model: 'market/model',
      choices: [{ index: 0, message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }], usage,
    },
    usage, text: 'hi',
  });
});

test('streams across arbitrary byte boundaries and returns usage separately', async () => {
  const bytes = Buffer.from(': ping\r\n\r\n' + sse(
    delta({ role: 'assistant', content: 'h\u00e9' }), delta({ content: '\u{1F600}' }),
    delta({ tool_calls: [{ index: 0, function: { name: 'f', arguments: '{}' } }] }),
    delta({}, 'stop'), { choices: [], usage }, '[DONE]').replaceAll('\n', '\r\n'));
  let sent;
  const chunks = [];
  const out = await call(async (_, init) => {
    sent = JSON.parse(init.body);
    return streamOf([...bytes].map((b) => Buffer.from([b])));
  }, { offer: { provider: 'venice' }, name: 'venice', onChunk: (c) => chunks.push(c) });
  assert.deepEqual(sent.stream_options, { include_usage: true });
  assert.equal(sent.venice_parameters.include_venice_system_prompt, false);
  assert.deepEqual(out, { usage, text: 'h\u00e9\u{1F600}f{}' });
  assert.equal(chunks.length, 4);
  assert.ok(chunks.every((c) => c.model === 'market/model' && !('usage' in c)));
});

test('SSE parser joins data lines and handles CR, CRLF and split CRLF', () => {
  const push = createSseParser();
  assert.deepEqual(push('event: x\rdata: a\r'), []);
  assert.deepEqual(push('\ndata:b\r\n\r\n'), ['a\nb']);
  assert.deepEqual(push('data: c\n\ndata: d\n\n'), ['c', 'd']);
});

test('upstream statuses map to retryable or buyer errors without leaking the body', async () => {
  for (const status of [301, 401, 402, 404, 429, 500, 503]) {
    await assert.rejects(call(async () => new Response(`bad ${KEY}`, { status })), fails({ retryable: true, status: 502 }));
  }
  for (const status of [400, 413, 422]) {
    await assert.rejects(call(async () => new Response('no', { status })), fails({ retryable: false, status }));
  }
});

test('connection errors, bad JSON and oversized responses are retryable', async () => {
  const cases = [
    async () => { throw new TypeError(`invalid header Bearer ${KEY}`); },
    async () => new Response('<html>'),
    async () => new Response('null'),
    async () => Response.json({ error: { message: KEY } }),
    async () => Response.json({ choices: [] }),
    async () => streamOf([Buffer.alloc(8_000_001, 32)]),
  ];
  for (const fetch of cases) await assert.rejects(call(fetch), fails({ retryable: true, status: 502 }));
});

test('unsafe upstream URLs never reach fetch', async () => {
  for (const base_url of ['http://8.8.8.8/v1', 'https://127.0.0.1/v1', 'https://169.254.169.254', 'https://[::1]/', 'nope', null]) {
    await assert.rejects(call(neverCalled, { offer: { base_url } }), fails({ retryable: true }));
  }
});

test('stream failures are retryable only before the first chunk', async () => {
  const run = (parts, onChunk = () => {}) => call(async () => streamOf(parts), { onChunk });
  await assert.rejects(run([]), fails({ retryable: true, text: '' }));
  await assert.rejects(run([sse('[DONE]')]), fails({ retryable: true }));
  await assert.rejects(run([sse({ error: { message: KEY } })]), fails({ retryable: true }));
  await assert.rejects(run([sse(delta({ content: 'part' }))]), fails({ retryable: false, text: 'part' }));
  await assert.rejects(run([sse(delta({ content: 'part' }), '{oops')]), fails({ retryable: false, text: 'part' }));
  const boom = new Error('buyer socket');
  await assert.rejects(run([sse(delta({ content: 'x' }))], () => { throw boom; }), (err) => err === boom);
});

test('timeouts apply to connecting and to stalled streams', async () => {
  const config = { upstreamTimeoutMs: 30 };
  let signal;
  await assert.rejects(call((_, init) => { signal = init.signal; return new Promise(() => {}); }, { config }),
    fails({ retryable: true, status: 504 }));
  assert.ok(signal.aborted);
  await assert.rejects(call(async () => streamOf([sse(delta({ content: 'a' }))], { hang: true }), { config, onChunk() {} }),
    fails({ retryable: false, status: 504, text: 'a' }));
});

test('buyer cancellation stops the upstream call', async () => {
  const done = AbortSignal.abort();
  await assert.rejects(call(neverCalled, { signal: done }), fails({ status: 499, retryable: false }));
  const ac = new AbortController();
  await assert.rejects(
    call(async () => streamOf([sse(delta({ content: 'a' }))], { hang: true }), { signal: ac.signal, onChunk: () => ac.abort() }),
    fails({ status: 499, retryable: false, text: 'a' }));
});

test('SSE parser is linear on long lines and caps the event size', () => {
  const push = createSseParser();
  const startedAt = process.cpuUsage();
  for (let i = 0; i < 900; i++) push('x'.repeat(1000));
  const { user, system } = process.cpuUsage(startedAt);
  assert.ok(user + system < 300_000, `took ${user + system} us of CPU`); // re-scanning took about 600 ms
  assert.throws(() => { for (let i = 0; i < 200; i++) push('x'.repeat(1000)); }, fails({ retryable: true }));
  const many = createSseParser();
  assert.throws(() => { for (let i = 0; i < 2000; i++) many(`data: ${'x'.repeat(1000)}\n`); }, fails({ retryable: true }));
});

test('a finished stream completes despite a late reset, stall or missing [DONE]', async () => {
  const done = sse(delta({ content: 'hi' }), delta({}, 'stop'), { choices: [], usage });
  const reset = () => {
    const parts = [done];
    return new Response(new ReadableStream({
      pull(c) { if (parts.length) c.enqueue(Buffer.from(parts.shift())); else c.error(new Error('ECONNRESET')); },
    }));
  };
  for (const res of [reset, () => streamOf([done], { hang: true }), () => streamOf([done, sse('{oops')])]) {
    assert.deepEqual(await call(async () => res(), { config: { upstreamTimeoutMs: 50 }, onChunk() {} }), { usage, text: 'hi' });
  }
  const startedAt = performance.now();
  await call(async () => streamOf([done], { hang: true }), { config: { upstreamTimeoutMs: 60_000 }, onChunk() {} });
  assert.ok(performance.now() - startedAt < 10_000);
});

test('a non-stream answer may take longer than the per-read timeout', async () => {
  const slow = async () => {
    await new Promise((r) => { setTimeout(r, 120); });
    return Response.json({ choices: [{ message: { content: 'hi' } }] });
  };
  assert.equal((await call(slow, { config: { upstreamTimeoutMs: 40 } })).text, 'hi');
  await assert.rejects(call(slow, { config: { upstreamTimeoutMs: 40 }, onChunk() {} }), fails({ status: 504 }));
});

test('time spent waiting for the buyer is not charged to the upstream', async () => {
  const parts = [sse(delta({ content: 'a' })), sse(delta({ content: 'b' }, 'stop'), '[DONE]')];
  const onChunk = () => new Promise((r) => { setTimeout(r, 80); });
  assert.equal((await call(async () => streamOf(parts), { config: { upstreamTimeoutMs: 10 }, onChunk })).text, 'ab');
});
