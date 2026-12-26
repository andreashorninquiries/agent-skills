// In-memory walk-through: buy inference, lease a GPU, pay the sellers. Run: npm run demo
// Uses mock models, a simulated machine, test balances and a fake clock. Nothing touches disk or the network.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { seed } from './seed.js';

const MINUTE = 60_000;
const FUNDS = 50_000_000;
const MODEL = 'llama-3.3-70b';
const usd = (uusd) => `$${(uusd / 1_000_000).toFixed(6)}`;
const step = (title) => console.log(`\n== ${title}`);
const show = (label, value) => console.log(`   ${label.padEnd(22)} ${value}`);

let now = Date.UTC(2026, 0, 15, 12);
const app = createApp({
  dbPath: ':memory:',
  config: loadConfig({ SPARE_VAULT_KEY: randomBytes(32).toString('hex') }), // a throwaway key, never saved
  clock: () => now,
  fetch: async () => { throw new Error('the demo must not use the network'); },
});

try {
  const { accounts, compute, inference, leases, ledger, offers, payouts, stats } = app.ctx.services;
  console.log('Spare demo. SIMULATED: test balances, mock models, no real machine, no real payout.');

  step('1. Market');
  const added = seed(app.ctx);
  show('seeded', `${added.sellers} sellers, ${added.offers} mock offers, ${added.listings} compute listings`);
  // A broken offer at the best price shows that buyers are moved on and not charged for it.
  const flaky = accounts.register({ handle: 'demo-flaky' }).user;
  const broken = offers.create(flaky.id, {
    model_id: MODEL, provider: 'mock', upstream_model: 'mock-fail', discount_percent: 90, daily_cap_uusd: 1_000_000,
  });
  for (const o of offers.book(MODEL)) {
    show(o.id === broken.id ? 'offer (will fail)' : 'offer',
      `${usd(o.input_uusd_per_mtok)} in / ${usd(o.output_uusd_per_mtok)} out per Mtok`);
  }

  step('2. Buyer signs up and takes test funds');
  const { user: buyer, api_key } = accounts.register({ handle: 'demo-buyer' });
  ledger.faucet(buyer.id, FUNDS);
  show('available', usd(ledger.balances(buyer.id).available_uusd));

  step('3. Buy inference');
  const { user, key } = accounts.authenticate(api_key);
  const { response, meta } = await inference.run({
    user, key,
    body: { model: MODEL, max_tokens: 200, messages: [{ role: 'user', content: 'Where does spare capacity go?' }] },
  });
  assert.notEqual(meta.offer_id, broken.id);
  const [request] = inference.listForBuyer(buyer.id);
  assert.equal(request.attempts, 2);
  show('reply', response.choices[0].message.content);
  show('attempts', `${request.attempts} (the cheapest offer failed, the next one answered)`);
  show('charged', `${usd(meta.cost_uusd)} (reference price ${usd(meta.ref_cost_uusd)})`);

  step('4. Lease a GPU');
  const gpu = compute.search({ gpu_model: 'H100', sort: 'price' })[0];
  const lease = leases.start(buyer.id, { listing_id: gpu.id, units: 2, hours: 4, image: 'ubuntu:24.04' });
  show('listing', `${gpu.title}, ${gpu.region}, ${usd(gpu.price_uusd_per_hour)} per unit-hour`);
  show('access (simulated)', lease.access.ssh_command);
  show('held, 2 units x 4 h', usd(ledger.balances(buyer.id).held_uusd));
  now += 90 * MINUTE;
  const ended = leases.stop(buyer.id, lease.id);
  show('charged after 90 min', usd(ended.cost_uusd));
  const after = ledger.balances(buyer.id);
  assert.equal(after.held_uusd, 0);
  assert.equal(after.available_uusd, FUNDS - meta.cost_uusd - ended.cost_uusd);
  show('buyer available', usd(after.available_uusd));

  step('5. Pay the sellers (simulated)');
  const paid = payouts.run();
  assert.ok(paid.length > 0, 'expected at least one payout');
  for (const p of paid) show(`${p.status} payout`, `${usd(p.amount_uusd)} to ${p.address} (${p.reference})`);

  step('6. Check the books');
  assert.deepEqual(ledger.audit(), { ok: true, problems: [] });
  show('market volume', usd(stats.overview().volume_uusd));
  show('ledger audit', 'ok, every transaction sums to zero');
} finally {
  await app.close();
}
