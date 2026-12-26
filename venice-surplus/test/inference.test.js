import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError, openDb } from '../src/lib/core.js';
import { createInference } from '../src/services/inference.js';

const MODEL = { id: 'm1', context_tokens: 1000, max_output_tokens: 100, ref_input_uusd_per_mtok: 4e6, ref_output_uusd_per_mtok: 4e6 };
const offer = (n, price = n) => ({
  id: `off${n}`, seller_id: `seller${n}`, provider: 'fake', upstream_model: `up${n}`, encrypted_key: `enc${n}`, max_concurrency: 1,
  input_uusd_per_mtok: price * 1e6, output_uusd_per_mtok: price * 1e6,
});
const chunk = (content) => ({ id: 'upstream', model: 'up', choices: [{ index: 0, delta: { content } }] });
const reply = (content, usage) => ({ response: { id: 'x', model: 'up', choices: [{ message: { role: 'assistant', content } }] }, usage, text: content });
const fail = (status) => { throw Object.assign(new Error('secret upstream detail'), { status }); };
const code = (status, name) => (err) => err instanceof AppError && err.status === status && err.code === name;

// Fakes keep one character = one token and price in whole uusd per token.
function setup({ offers = [offer(1), offer(2)], balance = 10_000, keyLimit = Infinity, chat }) {
  const db = openDb();
  db.prepare("INSERT INTO users VALUES ('buyer', 'buyer', NULL, 0)").run();
  const state = {
    balance, spent: 0, slots: {}, reserved: {}, used: {}, full: new Set(), holds: [], captures: [], failures: [], successes: [], calls: [],
  };
  const bump = (map, id, by) => { map[id] = (map[id] ?? 0) + by; };
  let now = 1000;
  const ctx = { db, config: {}, clock: () => now++, fetch: () => assert.fail('no network in unit tests') };
  ctx.services = {
    catalog: { get: (id) => { if (id !== 'm1') throw new AppError(404, 'model_not_found', 'x'); return MODEL; } },
    metering: {
      estimatePromptTokens: (messages) => messages.reduce((n, m) => n + m.content.length, 0),
      cost: (o, p, c) => (p * o.input_uusd_per_mtok + c * o.output_uusd_per_mtok) / 1e6,
      refCost: (m, p, c) => (p * m.ref_input_uusd_per_mtok + c * m.ref_output_uusd_per_mtok) / 1e6,
      normalizeUsage: (usage, { promptEstimate, completionText }) =>
        usage ?? { prompt_tokens: promptEstimate, completion_tokens: completionText.length },
    },
    router: { rank: (id, opts) => { state.rank = opts; return offers; } },
    vault: { decrypt: (blob) => blob.replace('enc', 'key') },
    health: {
      acquire: (id, max) => { if ((state.slots[id] ?? 0) >= max) return false; bump(state.slots, id, 1); return true; },
      releaseSlot: (id) => bump(state.slots, id, -1),
      success: (id) => state.successes.push(id),
      failure: (id) => state.failures.push(id),
    },
    offers: {
      reserve: (id, uusd) => { if (state.full.has(id)) return null; bump(state.reserved, id, uusd); return { offer_id: id, day: 'd', uusd }; },
      settle: (r, actual) => { bump(state.reserved, r.offer_id, -r.uusd); bump(state.used, r.offer_id, actual); },
      release: (r) => bump(state.reserved, r.offer_id, -r.uusd),
    },
    ledger: {
      hold(userId, uusd) {
        if (uusd > state.balance) throw new AppError(402, 'insufficient_balance', 'x');
        state.balance -= uusd;
        return `h${state.holds.push({ uusd, left: uusd, open: true }) - 1}`;
      },
      capture(id, uusd, sellerId) {
        const hold = state.holds[id.slice(1)];
        assert.ok(hold.open && uusd <= hold.left);
        hold.left -= uusd;
        state.captures.push({ uusd, sellerId });
      },
      closeHold(id) { const hold = state.holds[id.slice(1)]; if (hold.open) state.balance += hold.left; hold.open = false; },
    },
    accounts: {
      assertKeyBudget: (id, uusd) => { if (state.spent + uusd > keyLimit) throw new AppError(402, 'key_limit_exceeded', 'x'); },
      addKeySpend: (id, uusd) => { state.spent += uusd; },
    },
  };
  const inference = createInference(ctx, {
    getProvider: () => ({ chat: (args) => { state.calls.push(args); return chat(args); } }),
  });
  const chunks = [];
  const run = (body = {}, extra = {}) => inference.run({
    user: { id: 'buyer' }, key: { id: 'key1' }, onChunk: (c) => chunks.push(c),
    body: { model: 'm1', messages: [{ role: 'user', content: '12345' }], max_tokens: 10, ...body }, ...extra,
  });
  const row = () => db.prepare('SELECT * FROM inference_requests ORDER BY rowid DESC').get();
  const assertReleased = (cost = 0) => {
    for (const [name, map] of [['slots', state.slots], ['reserved', state.reserved]]) {
      for (const [id, n] of Object.entries(map)) assert.equal(n, 0, `${name} leaked for ${id}`);
    }
    assert.ok(state.holds.every((h) => !h.open), 'hold left open');
    assert.equal(state.balance, balance - cost);
    assert.equal(state.captures.reduce((n, c) => n + c.uusd, 0), cost);
    assert.equal(state.spent, cost);
    assert.equal(row()?.cost_uusd ?? 0, cost);
  };
  return { state, inference, run, chunks, row, assertReleased, db, ctx };
}

