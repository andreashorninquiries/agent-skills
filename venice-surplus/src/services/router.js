import { AppError } from '../lib/core.js';

const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

function requireCount(value, name) {
  if (!isCount(value)) throw new AppError(400, 'invalid_request', `${name} must be a non-negative integer`);
}

// max_price: { input_uusd_per_mtok?, output_uusd_per_mtok? }, each an inclusive ceiling.
function priceFilter(maxPrice) {
  if (maxPrice === undefined || maxPrice === null) return () => true;
  if (typeof maxPrice !== 'object' || Array.isArray(maxPrice)) {
    throw new AppError(400, 'invalid_request', 'max_price must be an object');
  }
  const sides = ['input_uusd_per_mtok', 'output_uusd_per_mtok'];
  for (const key of Object.keys(maxPrice)) {
    // An ignored typo would let a buyer pay more than they meant to.
    if (!sides.includes(key)) throw new AppError(400, 'invalid_request', `max_price only accepts ${sides.join(' and ')}`);
    requireCount(maxPrice[key], `max_price.${key}`);
  }
  return (offer) => sides.every((side) => maxPrice[side] === undefined || offer[side] <= maxPrice[side]);
}

export function createRouter(ctx) {
  // Returns internal offer rows plus expected_cost_uusd, cheapest first. Never expose them to buyers.
  function rank(modelId, { promptTokens, maxTokens, excludeSellerId, max_price } = {}) {
    requireCount(promptTokens, 'promptTokens');
    requireCount(maxTokens, 'maxTokens');
    const withinPrice = priceFilter(max_price);
    const { offers, health, metering } = ctx.services;

    const ranked = [];
    for (const offer of offers.candidates(modelId)) {
      if (offer.seller_id === excludeSellerId || !withinPrice(offer)) continue;
      const { available, in_flight, latency_ms_ewma } = health.snapshot(offer.id);
      if (!available || in_flight >= offer.max_concurrency) continue;
      ranked.push({
        offer: { ...offer, expected_cost_uusd: metering.cost(offer, promptTokens, maxTokens) },
        latency: latency_ms_ewma ?? Number.MAX_VALUE, // unmeasured offers lose ties
      });
    }
    return ranked
      .sort((a, b) =>
        a.offer.expected_cost_uusd - b.offer.expected_cost_uusd ||
        a.latency - b.latency ||
        (a.offer.id < b.offer.id ? -1 : 1))
      .map((r) => r.offer);
  }

  return { rank };
}
