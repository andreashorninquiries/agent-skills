import { AppError, newId, utcDay } from '../lib/core.js';

const PROVIDERS = ['mock', 'venice', 'openai_compatible'];
const STATUSES = ['active', 'paused', 'deleted'];
const VENICE_URL = 'https://api.venice.ai/api/v1';
const MAX_PRICE = 1_000_000_000; // $1,000 per million tokens; keeps price * tokens a safe integer
const MAX_LIVE_OFFERS = 50; // per seller, active and paused
const BOOK_ROWS = 200;
const EDITABLE = ['base_url', 'upstream_model', 'api_key', 'discount_percent',
  'input_uusd_per_mtok', 'output_uusd_per_mtok', 'daily_cap_uusd', 'max_concurrency'];

const bad = (message) => new AppError(400, 'invalid_offer', message);
const blank = (v) => v === undefined || v === null || v === '';

function int(name, value, min, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw bad(`${name} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function text(name, value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f\x7f]/.test(value)) {
    throw bad(`${name} must be text of at most ${max} characters`);
  }
  return value.trim();
}

function apiKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  // Printable ASCII only, so the key can never inject a header.
  if (!/^[\x21-\x7e]{1,4096}$/.test(key)) throw bad('api_key is not a valid key');
  return key;
}

function checkInput(input, allowed) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('offer must be an object');
  const extra = Object.keys(input).find((k) => !allowed.includes(k));
  if (extra !== undefined) throw bad(`field cannot be set: ${extra.slice(0, 40)}`);
}

// Usage columns come from the current UTC day only, which is what resets capacity at 00:00.
const SELECT = `SELECT o.*, COALESCE(u.used_uusd, 0) AS used_today_uusd, COALESCE(u.reserved_uusd, 0) AS reserved_today_uusd,
  MAX(0, o.daily_cap_uusd - COALESCE(u.used_uusd, 0) - COALESCE(u.reserved_uusd, 0)) AS remaining_today_uusd
  FROM offers o LEFT JOIN offer_usage u ON u.offer_id = o.id AND u.day = ?`;

const publicRow = (o) => ({
  id: o.id, model_id: o.model_id, provider: o.provider, simulated: o.provider === 'mock',
  input_uusd_per_mtok: o.input_uusd_per_mtok, output_uusd_per_mtok: o.output_uusd_per_mtok,
  remaining_today_uusd: o.remaining_today_uusd,
});

const sellerRow = (o) => ({
  ...publicRow(o), base_url: o.base_url, upstream_model: o.upstream_model, has_api_key: o.encrypted_key !== null,
  daily_cap_uusd: o.daily_cap_uusd, used_today_uusd: o.used_today_uusd, reserved_today_uusd: o.reserved_today_uusd,
  max_concurrency: o.max_concurrency, status: o.status, created_at: o.created_at,
});

export function createOffers(ctx) {
  const { db } = ctx;
  const closed = new WeakSet(); // reservations already settled or released
  const today = () => utcDay(ctx.clock());

  function own(sellerId, id) {
    const offer = db.prepare(`${SELECT} WHERE o.id = ? AND o.seller_id = ? AND o.status <> 'deleted'`).get(today(), id, sellerId);
    if (!offer) throw new AppError(404, 'offer_not_found', 'Offer not found');
    return offer;
  }

  // Syntax checks only: private and rebinding hosts are rejected by assertSafeUrl before every upstream call.
  function baseUrl(value) {
    let url;
    try { url = new URL(text('base_url', value, 500)); } catch { throw bad('base_url must be a valid URL'); }
    const schemeOk = url.protocol === 'https:' || (url.protocol === 'http:' && ctx.config?.allowPrivateUpstreams === true);
    if (!schemeOk) throw bad('base_url must use https');
    if (url.username || url.password || url.search || url.hash) {
      throw bad('base_url must not contain credentials, a query or a fragment');
    }
    return url.href.replace(/\/+$/, '');
  }

  // `current` is the existing offer on update; a price side left out then keeps its value.
  function prices(input, modelId, current) {
    const hasPrice = !blank(input.input_uusd_per_mtok) || !blank(input.output_uusd_per_mtok);
    if (!blank(input.discount_percent)) {
      if (hasPrice) throw bad('give either discount_percent or explicit prices, not both');
      const keep = 100 - int('discount_percent', input.discount_percent, 0, 95);
      const model = ctx.services.catalog.get(modelId);
      // Rounded down, so the buyer always gets at least the stated discount.
      return [model.ref_input_uusd_per_mtok, model.ref_output_uusd_per_mtok].map((ref) => Math.floor((ref * keep) / 100));
    }
    if (!hasPrice && !current) throw bad('discount_percent or explicit prices are required');
    return ['input_uusd_per_mtok', 'output_uusd_per_mtok'].map((name) =>
      int(name, blank(input[name]) ? current?.[name] : input[name], 0, MAX_PRICE));
  }

  function create(sellerId, input) {
    checkInput(input, ['model_id', 'provider', ...EDITABLE]);
    if (!PROVIDERS.includes(input.provider)) throw bad(`provider must be one of ${PROVIDERS.join(', ')}`);
    const model = ctx.services.catalog.get(text('model_id', input.model_id, 200));
    const [inputPrice, outputPrice] = prices(input, model.id);
    const cap = int('daily_cap_uusd', input.daily_cap_uusd, 1);
    const concurrency = blank(input.max_concurrency) ? 4 : int('max_concurrency', input.max_concurrency, 1, 100);
    const upstream = blank(input.upstream_model) ? model.id : text('upstream_model', input.upstream_model, 200);

    const { live } = db.prepare(`SELECT count(*) AS live FROM offers WHERE seller_id = ? AND status <> 'deleted'`).get(sellerId);
    if (live >= MAX_LIVE_OFFERS) {
      throw new AppError(409, 'offer_limit_reached', `A seller can have at most ${MAX_LIVE_OFFERS} offers; delete one first`);
    }

    let url = null;
    let encrypted = null;
    if (input.provider !== 'mock') {
      if (blank(input.api_key)) throw bad('api_key is required for this provider');
      if (blank(input.base_url) && input.provider !== 'venice') throw bad('base_url is required for this provider');
      url = baseUrl(blank(input.base_url) ? VENICE_URL : input.base_url);
      encrypted = ctx.services.vault.encrypt(apiKey(input.api_key));
    }

    const id = newId('offer');
    db.prepare(`INSERT INTO offers (id, seller_id, model_id, provider, base_url, upstream_model, encrypted_key,
      input_uusd_per_mtok, output_uusd_per_mtok, daily_cap_uusd, max_concurrency, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`)
      .run(id, sellerId, model.id, input.provider, url, upstream, encrypted, inputPrice, outputPrice, cap, concurrency, ctx.clock());
    return sellerRow(own(sellerId, id));
  }

  function update(sellerId, id, patch) {
    checkInput(patch, EDITABLE);
    const offer = own(sellerId, id);
    const [inputPrice, outputPrice] = prices(patch, offer.model_id, offer);
    const cap = blank(patch.daily_cap_uusd) ? offer.daily_cap_uusd : int('daily_cap_uusd', patch.daily_cap_uusd, 1);
    const concurrency = blank(patch.max_concurrency) ? offer.max_concurrency : int('max_concurrency', patch.max_concurrency, 1, 100);
    const upstream = blank(patch.upstream_model) ? offer.upstream_model : text('upstream_model', patch.upstream_model, 200);

    let { base_url: url, encrypted_key: encrypted } = offer;
    if (offer.provider !== 'mock') {
      if (!blank(patch.base_url)) url = baseUrl(patch.base_url);
      // A stored key must not be redirected to a new host by someone who does not know it.
      if (url !== offer.base_url && blank(patch.api_key)) throw bad('changing base_url requires api_key');
      if (!blank(patch.api_key)) encrypted = ctx.services.vault.encrypt(apiKey(patch.api_key));
    }

    db.prepare(`UPDATE offers SET base_url = ?, upstream_model = ?, encrypted_key = ?, input_uusd_per_mtok = ?,
      output_uusd_per_mtok = ?, daily_cap_uusd = ?, max_concurrency = ? WHERE id = ?`)
      .run(url, upstream, encrypted, inputPrice, outputPrice, cap, concurrency, id);
    return sellerRow(own(sellerId, id));
  }

  // Deleting is final and erases the stored upstream key.
  function setStatus(sellerId, id, status) {
    if (!STATUSES.includes(status)) throw bad(`status must be one of ${STATUSES.join(', ')}`);
    const offer = own(sellerId, id);
    db.prepare(`UPDATE offers SET status = ?1, encrypted_key = CASE WHEN ?1 = 'deleted' THEN NULL ELSE encrypted_key END WHERE id = ?2`)
      .run(status, id);
    return sellerRow({ ...offer, status, encrypted_key: status === 'deleted' ? null : offer.encrypted_key });
  }

  const listMine = (sellerId) =>
    db.prepare(`${SELECT} WHERE o.seller_id = ? AND o.status <> 'deleted' ORDER BY o.created_at DESC, o.id`)
      .all(today(), sellerId).map(sellerRow);

  // INTERNAL: full rows including seller_id and encrypted_key. Never return these over HTTP.
  const candidates = (modelId) =>
    db.prepare(`${SELECT} WHERE o.model_id = ? AND o.status = 'active'
      ORDER BY o.input_uusd_per_mtok + o.output_uusd_per_mtok, o.created_at, o.id`).all(today(), modelId);

  // What a buyer can buy now, so offers with no capacity left today are left out. Cheapest BOOK_ROWS only.
  function book(modelId) {
    ctx.services.catalog.get(modelId);
    return candidates(modelId).filter((o) => o.remaining_today_uusd > 0).slice(0, BOOK_ROWS).map(publicRow);
  }

  // One statement checks the cap and reserves, so concurrent connections cannot oversell.
  function reserve(offerId, uusd) {
    int('uusd', uusd, 0);
    const day = today();
    const { changes } = db.prepare(`INSERT INTO offer_usage (offer_id, day, reserved_uusd)
      SELECT id, ?1, ?2 FROM offers WHERE id = ?3 AND status = 'active' AND daily_cap_uusd >= ?2
      ON CONFLICT (offer_id, day) DO UPDATE SET reserved_uusd = reserved_uusd + excluded.reserved_uusd
      WHERE reserved_uusd + used_uusd + excluded.reserved_uusd <= (SELECT daily_cap_uusd FROM offers WHERE id = ?3)`)
      .run(day, uusd, offerId);
    return changes ? { offer_id: offerId, day, uusd } : null;
  }

  // Idempotent per reservation object: release() after settle() does nothing.
  // Inside a caller's transaction the change may still roll back, so there the caller must track the commit
  // and call release() only if it failed.
  function settle(reservation, actualUusd) {
    if (closed.has(reservation)) return;
    int('actual_uusd', actualUusd, 0, reservation.uusd);
    db.prepare(`UPDATE offer_usage SET reserved_uusd = MAX(0, reserved_uusd - ?), used_uusd = used_uusd + ? WHERE offer_id = ? AND day = ?`)
      .run(reservation.uusd, actualUusd, reservation.offer_id, reservation.day);
    if (!db.isTransaction) closed.add(reservation);
  }

  const release = (reservation) => settle(reservation, 0);

  return { create, update, setStatus, listMine, book, candidates, reserve, settle, release };
}
