import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/lib/core.js';
import { createCatalog } from '../src/services/catalog.js';
import { createMetering } from '../src/services/metering.js';

const metering = createMetering({});
const offer = { input_uusd_per_mtok: 1_000_000, output_uusd_per_mtok: 3_000_000 };
const model = {
  id: 'm/one', name: 'One', context_tokens: 1000, max_output_tokens: 100,
  ref_input_uusd_per_mtok: 2_000_000, ref_output_uusd_per_mtok: 4_000_000,
};

test('prompt estimate counts UTF-8 bytes, extra fields and overhead', () => {
  const estimate = metering.estimatePromptTokens;
  assert.equal(estimate([{ role: 'user', content: 'hello' }]), 13);
  assert.equal(estimate([{ role: 'user', content: '\u00e9' }, { role: 'assistant', content: null }]), 18);
  assert.equal(estimate([{ role: 'user', content: [{ type: 'text', text: 'abc' }] }]), 11);
  assert.equal(estimate([{ role: 'user', content: '', name: 'bo' }]), 8 + '{"name":"bo"}'.length);
});

test('prompt estimate rejects input it cannot bound', () => {
  const image = [{ type: 'image_url', image_url: { url: 'https://x.invalid/a.png' } }];
  for (const messages of [undefined, [], [null], [{ content: 'x' }], [{ role: 'x', content: 'x' }],
    [{ role: 'user', content: 5 }], [{ role: 'user', content: image }], [{ role: 'user', content: [null] }]]) {
    assert.throws(() => metering.estimatePromptTokens(messages), { status: 400, code: 'invalid_messages' });
  }
});

test('cost rounds up per side and supports reference prices', () => {
  assert.equal(metering.cost(offer, 10, 5), 25);
  assert.equal(metering.cost({ input_uusd_per_mtok: 1, output_uusd_per_mtok: 1 }, 1, 1), 2);
  assert.equal(metering.cost(offer, 0, 0), 0);
  assert.equal(metering.cost({ input_uusd_per_mtok: 0, output_uusd_per_mtok: 0 }, 9, 9), 0);
  assert.equal(metering.refCost(model, 10, 5), 40);
  assert.equal(metering.cost(model, 10, 5), 40);
  // The intermediate product is above 2^53 and must stay exact.
  assert.equal(metering.cost({ input_uusd_per_mtok: 10_000_000_001, output_uusd_per_mtok: 0 }, 1_000_001, 0), 10_000_010_002);
});

test('cost rejects invalid numbers', () => {
  for (const n of [-1, 1.5, NaN, Infinity, '1', undefined]) {
    assert.throws(() => metering.cost(offer, n, 0), { code: 'invalid_metering' });
  }
  assert.throws(() => metering.cost({ ...offer, output_uusd_per_mtok: -1 }, 1, 1), { code: 'invalid_metering' });
  assert.throws(() => metering.cost(offer, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), { code: 'invalid_metering' });
});

test('usage is accepted within limits and clamped above them', () => {
  const limits = { promptEstimate: 100, completionText: 'x'.repeat(50), maxTokens: 20 };
  assert.deepEqual(metering.normalizeUsage({ prompt_tokens: 30, completion_tokens: 7 }, limits),
    { prompt_tokens: 30, completion_tokens: 7, estimated: false });
  assert.deepEqual(metering.normalizeUsage({ prompt_tokens: 1e9, completion_tokens: 1e9 }, limits),
    { prompt_tokens: 100, completion_tokens: 20, estimated: false });
  assert.equal(metering.normalizeUsage({ prompt_tokens: 1, completion_tokens: 1e9 },
    { promptEstimate: 100, completionText: 'hello' }).completion_tokens, 5);
  // A token covers at least one byte, so short text cannot be billed up to maxTokens.
  for (const [completionText, tokens] of [['', 0], ['h\u00e9', 3]]) {
    assert.equal(metering.normalizeUsage({ prompt_tokens: 1, completion_tokens: 1e9 }, { ...limits, completionText }).completion_tokens, tokens);
  }
});

test('missing or malformed usage is estimated', () => {
  const limits = { promptEstimate: 100, completionText: 'hello', maxTokens: 20 };
  const estimated = { prompt_tokens: 25, completion_tokens: 2, estimated: true };
  for (const usage of [undefined, null, {}, 'x', { prompt_tokens: -1, completion_tokens: 1.5 }]) {
    assert.deepEqual(metering.normalizeUsage(usage, limits), estimated);
  }
  assert.deepEqual(metering.normalizeUsage({ prompt_tokens: 9, completion_tokens: '9' }, limits),
    { ...estimated, prompt_tokens: 9 });
  assert.equal(metering.normalizeUsage(null, { ...limits, completionText: 'x'.repeat(500) }).completion_tokens, 20);
  assert.equal(metering.normalizeUsage(null, { ...limits, completionText: '' }).completion_tokens, 0);
});

test('catalog upserts, reads and validates models', () => {
  const db = openDb();
  const catalog = createCatalog({ db });
  assert.deepEqual(catalog.upsert(model), { ...model, modality: 'text' });
  assert.equal(catalog.upsert({ ...model, name: 'Two' }).name, 'Two');
  assert.equal(catalog.list().length, 1);
  for (const id of ['nope', undefined, {}]) assert.throws(() => catalog.get(id), { status: 404, code: 'model_not_found' });
  for (const patch of [{ id: '' }, { id: 'a b' }, { name: ' ' }, { modality: 1 }, { context_tokens: 0 },
    { max_output_tokens: 1001 }, { ref_input_uusd_per_mtok: -1 }, { ref_output_uusd_per_mtok: 1.5 }]) {
    assert.throws(() => catalog.upsert({ ...model, ...patch }), { status: 400, code: 'invalid_model' });
  }
  assert.throws(() => catalog.upsert(null), { code: 'invalid_model' });
  db.close();
});

test('seeding is repeatable and keeps edited models', () => {
  const db = openDb();
  const catalog = createCatalog({ db });
  const [first, ...rest] = catalog.seedDefaults();
  assert.equal(rest.length, 7);
  catalog.upsert({ ...first, name: 'Edited' });
  assert.equal(catalog.seedDefaults().length, 8);
  assert.equal(catalog.get(first.id).name, 'Edited');
  db.close();
});
