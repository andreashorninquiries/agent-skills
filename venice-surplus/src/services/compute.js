import { AppError, newId, tx } from '../lib/core.js';

// Bounds keep price * units * hours inside Number.MAX_SAFE_INTEGER.
const INTS = {
  gpus_per_unit: [1, 64], vram_gb: [1, 4096], vcpus: [1, 4096], ram_gb: [1, 65_536], disk_gb: [1, 1_000_000],
  price_uusd_per_hour: [1, 1_000_000_000], units_total: [1, 1000], min_hours: [1, 8760], max_hours: [1, 8760],
};
const TEXTS = { title: 120, gpu_model: 60, region: 60 };
const DEFAULTS = { min_hours: 1, max_hours: 168 };
// Leases show these live from the listing, so they are frozen once a lease refers to it.
const FROZEN = [...Object.keys(TEXTS), 'gpus_per_unit', 'vram_gb', 'vcpus', 'ram_gb', 'disk_gb'];
const FIELDS = [...Object.keys(TEXTS), ...Object.keys(INTS)];
const STATUSES = ['active', 'paused', 'deleted'];
const SORTS = {
  price: 'price_uusd_per_hour ASC', price_desc: 'price_uusd_per_hour DESC',
  vram: 'vram_gb DESC, price_uusd_per_hour ASC', newest: 'created_at DESC',
};
SORTS.price_asc = SORTS.price;

// Capacity is taken by running leases and by ended ones whose machine is not torn down yet (access_json still set).
export const HOLDS_UNITS = "(status = 'running' OR access_json IS NOT NULL)";
const WITH_AVAILABILITY = `SELECT l.*, MAX(0, l.units_total - COALESCE((SELECT SUM(units) FROM compute_leases
  WHERE listing_id = l.id AND ${HOLDS_UNITS}), 0)) AS units_available FROM compute_listings l`;

const bad = (message) => new AppError(400, 'invalid_request', message);

function requireObject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('Expected an object');
}

function int(name, value, [min, max]) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw bad(`${name} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function text(name, value, max) {
  const out = typeof value === 'string' ? value.trim() : '';
  if (!out || out.length > max || /\p{Cc}/u.test(out)) throw bad(`${name} must be 1-${max} printable characters`);
  return out;
}

function validateFields(input) {
  const out = {};
  for (const [name, value] of Object.entries(input)) {
    if (Object.hasOwn(TEXTS, name)) out[name] = text(name, value, TEXTS[name]);
    else if (Object.hasOwn(INTS, name)) out[name] = int(name, value, INTS[name]);
    else throw bad(`Unknown field: ${name.slice(0, 60)}`);
  }
  return out;
}

function checkHours({ min_hours, max_hours }) {
  if (min_hours > max_hours) throw bad('min_hours must not exceed max_hours');
}

function checkStatus(status) {
  if (!STATUSES.includes(status)) throw bad(`status must be one of ${STATUSES.join(', ')}`);
}

// Search filters may arrive as query strings. Empty means "not set".
const isSet = (value) => value !== undefined && value !== null && value !== '';
function filterInt(name, value, min) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return int(name, n, [min, Number.MAX_SAFE_INTEGER]);
}

function publicRow({ seller_id, ...row }) {
  return { ...row, simulated: true };
}

export function createCompute(ctx) {
  const { db } = ctx;

  function owned(sellerId, id) {
    const row = typeof id === 'string'
      && db.prepare(`${WITH_AVAILABILITY} WHERE l.id = ? AND l.seller_id = ? AND l.status != 'deleted'`).get(id, sellerId);
    if (!row) throw new AppError(404, 'listing_not_found', 'Listing not found');
    return row;
  }

  function createListing(sellerId, input) {
    requireObject(input);
    const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
    const fields = validateFields({ ...DEFAULTS, ...given });
    for (const name of FIELDS) if (!(name in fields)) throw bad(`${name} is required`);
    checkHours(fields);
    const row = { id: newId('gpu'), seller_id: sellerId, ...fields, status: 'active', created_at: ctx.clock() };
    const names = Object.keys(row);
    db.prepare(`INSERT INTO compute_listings (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...Object.values(row));
    return publicRow(owned(sellerId, row.id));
  }

  // Leases keep the price they started with, so price, unit and hour edits only affect new leases.
  function updateListing(sellerId, id, patch) {
    requireObject(patch);
    const { status, ...rest } = patch;
    if (status !== undefined) checkStatus(status);
    const fields = validateFields(rest);
    if (status !== undefined) fields.status = status;
    return tx(db, () => {
      const current = owned(sellerId, id);
      const next = { ...current, ...fields };
      checkHours(next);
      const frozen = FROZEN.filter((name) => next[name] !== current[name]);
      if (frozen.length && db.prepare('SELECT 1 FROM compute_leases WHERE listing_id = ? LIMIT 1').get(id)) {
        throw new AppError(409, 'listing_leased', `${frozen.join(', ')} cannot change after a lease; create a new listing`);
      }
      const leased = current.units_total - current.units_available;
      if (next.units_total < leased) {
        throw new AppError(409, 'units_in_use', `${leased} units are in use; units_total cannot go below that`);
      }
      const names = Object.keys(fields);
      if (names.length) {
        db.prepare(`UPDATE compute_listings SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`)
          .run(...Object.values(fields), id);
      }
      return publicRow({ ...next, units_available: next.units_total - leased });
    });
  }

  // Pausing or deleting stops new leases; running ones continue to their end.
  function setListingStatus(sellerId, id, status) {
    checkStatus(status);
    return updateListing(sellerId, id, { status });
  }

  function listMine(sellerId) {
    return db.prepare(`${WITH_AVAILABILITY} WHERE l.seller_id = ? AND l.status != 'deleted'
      ORDER BY l.created_at DESC, l.id`).all(sellerId).map(publicRow);
  }

  function search(query) {
    const { gpu_model, region, min_vram_gb, max_price_uusd_per_hour, units, sort } = query ?? {};
    const where = ["status = 'active'", 'units_available >= ?'];
    const args = [isSet(units) ? filterInt('units', units, 1) : 1];
    const add = (sql, value) => { where.push(sql); args.push(value); };
    if (isSet(gpu_model)) add('instr(lower(gpu_model), lower(?)) > 0', text('gpu_model', gpu_model, TEXTS.gpu_model));
    if (isSet(region)) add('lower(region) = lower(?)', text('region', region, TEXTS.region));
    if (isSet(min_vram_gb)) add('vram_gb >= ?', filterInt('min_vram_gb', min_vram_gb, 0));
    if (isSet(max_price_uusd_per_hour)) {
      add('price_uusd_per_hour <= ?', filterInt('max_price_uusd_per_hour', max_price_uusd_per_hour, 0));
    }
    const order = isSet(sort) ? sort : 'price';
    if (typeof order !== 'string' || !Object.hasOwn(SORTS, order)) {
      throw bad(`sort must be one of ${Object.keys(SORTS).join(', ')}`);
    }
    return db.prepare(`SELECT * FROM (${WITH_AVAILABILITY}) WHERE ${where.join(' AND ')}
      ORDER BY ${SORTS[order]}, id LIMIT 200`).all(...args).map(publicRow);
  }

  return { createListing, updateListing, setListingStatus, listMine, search };
}
