import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../src/lib/core.js';
import { routes as accountRoutes } from '../src/routes/accounts.js';
import { routes as marketRoutes } from '../src/routes/market.js';

const routes = [...accountRoutes, ...marketRoutes];
const user = { id: 'usr_1', handle: 'ann' };

function call(name, services, input = {}) {
  const [method, path] = name.split(' ');
  const route = routes.find((r) => r.method === method && r.path === path);
  assert.ok(route, `missing route ${name}`);
  return route.handler({ params: {}, query: {}, ...(route.auth ? { user } : {}), ...input, ctx: { services } });
}

// Fake service method that records its arguments.
function spy(result) {
  const fn = (...args) => { fn.args = args; return result; };
  return fn;
}

const code = (status, value) => (err) => err instanceof AppError && err.status === status && err.code === value;

test('route table matches the contract, and only the public routes skip auth', () => {
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path} ${r.auth}`).sort(), [
    'DELETE /api/keys/:id true',
    'GET /api/keys true',
    'GET /api/ledger true',
    'GET /api/markets false',
    'GET /api/markets/:id/book false',
    'GET /api/me true',
    'GET /api/me/stats true',
    'GET /api/stats false',
    'POST /api/faucet true',
    'POST /api/keys true',
    'POST /api/register false',
    'PUT /api/payout-address true',
  ]);
});

test('register returns 201 and passes only known fields', () => {
  const register = spy({ user, api_key: 'sk-spare-x' });
  const res = call('POST /api/register', { accounts: { register } }, { body: { handle: 'ann', id: 'usr_evil' } });
  assert.deepEqual(res, { status: 201, body: { user, api_key: 'sk-spare-x' } });
  assert.deepEqual(register.args, [{ handle: 'ann', payout_address: undefined }]);
});

test('me returns the user and balances', () => {
  const balances = spy({ available_uusd: 5, held_uusd: 0, earned_uusd: 0 });
  assert.deepEqual(call('GET /api/me', { ledger: { balances } }).body,
    { user, balances: { available_uusd: 5, held_uusd: 0, earned_uusd: 0 } });
  assert.deepEqual(balances.args, ['usr_1']);
});

test('writes act on the authenticated user, never one named in the body', () => {
  const faucet = spy({ available_uusd: 7 });
  const createKey = spy({ id: 'key_1', api_key: 'sk-spare-y' });
  const setPayoutAddress = spy(user);
  const revokeKey = spy({ id: 'key_1', revoked_at: 1 });
  const services = { ledger: { faucet }, accounts: { createKey, setPayoutAddress, revokeKey } };

  assert.deepEqual(call('POST /api/faucet', services, { body: { amount_uusd: 7, user_id: 'usr_2' } }).body, { available_uusd: 7 });
  assert.deepEqual(faucet.args, ['usr_1', 7]);

  const created = call('POST /api/keys', services, { body: { name: 'ci', spend_limit_uusd: 9, user_id: 'usr_2' } });
  assert.equal(created.status, 201);
  assert.deepEqual(createKey.args, ['usr_1', { name: 'ci', spend_limit_uusd: 9 }]);

  assert.equal(call('PUT /api/payout-address', services, { body: { payout_address: '0xabc' } }).body, user);
  assert.deepEqual(setPayoutAddress.args, ['usr_1', '0xabc']);

  assert.equal(call('DELETE /api/keys/:id', services, { params: { id: 'key_1' } }).body.revoked_at, 1);
  assert.deepEqual(revokeKey.args, ['usr_1', 'key_1']);
});

test('body routes reject anything but a JSON object', () => {
  const never = () => assert.fail('service must not be called');
  const services = { ledger: { faucet: never }, accounts: { register: never, createKey: never, setPayoutAddress: never } };
  for (const name of ['POST /api/register', 'POST /api/faucet', 'POST /api/keys', 'PUT /api/payout-address']) {
    for (const body of [undefined, null, 'x', 3, []]) {
      assert.throws(() => call(name, services, { body }), code(400, 'invalid_input'), name);
    }
  }
});

test('keys and ledger are wrapped in data; ledger limit is validated', () => {
  const listKeys = spy([{ id: 'key_1' }]);
  assert.deepEqual(call('GET /api/keys', { accounts: { listKeys } }).body, { data: [{ id: 'key_1' }] });
  assert.deepEqual(listKeys.args, ['usr_1']);

  const history = spy([{ id: 1 }]);
  const services = { ledger: { history } };
  assert.deepEqual(call('GET /api/ledger', services).body, { data: [{ id: 1 }] });
  assert.deepEqual(history.args, ['usr_1', {}]);
  call('GET /api/ledger', services, { query: { limit: '20' } });
  assert.deepEqual(history.args, ['usr_1', { limit: 20 }]);
  for (const limit of ['0', '-1', '1.5', 'abc', '', '1e3']) {
    assert.throws(() => call('GET /api/ledger', services, { query: { limit } }), code(400, 'invalid_limit'), limit);
  }
});

const books = {
  'org/model-a': [
    { id: 'off_1', input_uusd_per_mtok: 10, output_uusd_per_mtok: 20 },
    { id: 'off_2', input_uusd_per_mtok: 30, output_uusd_per_mtok: 40 },
  ],
  'model-b': [],
};
const marketServices = {
  catalog: {
    list: () => Object.keys(books).map((id) => ({ id, name: id })),
    get: (id) => {
      if (!(id in books)) throw new AppError(404, 'model_not_found', 'Model not found');
      return { id };
    },
  },
  offers: { book: (id) => books[id] },
};

test('markets include best price and offer count, null when there are no offers', () => {
  assert.deepEqual(call('GET /api/markets', marketServices).body.data, [
    { id: 'org/model-a', name: 'org/model-a', offer_count: 2, best_input_uusd_per_mtok: 10, best_output_uusd_per_mtok: 20 },
    { id: 'model-b', name: 'model-b', offer_count: 0, best_input_uusd_per_mtok: null, best_output_uusd_per_mtok: null },
  ]);
});

test('book accepts encoded or decoded ids and rejects unknown or malformed ones', () => {
  const book = (id) => call('GET /api/markets/:id/book', marketServices, { params: { id } }).body.data;
  assert.equal(book('org%2Fmodel-a').length, 2);
  assert.equal(book('org/model-a').length, 2);
  assert.deepEqual(book('model-b'), []);
  assert.throws(() => book('nope'), code(404, 'model_not_found'));
  assert.throws(() => book('%zz'), code(400, 'invalid_model_id'));
});

test('stats: public overview, and per-user buyer and seller stats', () => {
  const stats = { overview: () => ({ models: 2 }), buyer: spy({ requests: 1 }), seller: spy({ sales: 3 }) };
  assert.deepEqual(call('GET /api/stats', { stats }).body, { models: 2 });
  assert.deepEqual(call('GET /api/me/stats', { stats }).body, { buyer: { requests: 1 }, seller: { sales: 3 } });
  assert.deepEqual([stats.buyer.args, stats.seller.args], [['usr_1'], ['usr_1']]);
});
