import { AppError } from '../lib/core.js';

// Validation and row shaping (hiding the other party's identity) live in the services.
const SEARCH_FILTERS = ['gpu_model', 'region', 'min_vram_gb', 'max_price_uusd_per_hour', 'units', 'sort'];

const search = ({ query, ctx }) => {
  const filters = Object.fromEntries(SEARCH_FILTERS.map((name) => [name, query?.[name]]));
  return { body: { data: ctx.services.compute.search(filters) } };
};

// Buyers see their own leases by default; ?role=seller shows leases on the caller's listings.
const listLeases = ({ query, user, ctx }) => {
  const role = query?.role || 'buyer';
  if (role !== 'buyer' && role !== 'seller') throw new AppError(400, 'invalid_request', 'role must be buyer or seller');
  const { leases } = ctx.services;
  return { body: { data: role === 'seller' ? leases.listForSeller(user.id) : leases.listForBuyer(user.id) } };
};

// A lease is billed when it ends, long after the key was checked, so a key with a spend limit cannot start one.
const startLease = async ({ user, key, body, ctx }) => {
  if (key.spend_limit_uusd !== null) {
    throw new AppError(403, 'key_has_spend_limit', 'An API key with a spend limit cannot start leases. Use a key without one');
  }
  return { status: 201, body: await ctx.services.leases.start(user.id, body ?? {}) };
};

export const routes = [
  { method: 'GET', path: '/api/compute/search', auth: false, handler: search },
  { method: 'GET', path: '/api/compute/listings', auth: true,
    handler: ({ user, ctx }) => ({ body: { data: ctx.services.compute.listMine(user.id) } }) },
  { method: 'POST', path: '/api/compute/listings', auth: true, fullKey: true,
    handler: ({ user, body, ctx }) => ({ status: 201, body: ctx.services.compute.createListing(user.id, body ?? {}) }) },
  { method: 'PATCH', path: '/api/compute/listings/:id', auth: true, fullKey: true,
    handler: ({ user, params, body, ctx }) => ({ body: ctx.services.compute.updateListing(user.id, params.id, body ?? {}) }) },
  { method: 'DELETE', path: '/api/compute/listings/:id', auth: true, fullKey: true,
    handler: ({ user, params, ctx }) => ({ body: ctx.services.compute.setListingStatus(user.id, params.id, 'deleted') }) },
  { method: 'GET', path: '/api/compute/leases', auth: true, handler: listLeases },
  { method: 'POST', path: '/api/compute/leases', auth: true, handler: startLease },
  { method: 'POST', path: '/api/compute/leases/:id/stop', auth: true, fullKey: true,
    handler: async ({ user, params, ctx }) => ({ body: await ctx.services.leases.stop(user.id, params.id) }) },
];
