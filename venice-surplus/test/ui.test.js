// The browser views against a real in-memory server, on the fake DOM in helpers/dom.js.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, afterEach, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { installDom } from './helpers/dom.js';

const USD = 1_000_000;
const MODEL = 'llama-3.3-70b';
const LISTING = {
  title: 'Box', gpu_model: 'H100', gpus_per_unit: 1, vram_gb: 80, vcpus: 16, ram_gb: 128, disk_gb: 500,
  region: 'eu', price_uusd_per_hour: USD, units_total: 2,
};

const { newRoot } = installDom();
const { parseUsd, setKey } = await import('../public/api.js');
const views = {};
for (const name of ['account', 'compute', 'playground', 'sell']) views[name] = await import(`../public/views/${name}.js`);

const realFetch = globalThis.fetch;
let app;
let sent; // every request the views made: { method, path, body }
let sellerKey;
let sellerId;

globalThis.fetch = (path, options = {}) => {
  sent.push({ method: options.method, path, body: options.body && JSON.parse(options.body) });
  return realFetch(`http://127.0.0.1:${app.server.address().port}${path}`, options);
};
after(() => { globalThis.fetch = realFetch; });

beforeEach(async () => {
  sent = [];
  app = createApp({ dbPath: ':memory:', config: { rateLimitPerMin: 10_000 } });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  ({ api_key: sellerKey, user: { id: sellerId } } = app.ctx.services.accounts.register({ handle: 'seller' }));
});

afterEach(() => app.close());

async function show(name) {
  const root = newRoot();
  await views[name].render(root);
  return root;
}

function signInBuyer() {
  const { api_key, user } = app.ctx.services.accounts.register({ handle: 'buyer' });
  app.ctx.services.ledger.faucet(user.id, 100 * USD);
  setKey(api_key);
  return user;
}

async function fill(form, values) {
  for (const [name, value] of Object.entries(values)) form.field(name).value = value;
  await form.fire('input');
}

test('parseUsd accepts only well-formed thousands separators', () => {
  for (const [text, uusd] of [['25', 25], ['$0.50', 0.5], ['1,000', 1000], ['12,345,678.9', 12_345_678.9], ['1000', 1000]]) {
    assert.equal(parseUsd(text), uusd * USD, text);
  }
  for (const text of ['0,250', '0,500', '1,50', '1234,567', '1,2345', ',500', '1,000,', '1.0,000', '', '-1']) {
    assert.throws(() => parseUsd(text), /dollar amount/, text);
  }
});

test('the new key card stays through other account actions until it is dismissed', async () => {
  setKey(null);
  const root = await show('account');
  const register = root.form('Create account');
  register.field('handle').value = 'newcomer';
  await register.fire('submit');
  assert.match(root.textContent, /Save your new API key/);

  await root.form('Add test balance').fire('submit');
  assert.match(root.textContent, /Added \$10\.00/);
  const create = root.form('Create key');
  create.field('name').value = 'second';
  await create.fire('submit');
  assert.match(root.textContent, /API key "default"/);
  assert.match(root.textContent, /API key "second"/);

  const again = await show('account'); // left the page and came back
  await again.button('I have saved it').fire('click');
  assert.doesNotMatch(again.textContent, /API key "default"/);
  assert.match(again.textContent, /API key "second"/);

  await again.button('Sign out').fire('click');
  signInBuyer();
  assert.doesNotMatch((await show('account')).textContent, /Save your new API key/);
});

test('too large a faucet request is explained in dollars', async () => {
  signInBuyer();
  const root = await show('account');
  const form = root.form('Add test balance');
  form.field('amount').value = '500';
  await form.fire('submit');
  assert.match(form.textContent, /usual limit is \$100/);
  assert.doesNotMatch(form.textContent, /micro/);
});

test('sell: actions, edits and deletes report a result and keep focus', async () => {
  app.ctx.services.offers.create(sellerId, { model_id: MODEL, provider: 'mock', discount_percent: 10, daily_cap_uusd: USD });
  setKey(sellerKey);
  const root = await show('sell');
  const focused = () => document.activeElement.textContent;

  root.button(`Pause ${MODEL}`).focus();
  await root.button(`Pause ${MODEL}`).fire('click');
  assert.match(focused(), /is now paused/);

  await root.button(`Edit ${MODEL}`).fire('click');
  await root.form('Save changes').fire('submit');
  assert.match(focused(), /was updated/);
  assert.ok(!root.form('Save changes'));

  await root.button(`Edit ${MODEL}`).fire('click');
  await root.button(`Delete ${MODEL}`).fire('click');
  assert.match(focused(), /was deleted/);
  assert.ok(!root.form('Save changes'));
});