test('non-stream success bills actual usage and rewrites identity', async () => {
  const t = setup({ chat: async () => reply('hello', { prompt_tokens: 4, completion_tokens: 3 }) });
  const { response, meta } = await t.run({ temperature: 0.5 });
  assert.equal(response.id, meta.request_id);
  assert.equal(response.model, 'm1');
  assert.deepEqual(response.usage, { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 });
  assert.equal(meta.offer_id, 'off1');
  assert.equal(meta.cost_uusd, 7);
  assert.equal(meta.ref_cost_uusd, 28);
  assert.equal(t.state.holds[0].uusd, 30, 'hold covers the dearest candidate');
  assert.equal(t.state.rank.excludeSellerId, 'buyer');
  const [call] = t.state.calls;
  assert.equal(call.apiKey, 'key1');
  assert.equal(call.onChunk, undefined);
  assert.deepEqual(call.body, {
    temperature: 0.5, model: 'up1', messages: [{ role: 'user', content: '12345' }], max_tokens: 10, stream: false,
  });
  assert.deepEqual(t.state.successes, ['off1']);
  assert.equal(t.row().status, 'succeeded');
  t.assertReleased(7);
});

test('inflated upstream usage cannot exceed the reservation', async () => {
  const t = setup({ chat: async () => reply('a', { prompt_tokens: 1e9, completion_tokens: 1e9 }) });
  const { meta } = await t.run();
  assert.equal(meta.cost_uusd, 15);
  t.assertReleased(15);
});

test('fails over before the first chunk and pays only the offer that served', async () => {
  const t = setup({ chat: async ({ offer: o, onChunk }) => {
    if (o.id === 'off1') fail(503);
    onChunk(chunk('abc'));
    return { text: 'abc' };
  } });
  const meta = await t.run({ stream: true });
  assert.equal(meta.offer_id, 'off2');
  assert.equal(meta.cost_uusd, 16);
  assert.deepEqual(t.state.captures, [{ uusd: 16, sellerId: 'seller2' }]);
  assert.deepEqual(t.state.failures, ['off1']);
  assert.equal(t.row().attempts, 2);
  assert.equal(t.chunks.length, 1);
  t.assertReleased(16);
});

test('stops after three failed offers at no cost, without leaking upstream detail', async () => {
  const t = setup({ offers: [1, 2, 3, 4].map((n) => offer(n)), chat: async () => fail(500) });
  await assert.rejects(t.run(), (err) => code(502, 'upstream_failed')(err) && !err.message.includes('secret'));
  assert.equal(t.state.calls.length, 3);
  assert.equal(t.row().status, 'failed');
  assert.equal(t.row().error_code, 'upstream_failed');
  t.assertReleased();
});

