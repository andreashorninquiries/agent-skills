import { AppError } from '../lib/core.js';

// Model ids never contain "%", so this is safe whether or not the HTTP router already decoded the segment.
function modelId(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new AppError(400, 'invalid_model_id', 'Model id is not valid URL encoding');
  }
}

// book() is sorted cheapest first, so its first row is the best price.
function market(model, book) {
  const best = book[0];
  return {
    ...model,
    offer_count: book.length,
    best_input_uusd_per_mtok: best?.input_uusd_per_mtok ?? null,
    best_output_uusd_per_mtok: best?.output_uusd_per_mtok ?? null,
  };
}

export const routes = [
  {
    method: 'GET', path: '/api/stats', auth: false,
    handler: ({ ctx }) => ({ body: ctx.services.stats.overview() }),
  },
  {
    method: 'GET', path: '/api/markets', auth: false,
    handler({ ctx: { services } }) {
      return { body: { data: services.catalog.list().map((m) => market(m, services.offers.book(m.id))) } };
    },
  },
  {
    method: 'GET', path: '/api/markets/:id/book', auth: false,
    handler({ params, ctx: { services } }) {
      const { id } = services.catalog.get(modelId(params.id)); // 404 for unknown models
      return { body: { data: services.offers.book(id) } };
    },
  },
  {
    method: 'GET', path: '/api/me/stats', auth: true,
    handler: ({ user, ctx: { services } }) => (
      { body: { buyer: services.stats.buyer(user.id), seller: services.stats.seller(user.id) } }),
  },
];
