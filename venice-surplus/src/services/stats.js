import { HOLDS_UNITS } from './compute.js';

// Read-only aggregates. Volume counts what buyers were charged; a running lease is charged when it ends.
// Savings compare inference charges with reference prices, and are negative if buyers paid more.
export function createStats(ctx) {
  const { db } = ctx;

  const inferenceSql = (where) => `SELECT COUNT(*) AS requests,
      COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens, COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
      COALESCE(SUM(cost_uusd), 0) AS cost, COALESCE(SUM(ref_cost_uusd), 0) AS ref_cost
    FROM inference_requests WHERE status IN ('succeeded', 'partial') AND ${where}`;
  const leaseSql = (where) => `SELECT COUNT(*) AS leases,
      COALESCE(SUM(status = 'running'), 0) AS active_leases, COALESCE(SUM(cost_uusd), 0) AS cost
    FROM compute_leases WHERE ${where}`;

  const q = {
    offers: db.prepare("SELECT COUNT(*) AS offers, COUNT(DISTINCT model_id) AS models FROM offers WHERE status = 'active'"),
    units: db.prepare(`SELECT COALESCE(SUM(MAX(0, l.units_total - COALESCE(
        (SELECT SUM(units) FROM compute_leases WHERE listing_id = l.id AND ${HOLDS_UNITS}), 0))), 0) AS units
      FROM compute_listings l WHERE l.status = 'active'`),
    allInference: db.prepare(inferenceSql('1')),
    buyerInference: db.prepare(inferenceSql('buyer_id = ?')),
    sellerInference: db.prepare(inferenceSql('seller_id = ?')),
    allLeases: db.prepare(leaseSql('1')),
    buyerLeases: db.prepare(leaseSql('buyer_id = ?')),
    sellerLeases: db.prepare(leaseSql('seller_id = ?')),
    sellerOffers: db.prepare("SELECT COUNT(*) AS n FROM offers WHERE seller_id = ? AND status = 'active'"),
    sellerListings: db.prepare("SELECT COUNT(*) AS n FROM compute_listings WHERE seller_id = ? AND status = 'active'"),
    earned: db.prepare(`SELECT COALESCE(SUM(amount_uusd), 0) AS unpaid,
        COALESCE(SUM(MAX(amount_uusd, 0)), 0) AS total
      FROM ledger_entries WHERE account = ?`),
  };

  function overview() {
    const { offers, models } = q.offers.get();
    const inference = q.allInference.get();
    const compute = q.allLeases.get();
    return {
      active_offers: offers,
      models, // models with at least one active offer
      requests: inference.requests,
      volume_uusd: inference.cost + compute.cost,
      inference_volume_uusd: inference.cost,
      compute_volume_uusd: compute.cost,
      ref_cost_uusd: inference.ref_cost,
      savings_uusd: inference.ref_cost - inference.cost,
      gpu_units_available: q.units.get().units,
      active_leases: compute.active_leases,
      simulated: true, // test balances and simulated compute
    };
  }

  function buyer(userId) {
    const inference = q.buyerInference.get(userId);
    const compute = q.buyerLeases.get(userId);
    return {
      requests: inference.requests,
      prompt_tokens: inference.prompt_tokens,
      completion_tokens: inference.completion_tokens,
      spent_uusd: inference.cost + compute.cost,
      inference_spent_uusd: inference.cost,
      compute_spent_uusd: compute.cost,
      ref_cost_uusd: inference.ref_cost,
      savings_uusd: inference.ref_cost - inference.cost,
      leases: compute.leases,
      active_leases: compute.active_leases,
    };
  }

  // Sales are gross; earnings are net of platform fees.
  function seller(userId) {
    const inference = q.sellerInference.get(userId);
    const compute = q.sellerLeases.get(userId);
    const earned = q.earned.get(`user:${userId}:earned`);
    return {
      active_offers: q.sellerOffers.get(userId).n,
      active_listings: q.sellerListings.get(userId).n,
      requests: inference.requests,
      prompt_tokens: inference.prompt_tokens,
      completion_tokens: inference.completion_tokens,
      sales_uusd: inference.cost + compute.cost,
      inference_sales_uusd: inference.cost,
      compute_sales_uusd: compute.cost,
      leases: compute.leases,
      active_leases: compute.active_leases,
      earned_total_uusd: earned.total,
      unpaid_uusd: earned.unpaid,
      paid_out_uusd: earned.total - earned.unpaid,
    };
  }

  return { overview, buyer, seller };
}
