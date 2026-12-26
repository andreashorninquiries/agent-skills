import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AppError, openDb, tx } from '../src/lib/core.js';
import { createOffers } from '../src/services/offers.js';

const MIDNIGHT = Date.UTC(2026, 0, 2);
const SECRET = 'sk-upstream-secret';
const MODEL = 'org/model-a';
const mock = { model_id: MODEL, provider: 'mock', discount_percent: 50, daily_cap_uusd: 1000 };
const remote = { ...mock, provider: 'openai_compatible', base_url: 'https://llm.example.com/v1/', api_key: SECRET };

function setup(t, { path, config = {} } = {}) {
  const db = openDb(path);
  t.after(() => db.close());
  for (const id of ['alice', 'bob']) db.prepare('INSERT OR IGNORE INTO users VALUES (?, ?, NULL, 0)').run(id, id);
  db.prepare(`INSERT OR IGNORE INTO models VALUES (?, 'A', 'text', 8000, 1000, 333, 1001)`).run(MODEL);
  const time = { now: MIDNIGHT - 1 };
  const ctx = { db, config, clock: () => time.now, services: {
    catalog: { get(id) {
      const model = db.prepare('SELECT * FROM models WHERE id = ?').get(id);
      if (!model) throw new AppError(404, 'model_not_found', 'Model not found');
      return model;
    } },
    vault: { encrypt: (s) => `enc:${Buffer.from(s).toString('base64')}` },
  } };
  ctx.services.offers = createOffers(ctx);
  return { db, time, offers: ctx.services.offers };
}
const status = (code) => (err) => err instanceof AppError && err.status === code;
const usage = (db, id) => db.prepare('SELECT day, reserved_uusd r, used_uusd u FROM offer_usage WHERE offer_id = ? ORDER BY day')
  .all(id).map((x) => [x.day, x.r, x.u]);

test('create applies the discount, rounded in the buyer\'s favour, and defaults', (t) => {
  const { offers } = setup(t);
  const o = offers.create('alice', mock);
  assert.deepEqual([o.input_uusd_per_mtok, o.output_uusd_per_mtok], [166, 500]);
  assert.deepEqual([o.upstream_model, o.max_concurrency, o.status, o.simulated], [MODEL, 4, 'active', true]);
  const { base_url, ...venice } = { ...remote, provider: 'venice' };
  assert.equal(offers.create('alice', venice).base_url, 'https://api.venice.ai/api/v1');
  assert.equal(offers.create('alice', remote).base_url, 'https://llm.example.com/v1');
});

test('create rejects invalid input', (t) => {
  const { offers } = setup(t);
  const cases = [
    { daily_cap_uusd: 0 }, { daily_cap_uusd: 1.5 }, { daily_cap_uusd: 2 ** 53 }, { daily_cap_uusd: '10' },
    { discount_percent: 96 }, { discount_percent: -1 }, { discount_percent: 1.5 }, { discount_percent: undefined },
    { input_uusd_per_mtok: 1, output_uusd_per_mtok: 1 },
    { discount_percent: undefined, input_uusd_per_mtok: 1 },
    { discount_percent: undefined, input_uusd_per_mtok: -1, output_uusd_per_mtok: 1 },
    { max_concurrency: 0 }, { provider: 'other' }, { seller_id: 'bob' }, { model_id: 7 },
    { provider: 'venice' }, { provider: 'openai_compatible', api_key: SECRET },
  ];
  for (const c of cases) assert.throws(() => offers.create('alice', { ...mock, ...c }), status(400), JSON.stringify(c));
  for (const base_url of ['http://llm.example.com', 'https://u:p@llm.example.com', 'file:///etc/passwd', 'nope', 'https://x.com/?a=1']) {
    assert.throws(() => offers.create('alice', { ...remote, base_url }), status(400), base_url);
  }
  assert.throws(() => offers.create('alice', { ...remote, api_key: 'secret\r\nX-Evil: 1' }),
    (e) => status(400)(e) && !e.message.includes('secret'));
  for (const v of [null, [], 'x']) assert.throws(() => offers.create('alice', v), status(400));
  assert.throws(() => offers.create('alice', { ...mock, model_id: 'missing' }), status(404));
  assert.equal(offers.listMine('alice').length, 0);
});

test('plain http upstreams are accepted only with allowPrivateUpstreams', (t) => {
  const { offers } = setup(t, { config: { allowPrivateUpstreams: true } });
  assert.equal(offers.create('alice', { ...remote, base_url: 'http://127.0.0.1:9/v1' }).base_url, 'http://127.0.0.1:9/v1');
});