test('sell: amounts out of range are refused in dollars before anything is sent', async () => {
  setKey(sellerKey);
  const root = await show('sell');
  const listing = root.form('List GPUs');
  await fill(listing, { title: 'Box', gpu_model: 'H100', vram_gb: 80, vcpus: 1, ram_gb: 1, disk_gb: 1, region: 'eu', price_uusd_per_hour: '5000' });
  await listing.fire('submit');
  assert.match(listing.textContent, /must be at most \$1,000\.00/);
  const offer = root.form('Create offer');
  await fill(offer, { daily_cap_uusd: '0' });
  await offer.fire('submit');
  assert.match(offer.textContent, /must be at least \$0\.000001/);
  assert.ok(!sent.some((r) => r.method === 'POST'));
});

test('compute: no hold is quoted for a lease that cannot start, and a price rise is refused', async () => {
  const { compute, ledger } = app.ctx.services;
  const { id } = compute.createListing(sellerId, LISTING);
  const buyer = signInBuyer();
  const root = await show('compute');
  await root.button('Rent Box').fire('click');
  const rent = root.form('Start simulated lease');
  await fill(rent, { hours: '2' });
  assert.match(root.textContent, /Holds \$2\.00 now/);
  for (const values of [{ hours: '500' }, { hours: '2', units: '3' }]) {
    await fill(rent, values);
    assert.doesNotMatch(root.textContent, /Holds \$/);
  }

  await fill(rent, { units: '1' });
  compute.updateListing(sellerId, id, { price_uusd_per_hour: 40 * USD });
  await rent.fire('submit');
  assert.match(rent.textContent, /price has gone up/);
  assert.equal(ledger.balances(buyer.id).held_uusd, 0);

  // A new search shows the new price, so the form with the old one closes.
  await root.form('Search').fire('submit');
  assert.ok(!root.form('Start simulated lease'));
  await root.button('Rent Box').fire('click');
  await root.form('Start simulated lease').fire('submit');
  assert.equal(ledger.balances(buyer.id).held_uusd, 40 * USD);
  assert.match(document.activeElement.textContent, /Lease started/);
  await root.button('Stop lease on Box').fire('click');
  assert.match(document.activeElement.textContent, /Lease ended/);
});

test('playground: never pays above the prices shown, and labels mock replies', async () => {
  const { offers, inference } = app.ctx.services;
  const prices = { input_uusd_per_mtok: 100_000, output_uusd_per_mtok: 200_000 };
  const { id } = offers.create(sellerId, { model_id: MODEL, provider: 'mock', ...prices, daily_cap_uusd: 50 * USD });
  const buyer = signInBuyer();
  location.hash = `#/playground?model=${MODEL}`;
  const root = await show('playground');
  const loaded = async () => { while (/Loading prices/.test(root.textContent)) await new Promise(setImmediate); };
  await loaded();
  assert.match(root.textContent, /at most \$0\.10 in and \$0\.20 out/);
  assert.match(root.textContent, /Simulated: no model runs/);
  const send = async () => {
    root.all('textarea')[0].value = 'hello';
    await root.form('Send').fire('submit');
  };

  offers.update(sellerId, id, { output_uusd_per_mtok: 1000 * USD });
  await send();
  assert.deepEqual(sent.find((r) => r.path === '/v1/chat/completions').body.max_price, prices);
  assert.match(root.textContent, /check the prices above/);
  assert.match(root.textContent, /at most \$0\.10 in and \$1,000\.00 out/);

  offers.update(sellerId, id, prices);
  root.all('input')[0].value = '1';
  await send();
  const reply = root.all('article').at(-1);
  const badge = reply.all('span').find((el) => el.textContent === 'Simulated: no model ran');
  assert.equal(badge.hidden, false);
  assert.equal(inference.listForBuyer(buyer.id)[0].cost_uusd > 0, true);
});
