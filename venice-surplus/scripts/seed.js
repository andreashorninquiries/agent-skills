// Adds demo sellers with mock offers and simulated compute listings. Run: npm run seed
// Safe to repeat and safe on an existing database: a handle that already exists is left untouched.
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tx } from '../src/lib/core.js';

const USD = 1_000_000;

const offer = (model_id, discount_percent, dailyCapUsd) =>
  ({ model_id, provider: 'mock', discount_percent, daily_cap_uusd: dailyCapUsd * USD });

const listing = (gpu_model, vram_gb, region, centsPerHour, units_total, size = {}) => ({
  title: `Demo ${gpu_model} (simulated)`, gpu_model, vram_gb, region, units_total,
  price_uusd_per_hour: centsPerHour * 10_000,
  gpus_per_unit: 1, vcpus: 16, ram_gb: 64, disk_gb: 500, min_hours: 1, max_hours: 168, ...size,
});

// Payout addresses are placeholders; payouts are simulated and nothing is ever sent.
const placeholderAddress = (n) => `0x${String(n).padStart(40, '0')}`;

const SELLERS = [
  {
    handle: 'demo-atlas',
    offers: [offer('llama-3.3-70b', 40, 25), offer('qwen3-235b', 35, 40), offer('deepseek-v3', 30, 20)],
    listings: [
      listing('NVIDIA H100', 80, 'us-east', 189, 4, { vcpus: 26, ram_gb: 220, disk_gb: 1000 }),
      listing('NVIDIA A100', 80, 'us-east', 109, 6, { ram_gb: 120 }),
    ],
  },
  {
    handle: 'demo-borealis',
    offers: [offer('llama-3.3-70b', 25, 60), offer('deepseek-r1', 45, 30), offer('mistral-small-24b', 50, 15)],
    listings: [
      listing('NVIDIA RTX 4090', 24, 'eu-north', 34, 10),
      listing('NVIDIA L40S', 48, 'eu-north', 79, 3, { ram_gb: 128 }),
    ],
  },
  {
    handle: 'demo-cobalt',
    offers: [offer('qwen3-coder-480b', 30, 50), offer('gemma-3-27b', 55, 10), offer('llama-3.2-3b', 60, 5)],
    listings: [
      listing('NVIDIA H100', 80, 'eu-west', 1390, 1, { gpus_per_unit: 8, vcpus: 208, ram_gb: 1800, disk_gb: 8000 }),
      listing('NVIDIA RTX 3090', 24, 'us-west', 19, 8),
    ],
  },
];

/** Returns what was added. Each seller is created completely or not at all. */
export function seed(ctx) {
  const { accounts, catalog, compute, offers } = ctx.services;
  catalog.seedDefaults();
  const added = { sellers: 0, offers: 0, listings: 0 };
  const taken = ctx.db.prepare('SELECT 1 FROM users WHERE handle = ?');

  SELLERS.forEach((seller, i) => {
    const created = tx(ctx.db, () => {
      if (taken.get(seller.handle)) return false;
      // The API key is discarded, so nobody can sign in as a demo seller.
      const { user } = accounts.register({ handle: seller.handle, payout_address: placeholderAddress(i + 1) });
      for (const input of seller.offers) offers.create(user.id, input);
      for (const input of seller.listings) compute.createListing(user.id, input);
      return true;
    });
    if (!created) return;
    added.sellers += 1;
    added.offers += seller.offers.length;
    added.listings += seller.listings.length;
  });
  return added;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const app = createApp({ dbPath: config.dbPath, config });
  try {
    const added = seed(app.ctx);
    console.log(`${config.dbPath}: added ${added.sellers} sellers, ${added.offers} mock offers, ${added.listings} compute listings.`);
    if (!added.sellers) console.log('Demo data was already present; nothing changed.');
  } finally {
    await app.close();
  }
}
