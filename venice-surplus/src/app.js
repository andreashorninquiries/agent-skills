import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { loadConfig } from './config.js';
import { openDb } from './lib/core.js';
import { createRequestHandler } from './lib/router.js';
import { routes as accountRoutes } from './routes/accounts.js';
import { routes as computeRoutes } from './routes/compute.js';
import { routes as inferenceRoutes } from './routes/inference.js';
import { routes as marketRoutes } from './routes/market.js';
import { routes as sellerRoutes } from './routes/seller.js';
import { createAccounts } from './services/accounts.js';
import { createCatalog } from './services/catalog.js';
import { createCompute } from './services/compute.js';
import { createHealth } from './services/health.js';
import { createInference } from './services/inference.js';
import { createLeases } from './services/leases.js';
import { createLedger } from './services/ledger.js';
import { createMetering } from './services/metering.js';
import { createOffers } from './services/offers.js';
import { createPayouts } from './services/payouts.js';
import { createProvisioner } from './services/provisioner.js';
import { createRouter } from './services/router.js';
import { createStats } from './services/stats.js';
import { createVault } from './services/vault.js';

const SERVICES = {
  accounts: createAccounts, ledger: createLedger, vault: createVault, catalog: createCatalog, offers: createOffers,
  health: createHealth, metering: createMetering, router: createRouter, inference: createInference,
  compute: createCompute, leases: createLeases, provisioner: createProvisioner, payouts: createPayouts, stats: createStats,
};
const ROUTES = [...accountRoutes, ...marketRoutes, ...sellerRoutes, ...inferenceRoutes, ...computeRoutes];

// Partial overrides are completed with defaults. An in-memory database gets a throwaway vault key.
function completeConfig(overrides, dbPath) {
  const vaultKey = overrides.vaultKey ?? (dbPath === ':memory:' ? randomBytes(32) : null);
  const defaults = loadConfig(vaultKey ? { SPARE_VAULT_KEY: vaultKey.toString('hex') } : process.env);
  const config = { ...defaults, ...overrides };
  return { ...config, vaultKey: vaultKey ?? defaults.vaultKey, dbPath: dbPath ?? config.dbPath };
}

export function createApp({ dbPath, config: overrides = {}, clock = Date.now, fetch = globalThis.fetch } = {}) {
  const config = completeConfig(overrides, dbPath ?? overrides.dbPath);
  const ctx = { db: openDb(config.dbPath), config, clock, fetch, services: {} };
  for (const [name, create] of Object.entries(SERVICES)) ctx.services[name] = create(ctx);
  ctx.services.catalog.seedDefaults();

  const handle = createRequestHandler(ctx, ROUTES);
  const active = new Set();
  const server = createServer((req, res) => {
    const work = handle(req, res).finally(() => active.delete(work));
    active.add(work);
  });
  server.requestTimeout = 30_000; // limits receiving a request, not streaming a response

  // Requests in flight get graceMs to finish, then are cut off. The database closes only after their
  // handlers have settled money, or after a second graceMs if one never returns.
  let closing;
  async function shutdown(graceMs) {
    const stopped = new Promise((resolve) => { server.close(resolve); });
    const idle = async () => { while (active.size) await Promise.all(active); };
    const wait = async () => {
      const timer = new AbortController();
      await Promise.race([idle(), delay(graceMs, null, { signal: timer.signal }).catch(() => {})]);
      timer.abort();
    };
    await wait();
    server.closeAllConnections();
    await wait();
    await stopped;
    ctx.db.close();
  }
  const close = ({ graceMs = 5_000 } = {}) => (closing ??= shutdown(graceMs));

  return { ctx, server, close };
}