test('book is cheapest first and leaks no seller data', (t) => {
  const { offers } = setup(t);
  const dear = offers.create('alice', { ...remote, discount_percent: 10, upstream_model: 'private-deployment' });
  const cheap = offers.create('bob', { ...mock, discount_percent: 90 });
  const paused = offers.create('bob', mock);
  offers.setStatus('bob', paused.id, 'paused');

  const book = offers.book(MODEL);
  assert.deepEqual(book.map((o) => o.id), [cheap.id, dear.id]);
  for (const row of book) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'input_uusd_per_mtok', 'model_id', 'output_uusd_per_mtok',
      'provider', 'remaining_today_uusd', 'simulated']);
  }
  assert.doesNotMatch(JSON.stringify(book), /alice|bob|example\.com|private-deployment|enc:|secret/);
  assert.throws(() => offers.book('missing'), status(404));
});

test('the upstream key is never returned to the seller, but candidates keep it', (t) => {
  const { offers } = setup(t);
  const created = offers.create('alice', remote);
  const seen = [created, offers.update('alice', created.id, { api_key: `${SECRET}2` }), offers.setStatus('alice', created.id, 'paused'),
    offers.setStatus('alice', created.id, 'active'), offers.listMine('alice')];
  assert.doesNotMatch(JSON.stringify(seen), /enc:|secret|encrypted/);
  assert.equal(created.has_api_key, true);
  const [full] = offers.candidates(MODEL);
  assert.equal(full.encrypted_key, `enc:${Buffer.from(`${SECRET}2`).toString('base64')}`);
  assert.equal(full.seller_id, 'alice');
});

test('sellers cannot see or change each other\'s offers', (t) => {
  const { offers } = setup(t);
  const { id } = offers.create('alice', mock);
  assert.deepEqual(offers.listMine('bob'), []);
  assert.throws(() => offers.update('bob', id, { daily_cap_uusd: 1 }), status(404));
  assert.throws(() => offers.setStatus('bob', id, 'deleted'), status(404));
  assert.equal(offers.listMine('alice')[0].daily_cap_uusd, 1000);
});

test('update changes only what is given and protects the stored key', (t) => {
  const { offers } = setup(t);
  const o = offers.create('alice', remote);
  assert.deepEqual(offers.update('alice', o.id, { output_uusd_per_mtok: 7 }), { ...o, output_uusd_per_mtok: 7 });
  assert.equal(offers.update('alice', o.id, { discount_percent: 0 }).output_uusd_per_mtok, 1001);
  assert.throws(() => offers.update('alice', o.id, { base_url: 'https://evil.example.com' }), status(400));
  assert.equal(offers.update('alice', o.id, { base_url: 'https://new.example.com', api_key: 'k' }).base_url, 'https://new.example.com');
  for (const patch of [{ model_id: MODEL }, { seller_id: 'bob' }, { daily_cap_uusd: -1 }]) {
    assert.throws(() => offers.update('alice', o.id, patch), status(400));
  }
});

test('deleting is final and erases the key', (t) => {
  const { db, offers } = setup(t);
  const { id } = offers.create('alice', remote);
  assert.throws(() => offers.setStatus('alice', id, 'nope'), status(400));
  assert.equal(offers.setStatus('alice', id, 'deleted').status, 'deleted');
  assert.equal(db.prepare('SELECT encrypted_key k FROM offers WHERE id = ?').get(id).k, null);
  assert.throws(() => offers.setStatus('alice', id, 'active'), status(404));
  assert.deepEqual([offers.listMine('alice'), offers.book(MODEL), offers.candidates(MODEL)], [[], [], []]);
  assert.equal(offers.reserve(id, 1), null);
});

test('the cap covers used plus reserved, and settling frees the difference', (t) => {
  const { db, offers } = setup(t);
  const { id } = offers.create('alice', mock);
  assert.equal(offers.reserve(id, 1001), null);
  const a = offers.reserve(id, 600);
  assert.deepEqual(a, { offer_id: id, day: '2026-01-01', uusd: 600 });
  assert.equal(offers.reserve(id, 401), null);
  const b = offers.reserve(id, 400);
  assert.deepEqual(offers.book(MODEL), [], 'sold out offers leave the book');
  assert.throws(() => offers.settle(a, 601), status(400));
  offers.settle(a, 250);
  assert.equal(offers.listMine('alice')[0].remaining_today_uusd, 350);
  offers.release(a);
  offers.settle(a, 250);
  assert.deepEqual(usage(db, id), [['2026-01-01', 400, 250]], 'closing twice changes nothing');
  offers.release(b);
  assert.equal(offers.reserve(id, 751), null);
  assert.ok(offers.reserve(id, 750));
});