test('a request rejected as invalid does not hurt offer health', async () => {
  const t = setup({ chat: async () => fail(400) });
  await assert.rejects(t.run(), code(400, 'upstream_rejected'));
  assert.deepEqual(t.state.failures, []);
  t.assertReleased();
});

test('an empty upstream answer fails over', async () => {
  for (const stream of [true, false]) {
    const t = setup({ offers: [offer(1)], chat: async () => ({}) });
    await assert.rejects(t.run({ stream }), code(502, 'upstream_failed'));
    t.assertReleased();
  }
});

test('mid-stream failure is partial, bills delivered tokens only and never fails over', async () => {
  const t = setup({ chat: async ({ onChunk }) => { onChunk(chunk('ab')); onChunk(chunk('c')); fail(500); } });
  const meta = await t.run({ stream: true });
  assert.equal(meta.status, 'partial');
  assert.equal(meta.cost_uusd, 3);
  assert.equal(t.state.calls.length, 1);
  assert.equal(t.chunks.at(-1).error.code, 'upstream_interrupted');
  assert.deepEqual(t.state.failures, ['off1']);
  assert.equal(t.row().status, 'partial');
  assert.equal(t.row().completion_tokens, 3);
  t.assertReleased(3);
});

test('a stream that fails before any text fails over and costs nothing', async () => {
  const t = setup({ chat: async ({ onChunk }) => { onChunk({ choices: [{ delta: { role: 'assistant' } }] }); fail(500); } });
  await assert.rejects(t.run({ stream: true }), code(502, 'upstream_failed'));
  assert.equal(t.state.calls.length, 2);
  assert.equal(t.chunks.length, 0);
  t.assertReleased();
});

test('an opening role chunk is sent with the first text, chunks without output are dropped', async () => {
  const t = setup({ chat: async ({ offer: o, onChunk }) => {
    onChunk({ choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] });
    if (o.id === 'off1') fail(500);
    onChunk(chunk('ab'));
    onChunk({ choices: [{}] });
    onChunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
    return {};
  } });
  const meta = await t.run({ stream: true });
  assert.equal(meta.offer_id, 'off2');
  assert.deepEqual(t.chunks.map((c) => c.choices[0]), [
    { index: 0, delta: { role: 'assistant', content: 'ab' } }, { index: 0, delta: {}, finish_reason: 'stop' }]);
});

test('an empty answer is not billed, whatever usage the upstream claims', async () => {
  const usage = { prompt_tokens: 1e9, completion_tokens: 1e9 };
  for (const stream of [true, false]) {
    const t = setup({ offers: [offer(1)], chat: async ({ onChunk }) => {
      onChunk?.({ choices: [{ index: 0, delta: { content: '' }, finish_reason: 'stop' }] });
      return stream ? { usage, text: '' } : reply('', usage);
    } });
    await assert.rejects(t.run({ stream }), code(502, 'upstream_failed'));
    assert.deepEqual(t.state.failures, ['off1']);
    t.assertReleased();
  }
});

test('one seller with many bad offers cannot use up the attempts', async () => {
  for (const status of [400, 500]) {
    const evil = [1, 2, 3, 4].map((n) => ({ ...offer(n, 1), seller_id: 'evil' }));
    const t = setup({ offers: [...evil, offer(5)], chat: async ({ offer: o }) => (o.seller_id === 'evil' ? fail(status) : reply('ok')) });
    assert.equal((await t.run()).meta.offer_id, 'off5');
    assert.equal(t.row().attempts, 2);
    assert.deepEqual(t.state.failures, ['off1'], 'the rejection counts once another offer accepted the request');
  }
});

test('several sellers that reject everything cannot block a healthy offer', async () => {
  const t = setup({ offers: [1, 2, 3, 4].map((n) => offer(n)), chat: async ({ offer: o }) => (o.id === 'off4' ? reply('ok') : fail(400)) });
  await assert.rejects(t.run(), code(400, 'upstream_rejected'));
  for (let i = 0; i < 5; i++) assert.equal((await t.run()).meta.offer_id, 'off4');
  assert.equal(t.state.failures.length, 10);
});

