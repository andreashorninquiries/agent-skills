import { AppError, newId, tx } from '../lib/core.js';
import { HOLDS_UNITS } from './compute.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const IMAGE = /^[a-z0-9][a-zA-Z0-9._:/@-]{0,199}$/;

const fullPrice = (l) => l.price_uusd_per_hour * l.units * l.hours;

function positiveInt(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(400, 'invalid_request', `${name} must be a positive integer`);
  }
  return value;
}

export function createLeases(ctx) {
  const { db, clock } = ctx;
  const SELECT = `SELECT l.*, c.title, c.gpu_model, c.gpus_per_unit, c.region
    FROM compute_leases l JOIN compute_listings c ON c.id = l.listing_id`;
  const rowById = db.prepare(`${SELECT} WHERE l.id = ?`);

  // Counterparty ids and the hold id stay internal; only the buyer sees access details.
  function view(row, userId) {
    const { buyer_id, seller_id, hold_id, access_json, ...rest } = row;
    const out = {
      ...rest, role: buyer_id === userId ? 'buyer' : 'seller', max_cost_uusd: fullPrice(row), simulated: true,
    };
    if (out.role === 'buyer') {
      out.access = row.status === 'running' && access_json ? JSON.parse(access_json) : null;
    }
    return out;
  }

  function find(userId, id) {
    const row = typeof id === 'string' ? rowById.get(id) : undefined;
    if (!row || (row.buyer_id !== userId && row.seller_id !== userId)) {
      throw new AppError(404, 'lease_not_found', 'Lease not found');
    }
    return row;
  }

  // access_json is kept until teardown succeeds: sweep() retries those leases, and their units stay taken.
  function teardown(lease) {
    try {
      ctx.services.provisioner.teardown(lease);
      db.prepare('UPDATE compute_leases SET access_json = NULL WHERE id = ?').run(lease.id);
    } catch {
      console.error(`lease ${lease.id}: teardown failed, will retry on next sweep`);
    }
  }

  // Ends a running lease and charges per started minute. Returns false if it was already over.
  function end(id, reason) {
    const lease = tx(db, () => {
      const row = rowById.get(id);
      if (row.status !== 'running') return null;
      const now = clock();
      const expired = now >= row.ends_at;
      const endedAt = Math.max(row.started_at, Math.min(now, row.ends_at));
      const minutes = Math.max(1, Math.ceil((endedAt - row.started_at) / MINUTE));
      const cost = Math.min(fullPrice(row), Math.ceil((row.price_uusd_per_hour * row.units * minutes) / 60));
      const { ledger } = ctx.services;
      ledger.capture(row.hold_id, cost, row.seller_id, row.id);
      ledger.closeHold(row.hold_id);
      db.prepare(`UPDATE compute_leases SET status = 'ended', end_reason = ?, ended_at = ?, cost_uusd = ? WHERE id = ?`)
        .run(expired ? 'expired' : reason, endedAt, cost, id);
      return row;
    });
    if (lease) teardown(lease);
    return lease !== null;
  }

  // Cancels a lease that never became usable: full refund, no charge. A machine may still exist,
  // so access_json gets a marker that keeps the teardown pending.
  function fail(lease) {
    tx(db, () => {
      ctx.services.ledger.closeHold(lease.hold_id);
      db.prepare(`UPDATE compute_leases SET status = 'failed', end_reason = 'provision_failed', ended_at = ?,
        access_json = COALESCE(access_json, '{}') WHERE id = ?`).run(clock(), lease.id);
    });
    teardown(lease);
  }

  function reserve(buyerId, { listing_id, units, hours, image, maxPrice }) {
    return tx(db, () => {
      const listing = db.prepare('SELECT * FROM compute_listings WHERE id = ?').get(listing_id);
      if (!listing || listing.status === 'deleted') throw new AppError(404, 'listing_not_found', 'Listing not found');
      if (listing.status !== 'active') throw new AppError(409, 'listing_unavailable', 'Listing is not active');
      if (listing.seller_id === buyerId) throw new AppError(403, 'self_lease', 'You cannot lease your own listing');
      if (hours < listing.min_hours || hours > listing.max_hours) {
        throw new AppError(400, 'invalid_hours', `hours must be between ${listing.min_hours} and ${listing.max_hours}`);
      }
      const { used } = db.prepare(`SELECT COALESCE(SUM(units), 0) AS used FROM compute_leases
        WHERE listing_id = ? AND ${HOLDS_UNITS}`).get(listing_id);
      if (units > listing.units_total - used) throw new AppError(409, 'units_unavailable', 'Not enough units available');

      const price = listing.price_uusd_per_hour;
      if (price > maxPrice) {
        throw new AppError(409, 'price_changed', 'The price has gone up since you saw it. Search again to see the new price');
      }
      const total = fullPrice({ price_uusd_per_hour: price, units, hours });
      // Billing multiplies by minutes, so the per-minute product must be exact too.
      if (!Number.isSafeInteger(total * 60)) throw new AppError(400, 'invalid_request', 'Lease is too large');

      const id = newId('lease');
      const holdId = ctx.services.ledger.hold(buyerId, total, id);
      const now = clock();
      db.prepare(`INSERT INTO compute_leases
        (id, listing_id, buyer_id, seller_id, units, hours, price_uusd_per_hour, hold_id, image, status, started_at, ends_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)`)
        .run(id, listing_id, buyerId, listing.seller_id, units, hours, price, holdId, image, now, now + hours * HOUR);
      return rowById.get(id);
    });
  }

  function list(column, userId) {
    return db.prepare(`${SELECT} WHERE l.${column} = ? ORDER BY l.started_at DESC, l.rowid DESC`)
      .all(userId).map((row) => view(row, userId));
  }

  const service = {
    start(buyerId, input) {
      const { listing_id, units, hours, image, max_price_uusd_per_hour } = input ?? {};
      if (typeof listing_id !== 'string') throw new AppError(400, 'invalid_request', 'listing_id is required');
      positiveInt(units, 'units');
      positiveInt(hours, 'hours');
      if (typeof image !== 'string' || !IMAGE.test(image)) {
        throw new AppError(400, 'invalid_request', 'image must be a container image reference');
      }
      const maxPrice = max_price_uusd_per_hour === undefined
        ? Infinity : positiveInt(max_price_uusd_per_hour, 'max_price_uusd_per_hour');
      service.sweep(); // frees units held by leases that have already expired

      const lease = reserve(buyerId, { listing_id, units, hours, image, maxPrice });
      try {
        const access = JSON.stringify(ctx.services.provisioner.provision(lease));
        db.prepare('UPDATE compute_leases SET access_json = ? WHERE id = ?').run(access, lease.id);
      } catch {
        fail(lease);
        throw new AppError(502, 'provision_failed', 'Could not provision the lease; you were not charged');
      }
      return service.get(buyerId, lease.id);
    },

    // Idempotent: stopping a finished lease returns it unchanged.
    stop(userId, id) {
      const row = find(userId, id);
      end(id, row.buyer_id === userId ? 'stopped_by_buyer' : 'stopped_by_seller');
      return service.get(userId, id);
    },

    get: (userId, id) => view(find(userId, id), userId),
    listForBuyer: (userId) => list('buyer_id', userId),
    listForSeller: (userId) => list('seller_id', userId),

    // Returns the number of leases closed. One bad lease must not block the others.
    sweep() {
      const due = db.prepare(`SELECT * FROM compute_leases WHERE status = 'running'
        AND (ends_at <= ? OR access_json IS NULL)`).all(clock());
      const leftovers = db.prepare(`SELECT * FROM compute_leases WHERE status <> 'running'
        AND access_json IS NOT NULL`).all();
      leftovers.forEach(teardown);
      let closed = 0;
      for (const lease of due) {
        try {
          // start() is synchronous, so a running lease without access means a crash while provisioning.
          if (lease.access_json === null) { fail(lease); closed++; }
          else if (end(lease.id, 'expired')) closed++;
        } catch {
          console.error(`lease ${lease.id}: could not be closed, will retry on next sweep`);
        }
      }
      return closed;
    },
  };
  return service;
}