test('reserve validates the amount and refuses paused, unknown or shrunk offers', (t) => {
  const { offers } = setup(t);
  const { id } = offers.create('alice', mock);
  for (const n of [-1, 0.5, NaN, 2 ** 53, '1']) assert.throws(() => offers.reserve(id, n), status(400));
  assert.equal(offers.reserve('missing', 1), null);
  offers.settle(offers.reserve(id, 500), 500);
  offers.update('alice', id, { daily_cap_uusd: 100 });
  assert.equal(offers.listMine('alice')[0].remaining_today_uusd, 0);
  assert.equal(offers.reserve(id, 1), null);
  offers.update('alice', id, { daily_cap_uusd: 1000 });
  offers.setStatus('alice', id, 'paused');
  assert.equal(offers.reserve(id, 1), null);
});

test('two connections contending for one cap never oversell', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'offers-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const one = setup(t, { path: join(dir, 'x.db') });
  const two = setup(t, { path: join(dir, 'x.db') });
  const { id } = one.offers.create('alice', mock);
  const wins = Array.from({ length: 20 }, (_, i) => (i % 2 ? one : two).offers.reserve(id, 300)).filter(Boolean);
  assert.equal(wins.length, 3);
  assert.deepEqual(usage(two.db, id), [['2026-01-01', 900, 0]]);
});

test('capacity resets at 00:00 UTC and old reservations settle on their own day', (t) => {
  const { db, time, offers } = setup(t);
  const { id } = offers.create('alice', mock);
  const settled = offers.reserve(id, 700);
  const released = offers.reserve(id, 300);
  assert.equal(offers.reserve(id, 1), null);

  time.now = MIDNIGHT;
  assert.equal(offers.book(MODEL)[0].remaining_today_uusd, 1000);
  const next = offers.reserve(id, 1000);
  assert.equal(next.day, '2026-01-02');
  offers.settle(settled, 650);
  offers.release(released);
  assert.deepEqual(usage(db, id), [['2026-01-01', 0, 650], ['2026-01-02', 1000, 0]]);
  assert.equal(offers.reserve(id, 1), null, 'yesterday\'s settlement frees nothing today');
});

test('a settlement rolled back by the caller can still be released', (t) => {
  const { db, offers } = setup(t);
  const { id } = offers.create('alice', mock);
  const reservation = offers.reserve(id, 600);
  assert.throws(() => tx(db, () => {
    offers.settle(reservation, 250);
    throw new Error('disk full');
  }), /disk full/);
  assert.deepEqual(usage(db, id), [['2026-01-01', 600, 0]]);
  offers.release(reservation);
  offers.release(reservation);
  assert.deepEqual(usage(db, id), [['2026-01-01', 0, 0]]);
});

test('a seller can have 50 live offers; paused ones count, deleted ones do not', (t) => {
  const { offers } = setup(t);
  const ids = Array.from({ length: 50 }, () => offers.create('alice', mock).id);
  offers.setStatus('alice', ids[0], 'paused');
  const full = (err) => status(409)(err) && err.code === 'offer_limit_reached';
  assert.throws(() => offers.create('alice', mock), full);
  offers.create('bob', mock);
  offers.setStatus('alice', ids[0], 'deleted');
  offers.create('alice', mock);
  assert.throws(() => offers.create('alice', mock), full);
});

test('book returns only the 200 cheapest offers', (t) => {
  const { db, offers } = setup(t);
  for (let s = 0; s < 5; s++) {
    db.prepare('INSERT INTO users VALUES (?, ?, NULL, 0)').run(`s${s}`, `s${s}`);
    for (let i = 0; i < 50; i++) {
      offers.create(`s${s}`, { ...mock, discount_percent: undefined, input_uusd_per_mtok: 250 - (s * 50 + i), output_uusd_per_mtok: 0 });
    }
  }
  const prices = offers.book(MODEL).map((o) => o.input_uusd_per_mtok);
  assert.deepEqual(prices, Array.from({ length: 200 }, (_, i) => i + 1));
  assert.equal(offers.candidates(MODEL).length, 250, 'routing still sees every offer');
});