test('a seller gets more attempts when nobody else is left', async () => {
  const t = setup({ offers: [offer(1), { ...offer(2), seller_id: 'seller1' }], chat: async ({ offer: o }) => (o.id === 'off1' ? fail(500) : reply('ok')) });
  assert.equal((await t.run()).meta.offer_id, 'off2');
});

test('leaving or breaking after finish_reason bills the complete answer', async () => {
  for (const leaves of [true, false]) {
    const buyer = new AbortController();
    const t = setup({ chat: async ({ onChunk }) => {
      onChunk(chunk('abc'));
      onChunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
      if (leaves) buyer.abort();
      fail(499);
    } });
    const meta = await t.run({ stream: true }, { signal: buyer.signal });
    assert.equal(meta.status, 'succeeded');
    assert.equal(meta.cost_uusd, 8);
    assert.deepEqual(t.state.failures, []);
    t.assertReleased(8);
  }
});

test('unknown parameters are accepted when they ask for nothing', async () => {
  const t = setup({ chat: async () => reply('x') });
  await t.run({ tools: null, logprobs: null, response_format: { type: 'text' } });
  assert.deepEqual(Object.keys(t.state.calls[0].body).sort(), ['max_tokens', 'messages', 'model', 'stream']);
  await assert.rejects(t.run({ response_format: { type: 'json_object' } }), code(400, 'unsupported_parameter'));
});

const untilAborted = (signal) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

test('buyer abort mid-stream bills the prompt and delivered tokens and spares the offer', async () => {
  const buyer = new AbortController();
  const t = setup({ chat: async ({ onChunk, signal }) => {
    onChunk(chunk('abcd'));
    setImmediate(() => buyer.abort());
    await untilAborted(signal);
  } });
  const meta = await t.run({ stream: true }, { signal: buyer.signal });
  assert.equal(meta.status, 'partial');
  assert.equal(t.row().prompt_tokens, t.state.rank.promptTokens);
  assert.equal(t.row().completion_tokens, 4);
  assert.equal(meta.cost_uusd, t.state.rank.promptTokens + 4);
  assert.equal(t.chunks.length, 1);
  assert.deepEqual(t.state.failures, []);
  assert.equal(t.row().error_code, 'client_closed_request');
  t.assertReleased(meta.cost_uusd);
});

test('buyer abort before output costs nothing and stops failover', async () => {
  const buyer = new AbortController();
  const t = setup({ chat: async ({ signal }) => { setImmediate(() => buyer.abort()); await untilAborted(signal); } });
  await assert.rejects(t.run({}, { signal: buyer.signal }), code(499, 'client_closed_request'));
  assert.equal(t.state.calls.length, 1);
  assert.deepEqual(t.state.failures, []);
  t.assertReleased();
});

test('a request aborted before it starts never reaches a provider', async () => {
  const t = setup({ chat: async () => reply('x') });
  await assert.rejects(t.run({}, { signal: AbortSignal.abort() }), code(499, 'client_closed_request'));
  assert.equal(t.state.calls.length, 0);
  t.assertReleased();
});

test('a failing buyer connection is treated as the buyer leaving', async () => {
  const t = setup({ chat: async ({ onChunk }) => { onChunk(chunk('abc')); return {}; } });
  const meta = await t.run({ stream: true }, { onChunk: () => { throw new Error('EPIPE'); } });
  assert.equal(meta.status, 'partial');
  assert.equal(meta.cost_uusd, 0);
  assert.deepEqual(t.state.failures, []);
  t.assertReleased();
});

test('insufficient balance and key limit fail before any provider call', async () => {
  for (const [options, name] of [[{ balance: 29 }, 'insufficient_balance'], [{ keyLimit: 29 }, 'key_limit_exceeded']]) {
    const t = setup({ ...options, chat: async () => reply('x') });
    await assert.rejects(t.run(), code(402, name));
    assert.equal(t.state.calls.length, 0);
    assert.equal(t.row().error_code, name);
    t.assertReleased();
  }
});

