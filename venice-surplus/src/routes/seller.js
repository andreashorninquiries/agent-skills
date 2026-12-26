import { AppError, tx } from '../lib/core.js';

function createOffer({ ctx, user, body }) {
  return { status: 201, body: ctx.services.offers.create(user.id, body) };
}

// status is changed separately from the other fields, so both run in one transaction.
function patchOffer({ ctx, user, params, body }) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length) {
    throw new AppError(400, 'invalid_offer', 'body must be an object with at least one field');
  }
  const { offers } = ctx.services;
  const { status, ...patch } = body;
  const hasStatus = Object.hasOwn(body, 'status');
  if (hasStatus && status !== 'active' && status !== 'paused') {
    throw new AppError(400, 'invalid_offer', 'status must be active or paused; use DELETE to remove an offer');
  }
  return {
    body: tx(ctx.db, () => {
      const updated = Object.keys(patch).length ? offers.update(user.id, params.id, patch) : undefined;
      return hasStatus ? offers.setStatus(user.id, params.id, status) : updated;
    }),
  };
}

export const routes = [
  { method: 'GET', path: '/api/offers', auth: true,
    handler: ({ ctx, user }) => ({ body: { data: ctx.services.offers.listMine(user.id) } }) },
  { method: 'POST', path: '/api/offers', auth: true, fullKey: true, handler: createOffer },
  { method: 'PATCH', path: '/api/offers/:id', auth: true, fullKey: true, handler: patchOffer },
  { method: 'DELETE', path: '/api/offers/:id', auth: true, fullKey: true,
    handler: ({ ctx, user, params }) => ({ body: ctx.services.offers.setStatus(user.id, params.id, 'deleted') }) },
  { method: 'GET', path: '/api/sales', auth: true,
    handler: ({ ctx, user }) => ({ body: { data: ctx.services.inference.listForSeller(user.id) } }) },
  { method: 'GET', path: '/api/payouts', auth: true,
    handler: ({ ctx, user }) => ({
      body: { data: ctx.services.payouts.list(user.id), pending: ctx.services.payouts.pending(user.id), simulated: true },
    }) },
  // Always scoped to the caller; the body is ignored.
  { method: 'POST', path: '/api/payouts/run', auth: true,
    handler: ({ ctx, user }) => ({ body: { data: ctx.services.payouts.run(user.id), simulated: true } }) },
];
