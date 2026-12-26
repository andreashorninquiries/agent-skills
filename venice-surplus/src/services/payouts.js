import { AppError, newId, tx } from '../lib/core.js';

// SIMULATED payouts: the ledger moves test balances to external:payouts and a record is kept.
// Nothing is sent to the payout address.
export function createPayouts(ctx) {
  const { db } = ctx;
  const q = {
    user: db.prepare('SELECT id, payout_address FROM users WHERE id = ?'),
    withAddress: db.prepare('SELECT id FROM users WHERE payout_address IS NOT NULL ORDER BY created_at, id'),
    // Payouts consume earnings first in, first out: the oldest unpaid earning is the first
    // credit whose running total exceeds everything already debited.
    oldestUnpaid: db.prepare(`WITH entries AS (
        SELECT id, amount_uusd, created_at FROM ledger_entries WHERE account = ?),
      credits AS (
        SELECT id, created_at, SUM(amount_uusd) OVER (ORDER BY id) AS running FROM entries WHERE amount_uusd > 0)
      SELECT created_at FROM credits
      WHERE running > (SELECT COALESCE(-SUM(amount_uusd), 0) FROM entries WHERE amount_uusd < 0)
      ORDER BY id LIMIT 1`),
    insert: db.prepare(`INSERT INTO payouts (id, seller_id, amount_uusd, address, status, reference, created_at)
      VALUES (?, ?, ?, ?, 'simulated', ?, ?) RETURNING *`),
    list: db.prepare('SELECT * FROM payouts WHERE seller_id = ? ORDER BY created_at DESC, rowid DESC'),
  };

  function requireUser(sellerId) {
    const user = typeof sellerId === 'string' ? q.user.get(sellerId) : undefined;
    if (!user) throw new AppError(404, 'user_not_found', 'User not found');
    return user;
  }

  // reason: why the balance is, or is not, payable now.
  function pending(sellerId) {
    const { payout_address } = requireUser(sellerId);
    const { payoutMinUusd, payoutMaxAgeMs } = ctx.config;
    const amount = ctx.services.ledger.balances(sellerId).earned_uusd;
    const oldest = amount > 0 ? q.oldestUnpaid.get(`user:${sellerId}:earned`)?.created_at ?? null : null;

    let reason = 'below_minimum';
    if (amount <= 0) reason = 'nothing_earned';
    else if (!payout_address) reason = 'no_payout_address';
    else if (amount >= payoutMinUusd) reason = 'minimum_reached';
    else if (oldest !== null && ctx.clock() - oldest > payoutMaxAgeMs) reason = 'max_age_reached';

    return {
      amount_uusd: amount,
      eligible: reason === 'minimum_reached' || reason === 'max_age_reached',
      reason,
      payout_address,
      oldest_earning_at: oldest,
      min_payout_uusd: payoutMinUusd,
      simulated: true,
    };
  }

  // Eligibility is read inside the transaction, so a balance cannot be paid twice.
  function payOne(sellerId) {
    return tx(db, () => {
      const due = pending(sellerId);
      if (!due.eligible) return null;
      const id = newId('payout');
      ctx.services.ledger.payout(sellerId, due.amount_uusd, id);
      return q.insert.get(id, sellerId, due.amount_uusd, due.payout_address, newId('sim'), ctx.clock());
    });
  }

  // Without sellerId every seller with an address is considered. Returns the payouts made.
  function run(sellerId) {
    const ids = sellerId === undefined ? q.withAddress.all().map((u) => u.id) : [requireUser(sellerId).id];
    return ids.map(payOne).filter(Boolean);
  }

  function list(sellerId) {
    requireUser(sellerId);
    return q.list.all(sellerId);
  }

  return { run, list, pending };
}