test('parallel requests share one key limit', async () => {
  let finish;
  const gate = new Promise((resolve) => { finish = resolve; });
  const t = setup({ offers: [offer(1), { ...offer(2, 1), max_concurrency: 2 }], keyLimit: 20,
    chat: async () => { await gate; return reply('x', { prompt_tokens: 1, completion_tokens: 1 }); } });
  const first = t.run();
  await assert.rejects(t.run(), code(402, 'key_limit_exceeded'));
  finish();
  await first;
  await t.run();
  assert.equal(t.state.spent, 4);
});

test('busy and full offers are skipped without using up attempts', async () => {
  const t = setup({ offers: [1, 2, 3, 4, 5].map((n) => offer(n, 1)), chat: async () => reply('x', { prompt_tokens: 1, completion_tokens: 1 }) });
  t.state.slots.off1 = 1;
  for (const id of ['off2', 'off3', 'off4']) t.state.full.add(id);
  assert.equal((await t.run()).meta.offer_id, 'off5');
  assert.equal(t.row().attempts, 1);
  t.state.slots.off1 = 0;
  t.assertReleased(2);
});

test('no capacity gives 503', async () => {
  const t = setup({ offers: [], chat: async () => reply('x') });
  await assert.rejects(t.run(), code(503, 'no_capacity'));
  assert.equal(t.row().status, 'failed');
});

test('a settlement error rolls back the charge and releases everything', async () => {
  const t = setup({ chat: async () => reply('x', { prompt_tokens: 1, completion_tokens: 1 }) });
  t.ctx.services.ledger.capture = () => { throw new Error('ledger down'); };
  await assert.rejects(t.run(), /ledger down/);
  assert.equal(t.row().status, 'failed');
  assert.equal(t.row().error_code, 'internal_error');
  t.assertReleased();
});

test('a reserve error does not leak the slot', async () => {
  const t = setup({ chat: async () => reply('x') });
  t.ctx.services.offers.reserve = () => { throw new Error('db down'); };
  await assert.rejects(t.run(), /db down/);
  t.assertReleased();
});

test('free offers need no hold', async () => {
  const t = setup({ offers: [offer(1, 0)], balance: 0, chat: async () => reply('x') });
  assert.equal((await t.run()).meta.cost_uusd, 0);
  assert.equal(t.state.holds.length, 0);
  t.assertReleased();
});

test('stream usage is ours: upstream usage is stripped, billed usage sent on request', async () => {
  const t = setup({ chat: async ({ onChunk }) => {
    onChunk({ ...chunk('ab'), usage: { prompt_tokens: 999 } });
    onChunk({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 2 } });
    return { usage: { prompt_tokens: 5, completion_tokens: 2 } };
  } });
  const meta = await t.run({ stream: true, stream_options: { include_usage: true } });
  assert.equal(t.chunks.length, 2);
  assert.equal(t.chunks[0].usage, undefined);
  assert.equal(t.chunks[0].id, meta.request_id);
  assert.equal(t.chunks[1].usage.total_tokens, 7);
  t.assertReleased(7);
});

test('invalid input is refused before a request row exists', async () => {
  const t = setup({ chat: async () => reply('x') });
  const cases = [
    { model: 5 }, { messages: [] }, { messages: [null] }, { messages: [{ role: 'user', content: 5 }] },
    { messages: [{ role: 'user', content: [{ type: 'image_url' }] }] }, { max_tokens: 0 }, { max_tokens: 1.5 }, { max_tokens: 101 },
    { stream: 'yes' }, { n: 2 }, { tools: [] }, { temperature: '1' }, { temperature: 3 }, { seed: 0.1 }, { stop: [] },
  ];
  for (const body of cases) await assert.rejects(t.run(body), (err) => err.status === 400, JSON.stringify(body));
  await assert.rejects(t.run({ model: 'nope' }), code(404, 'model_not_found'));
  assert.equal(t.row(), undefined);
});

test('lists hide the other party', async () => {
  const t = setup({ chat: async () => reply('x') });
  await t.run();
  const [bought] = t.inference.listForBuyer('buyer');
  const [sold] = t.inference.listForSeller('seller1');
  assert.equal(bought.id, sold.id);
  assert.ok(!('seller_id' in bought));
  assert.ok(!('buyer_id' in sold) && !('api_key_id' in sold));
  assert.deepEqual(t.inference.listForSeller('seller2'), []);
});
