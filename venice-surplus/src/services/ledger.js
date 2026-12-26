import { AppError, newId, tx } from '../lib/core.js';

const HISTORY_MAX = 200;
const account = (userId, bucket) => `user:${userId}:${bucket}`;

function assertAmount(uusd, min) {
  if (!Number.isSafeInteger(uusd) || uusd < min) {
    throw new AppError(400, 'invalid_amount', `amount must be an integer of at least ${min} micro-USD`);
  }
}

// Double-entry ledger over test balances. Balances are always derived from entries, never stored.
export function createLedger(ctx) {
  const { db } = ctx;
  const q = {
    insert: db.prepare(`INSERT INTO ledger_entries (txn_id, kind, account, amount_uusd, ref, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`),
    balance: db.prepare('SELECT COALESCE(SUM(amount_uusd), 0) AS total FROM ledger_entries WHERE account = ?'),
    user: db.prepare('SELECT 1 FROM users WHERE id = ?'),
    addHold: db.prepare(`INSERT INTO holds (id, user_id, amount_uusd, status, ref, created_at)
      VALUES (?, ?, ?, 'open', ?, ?)`),
    getHold: db.prepare('SELECT * FROM holds WHERE id = ?'),
    addCaptured: db.prepare('UPDATE holds SET captured_uusd = captured_uusd + ? WHERE id = ?'),
    closeHold: db.prepare("UPDATE holds SET status = 'closed' WHERE id = ?"),
    history: db.prepare(`SELECT id, txn_id, kind, account, amount_uusd, ref, created_at FROM ledger_entries
      WHERE account IN (?, ?, ?) ORDER BY id DESC LIMIT ?`),
  };

  const balance = (name) => q.balance.get(name).total;

  // entries: [[account, signed amount], ...]. Zero amounts are not recorded.
  function post(kind, ref, entries) {
    if (entries.reduce((sum, [, amount]) => sum + amount, 0) !== 0) throw new Error('unbalanced ledger transaction');
    const txnId = newId('txn');
    const now = ctx.clock();
    for (const [name, amount] of entries) {
      if (amount !== 0) q.insert.run(txnId, kind, name, amount, ref ?? null, now);
    }
  }

  function assertUser(userId) {
    if (typeof userId !== 'string' || !q.user.get(userId)) throw new AppError(404, 'user_not_found', 'User not found');
  }

  function requireHold(holdId) {
    const hold = typeof holdId === 'string' ? q.getHold.get(holdId) : undefined;
    if (!hold) throw new AppError(404, 'hold_not_found', 'Hold not found');
    return hold;
  }

  // Rounds down, so the platform never takes a fraction more than its rate. BigInt avoids overflow.
  function feeFor(uusd) {
    const bps = ctx.config.feeBps ?? 0;
    if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new Error('feeBps must be an integer from 0 to 10000');
    return Number((BigInt(uusd) * BigInt(bps)) / 10_000n);
  }

  function balances(userId) {
    return {
      available_uusd: balance(account(userId, 'available')),
      held_uusd: balance(account(userId, 'held')),
      earned_uusd: balance(account(userId, 'earned')),
    };
  }

  // The maximum applies per call.
  function faucet(userId, uusd) {
    assertAmount(uusd, 1);
    const max = ctx.config.faucetMaxUusd;
    if (uusd > max) throw new AppError(400, 'faucet_limit_exceeded', `Faucet is limited to ${max} micro-USD per request`);
    return tx(db, () => {
      assertUser(userId);
      post('faucet', null, [['external:faucet', -uusd], [account(userId, 'available'), uusd]]);
      return balances(userId);
    });
  }

  function hold(userId, uusd, ref) {
    assertAmount(uusd, 0);
    if (typeof ref !== 'string' || !ref) throw new AppError(400, 'invalid_ref', 'A hold needs a reference');
    return tx(db, () => {
      assertUser(userId);
      if (balance(account(userId, 'available')) < uusd) {
        throw new AppError(402, 'insufficient_balance', 'Insufficient available balance');
      }
      const id = newId('hold');
      q.addHold.run(id, userId, uusd, ref, ctx.clock());
      post('hold', ref, [[account(userId, 'available'), -uusd], [account(userId, 'held'), uusd]]);
      return id;
    });
  }

  function capture(holdId, uusd, sellerId, ref) {
    assertAmount(uusd, 0);
    return tx(db, () => {
      const h = requireHold(holdId);
      if (h.status !== 'open') throw new AppError(409, 'hold_closed', 'Hold is already closed');
      if (uusd > h.amount_uusd - h.captured_uusd) {
        throw new AppError(409, 'capture_exceeds_hold', 'Capture exceeds the remaining hold');
      }
      assertUser(sellerId);
      const fee = feeFor(uusd);
      q.addCaptured.run(uusd, holdId);
      post('capture', ref ?? h.ref, [
        [account(h.user_id, 'held'), -uusd],
        [account(sellerId, 'earned'), uusd - fee],
        ['platform:fees', fee],
      ]);
      return { charged_uusd: uusd, seller_uusd: uusd - fee, fee_uusd: fee };
    });
  }

  // Returns the amount released; 0 when the hold was already closed.
  function closeHold(holdId) {
    return tx(db, () => {
      const h = requireHold(holdId);
      if (h.status === 'closed') return 0;
      const rest = h.amount_uusd - h.captured_uusd;
      q.closeHold.run(holdId);
      post('release', h.ref, [[account(h.user_id, 'held'), -rest], [account(h.user_id, 'available'), rest]]);
      return rest;
    });
  }

  function payout(userId, uusd, ref) {
    assertAmount(uusd, 1);
    return tx(db, () => {
      assertUser(userId);
      if (balance(account(userId, 'earned')) < uusd) {
        throw new AppError(402, 'insufficient_earnings', 'Payout exceeds earned balance');
      }
      post('payout', ref, [[account(userId, 'earned'), -uusd], ['external:payouts', uusd]]);
      return balances(userId);
    });
  }

  function history(userId, { limit = 50 } = {}) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new AppError(400, 'invalid_limit', 'limit must be a positive integer');
    const names = ['available', 'held', 'earned'].map((bucket) => account(userId, bucket));
    return q.history.all(...names, Math.min(limit, HISTORY_MAX));
  }

  function audit() {
    return tx(db, () => {
      const problems = [];
      const unbalanced = db.prepare(`SELECT txn_id, SUM(amount_uusd) AS total FROM ledger_entries
        GROUP BY txn_id HAVING total <> 0`).all();
      for (const t of unbalanced) problems.push(`transaction ${t.txn_id} sums to ${t.total}`);

      const totals = new Map(db.prepare('SELECT account, SUM(amount_uusd) AS total FROM ledger_entries GROUP BY account')
        .all().map((r) => [r.account, r.total]));
      for (const [name, total] of totals) {
        if (total < 0 && name !== 'external:faucet') problems.push(`account ${name} is negative: ${total}`);
      }

      for (const h of db.prepare('SELECT id FROM holds WHERE captured_uusd < 0 OR captured_uusd > amount_uusd').all()) {
        problems.push(`hold ${h.id} has an invalid captured amount`);
      }

      const openHolds = db.prepare(`SELECT u.id, COALESCE(SUM(h.amount_uusd - h.captured_uusd), 0) AS expected
        FROM users u LEFT JOIN holds h ON h.user_id = u.id AND h.status = 'open' GROUP BY u.id`).all();
      for (const { id, expected } of openHolds) {
        const actual = totals.get(account(id, 'held')) ?? 0;
        if (actual !== expected) problems.push(`user ${id} holds ${actual} but open holds total ${expected}`);
      }
      return { ok: problems.length === 0, problems };
    });
  }

  return { balances, faucet, hold, capture, closeHold, payout, history, audit };
}
