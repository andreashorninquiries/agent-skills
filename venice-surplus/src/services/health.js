// Circuit breaker and concurrency slots per offer.
// Breaker state is persisted in offer_health; slots are in memory (single process).
const FAILURE_THRESHOLD = 3;
const BASE_OPEN_MS = 30_000;
const MAX_OPEN_MS = 600_000;
const EWMA_ALPHA = 0.2;

const EMPTY = { consecutive_failures: 0, open_until: 0, successes: 0, failures: 0, latency_ms_ewma: null };

export function createHealth(ctx) {
  const { db, clock } = ctx;
  const slots = new Map(); // offer id -> requests in flight

  const select = db.prepare('SELECT * FROM offer_health WHERE offer_id = ?');
  const save = db.prepare(`
    INSERT INTO offer_health (offer_id, consecutive_failures, open_until, successes, failures, latency_ms_ewma)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(offer_id) DO UPDATE SET
      consecutive_failures = excluded.consecutive_failures, open_until = excluded.open_until,
      successes = excluded.successes, failures = excluded.failures, latency_ms_ewma = excluded.latency_ms_ewma`);

  const read = (offerId) => select.get(offerId) ?? EMPTY;
  const write = (offerId, h) =>
    save.run(offerId, h.consecutive_failures, h.open_until, h.successes, h.failures, h.latency_ms_ewma);
  const inFlight = (offerId) => slots.get(offerId) ?? 0;

  // closed: normal; open: blocked; half_open: cooldown is over, waiting for one probe to decide.
  function stateOf(h) {
    if (h.open_until === 0) return 'closed';
    return clock() < h.open_until ? 'open' : 'half_open';
  }

  // Read-only: ranking an offer does not consume its probe, only acquire() does.
  function isAvailable(offerId) {
    const state = stateOf(read(offerId));
    return state === 'closed' || (state === 'half_open' && inFlight(offerId) === 0);
  }

  function acquire(offerId, max) {
    if (!isAvailable(offerId) || inFlight(offerId) >= max) return false;
    slots.set(offerId, inFlight(offerId) + 1);
    return true;
  }

  function releaseSlot(offerId) {
    const left = inFlight(offerId) - 1;
    if (left > 0) slots.set(offerId, left);
    else slots.delete(offerId);
  }

  function success(offerId, latencyMs) {
    const h = read(offerId);
    let latency = h.latency_ms_ewma;
    if (Number.isFinite(latencyMs) && latencyMs >= 0) {
      latency = latency === null ? latencyMs : latency + EWMA_ALPHA * (latencyMs - latency);
    }
    write(offerId, {
      ...h, consecutive_failures: 0, open_until: 0, successes: h.successes + 1, latency_ms_ewma: latency,
    });
  }

  function failure(offerId) {
    const h = read(offerId);
    const next = { ...h, failures: h.failures + 1 };
    // Requests already in flight when the circuit opened must not lengthen the cooldown.
    if (stateOf(h) !== 'open') {
      next.consecutive_failures += 1;
      const extra = next.consecutive_failures - FAILURE_THRESHOLD;
      if (extra >= 0) next.open_until = clock() + Math.min(BASE_OPEN_MS * 2 ** extra, MAX_OPEN_MS);
    }
    write(offerId, next);
  }

  function snapshot(offerId) {
    const h = read(offerId);
    return {
      offer_id: offerId,
      state: stateOf(h),
      available: isAvailable(offerId),
      in_flight: inFlight(offerId),
      consecutive_failures: h.consecutive_failures,
      open_until: h.open_until,
      successes: h.successes,
      failures: h.failures,
      latency_ms_ewma: h.latency_ms_ewma,
    };
  }

  return { isAvailable, success, failure, snapshot, acquire, releaseSlot };
}
