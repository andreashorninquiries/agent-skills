import { AppError } from '../lib/core.js';

// Services validate field values; routes only make sure there is an object to read fields from.
function fields(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'invalid_input', 'Expected a JSON object body');
  }
  return body;
}

function limitFrom(query) {
  if (query?.limit === undefined) return {};
  if (!/^[1-9]\d{0,8}$/.test(query.limit)) {
    throw new AppError(400, 'invalid_limit', 'limit must be a positive integer');
  }
  return { limit: Number(query.limit) };
}

export const routes = [
  {
    method: 'POST', path: '/api/register', auth: false,
    handler({ body, ctx }) {
      const { handle, payout_address } = fields(body);
      return { status: 201, body: ctx.services.accounts.register({ handle, payout_address }) };
    },
  },
  {
    method: 'GET', path: '/api/me', auth: true,
    handler: ({ user, ctx }) => ({ body: { user, balances: ctx.services.ledger.balances(user.id) } }),
  },
  {
    method: 'POST', path: '/api/faucet', auth: true,
    handler: ({ user, body, ctx }) => ({ body: ctx.services.ledger.faucet(user.id, fields(body).amount_uusd) }),
  },
  {
    method: 'GET', path: '/api/keys', auth: true,
    handler: ({ user, ctx }) => ({ body: { data: ctx.services.accounts.listKeys(user.id) } }),
  },
  {
    method: 'POST', path: '/api/keys', auth: true, fullKey: true,
    handler({ user, body, ctx }) {
      const { name, spend_limit_uusd } = fields(body);
      return { status: 201, body: ctx.services.accounts.createKey(user.id, { name, spend_limit_uusd }) };
    },
  },
  {
    method: 'DELETE', path: '/api/keys/:id', auth: true, fullKey: true,
    handler: ({ user, params, ctx }) => ({ body: ctx.services.accounts.revokeKey(user.id, params.id) }),
  },
  {
    method: 'PUT', path: '/api/payout-address', auth: true, fullKey: true,
    handler: ({ user, body, ctx }) => (
      { body: ctx.services.accounts.setPayoutAddress(user.id, fields(body).payout_address) }),
  },
  {
    method: 'GET', path: '/api/ledger', auth: true,
    handler: ({ user, query, ctx }) => ({ body: { data: ctx.services.ledger.history(user.id, limitFrom(query)) } }),
  },
];
