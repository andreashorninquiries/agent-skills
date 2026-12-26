import { api, h, parseUsd, usd } from '../api.js';

// ---- Small UI helpers, shared with compute.js ----

export const when = (ms) => (ms ? new Date(ms).toLocaleString() : '-');
export const count = (n) => (n ?? 0).toLocaleString();
export const badge = (text) => h('span', { class: 'badge' }, String(text));
export const muted = (text) => h('p', { class: 'muted' }, text);
const dollars = (uusd) => String(uusd / 1_000_000);

export function parseInteger(text) {
  if (!/^\d{1,15}$/.test(text.trim())) throw new Error('enter a whole number');
  return Number(text.trim());
}

const parsers = { usd: parseUsd, int: parseInteger };

function checkRange({ type, min = -Infinity, max = Infinity }, value) {
  const show = type === 'usd' ? usd : count;
  if (value < min) throw new Error(`must be at least ${show(min)}`);
  if (value > max) throw new Error(`must be at most ${show(max)}`);
}

export function button(label, onClick, attrs = {}) {
  const el = h('button', { type: 'button', class: 'btn', style: { justifySelf: 'start' }, ...attrs }, label);
  el.addEventListener('click', async () => {
    el.disabled = true;
    try { await onClick(); } finally { el.disabled = false; }
  });
  return el;
}

function errorNode(err) {
  if (err.status !== 401) return h('p', { class: 'error' }, err.message || 'Something went wrong');
  return h('p', { class: 'muted' }, 'Sign in with an API key on the ', h('a', { href: '#/account' }, 'Account page'), ' first.');
}

// spec: { name, label, type?: 'usd'|'int'|'password'|'select', value?, options?: [[value, label]], optional?, min?, max?, show?: (raw) => bool }
// min and max are in the unit that is submitted, so micro-USD for 'usd'. Fields that are blank or not shown are left out of the values given to onSubmit.
// onChange(values, raw): values is null while the input is incomplete, raw holds the plain strings.
export function buildForm(specs, submitLabel, onSubmit, onChange) {
  const fields = specs.map((spec) => {
    const input = spec.type === 'select'
      ? h('select', { name: spec.name }, ...spec.options.map(([value, label]) => h('option', { value }, label)))
      : h('input', {
        name: spec.name, type: spec.type === 'password' ? 'password' : 'text',
        autocomplete: spec.type === 'password' ? 'new-password' : 'off',
        inputmode: { usd: 'decimal', int: 'numeric' }[spec.type] ?? 'text',
      });
    if (spec.value !== undefined) {
      if (spec.type === 'select') input.value = String(spec.value);
      else input.defaultValue = String(spec.value); // form.reset() returns to this
    }
    return { spec, input, el: h('label', { class: 'field' }, h('span', {}, spec.label), input) };
  });
  const submit = h('button', { type: 'submit', class: 'btn btn-primary' }, submitLabel);
  const message = h('div', { role: 'status', 'aria-live': 'polite' });
  const form = h('form', {}, h('div', { class: 'grid' }, ...fields.map((f) => f.el)), h('div', { class: 'row' }, submit), message);
  form.noValidate = true;

  function read() {
    const values = {};
    for (const { spec, input } of fields) {
      if (input.disabled) continue;
      const text = input.value.trim();
      const fail = (reason) => Object.assign(new Error(`${spec.label}: ${reason}`), { input });
      if (!text) {
        if (spec.optional) continue;
        throw fail('required');
      }
      try {
        values[spec.name] = parsers[spec.type]?.(text) ?? text;
        checkRange(spec, values[spec.name]);
      } catch (err) { throw fail(err.message); }
    }
    return values;
  }

  function sync() {
    const raw = Object.fromEntries(fields.map(({ spec, input }) => [spec.name, input.value]));
    for (const { spec, input, el } of fields) {
      const shown = !spec.show || spec.show(raw);
      input.disabled = !shown;
      el.style.display = shown ? '' : 'none';
    }
    if (!onChange) return;
    let values = null;
    try { values = read(); } catch { /* incomplete input: values stays null */ }
    onChange(values, raw);
  }

  form.addEventListener('input', sync);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    message.replaceChildren();
    submit.disabled = true;
    try {
      const done = await onSubmit(read());
      if (done) {
        form.reset();
        sync();
        message.replaceChildren(muted(done));
      }
    } catch (err) {
      message.replaceChildren(errorNode(err));
      err.input?.focus();
    } finally {
      submit.disabled = false;
    }
  });
  sync();
  return form;
}

export function table(label, headings, rows, empty) {
  if (!rows.length) return h('p', { class: 'empty' }, empty);
  const cell = (tag, attrs) => (value) => h(tag, attrs, value instanceof Node ? value : String(value ?? '-'));
  return h('div', { class: 'table-wrap', role: 'region', 'aria-label': label, tabindex: '0' },
    h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ...headings.map(cell('th', { scope: 'col' })))),
      h('tbody', {}, ...rows.map((cells) => h('tr', {}, ...cells.map(cell('td', {})))))));
}

// True after the focused control was removed. Focus then belongs near where the user was, not at the page top.
const focusLost = () => document.activeElement === document.body;

// A card whose body comes from `load()`, which returns an array of nodes. The status line survives reloads.
export function section(title, load) {
  const status = h('div', { role: 'status', 'aria-live': 'polite', tabindex: '-1' });
  const heading = h('h2', { tabindex: '-1' }, title);
  const body = h('div', { class: 'view' }, muted('Loading...'));
  const el = h('section', { class: 'card' }, heading, status, body);
  let latest = 0;
  async function reload() {
    const mine = ++latest;
    let nodes;
    try { nodes = await load(); } catch (err) { nodes = [errorNode(err)]; }
    if (mine === latest) body.replaceChildren(...nodes); // a newer reload wins
  }
  // Runs a change, reports the outcome, then refreshes this card.
  async function act(fn, done) {
    status.replaceChildren();
    try {
      const result = await fn();
      status.replaceChildren(muted(typeof done === 'function' ? done(result) : done));
    } catch (err) {
      status.replaceChildren(errorNode(err));
    }
    await reload();
    if (focusLost()) status.focus();
  }
  return { el, reload, act, focus: () => heading.focus() };
}

export const list = async (path) => (await api('GET', path)).data ?? [];

// ---- Sell view ----

const PROVIDERS = [['mock', 'Mock (simulated, no upstream)'], ['venice', 'Venice'], ['openai_compatible', 'Other OpenAI-compatible API']];
const PAYOUT_REASONS = {
  nothing_earned: 'Nothing to pay out yet.',
  no_payout_address: 'Add a payout address on the Account page to be paid.',
  below_minimum: 'Below the payout minimum. Smaller balances are paid once they are old enough.',
  minimum_reached: 'Ready to pay out.',
  max_age_reached: 'Ready to pay out.',
};
const perMtok = (row) => `${usd(row.input_uusd_per_mtok)} / ${usd(row.output_uusd_per_mtok)}`;

// Pause/resume, edit and delete controls shared by offers and GPU listings.
function rowActions(card, editor, row, path, name, onEdit) {
  const url = `${path}/${encodeURIComponent(row.id)}`;
  const next = row.status === 'active' ? 'paused' : 'active';
  const label = next === 'paused' ? 'Pause' : 'Resume';
  return h('div', { class: 'row', style: { flexWrap: 'nowrap' } },
    button(label, () => card.act(() => api('PATCH', url, { status: next }), `${name} is now ${next}.`), { 'aria-label': `${label} ${name}` }),
    button('Edit', () => onEdit(row, url), { 'aria-label': `Edit ${name}` }),
    button('Delete', async () => {
      if (!window.confirm(`Delete ${name}? This cannot be undone.`)) return;
      await card.act(async () => {
        await api('DELETE', url);
        editor.closeFor(row.id);
      }, `${name} was deleted.`);
    }, { 'aria-label': `Delete ${name}` }));
}

// The edit form below a card's table. getCard is called late because the card and its editor refer to each other.
function createEditor(getCard) {
  const el = h('div', {});
  let openId = null;
  function close() {
    openId = null;
    el.replaceChildren();
  }
  function open(row, url, name, specs) {
    openId = row.id;
    const save = async (values) => {
      await api('PATCH', url, values);
      close();
      await getCard().act(() => {}, `${name} was updated.`);
    };
    el.replaceChildren(h('h3', {}, `Edit ${name}`), buildForm(specs, 'Save changes', save),
      button('Cancel', () => { close(); getCard().focus(); }));
    el.querySelector('input')?.focus();
  }
  return { el, open, closeFor: (id) => { if (id === openId) close(); } };
}

const MAX_TOKEN_PRICE = 1_000_000_000; // $1,000 per million tokens, the server's limit
const capSpec = (value) => ({ name: 'daily_cap_uusd', label: 'Daily cap, $', type: 'usd', min: 1, value });
const concurrencySpec = (value) => ({ name: 'max_concurrency', label: 'Max parallel requests', type: 'int', min: 1, max: 100, value });

function offersCard() {
  const editor = createEditor(() => card);
  function edit(offer, url) {
    editor.open(offer, url, offer.model_id, [
      { name: 'input_uusd_per_mtok', label: 'Input price, $ per 1M tokens', type: 'usd', max: MAX_TOKEN_PRICE, value: dollars(offer.input_uusd_per_mtok) },
      { name: 'output_uusd_per_mtok', label: 'Output price, $ per 1M tokens', type: 'usd', max: MAX_TOKEN_PRICE, value: dollars(offer.output_uusd_per_mtok) },
      capSpec(dollars(offer.daily_cap_uusd)),
      concurrencySpec(offer.max_concurrency),
      { name: 'upstream_model', label: 'Upstream model name', value: offer.upstream_model },
      ...(offer.provider === 'mock' ? [] : [
        { name: 'api_key', label: 'New upstream API key (blank keeps the current one)', type: 'password', optional: true }]),
    ]);
  }
  const card = section('Your inference offers', async () => {
    const offers = await list('/api/offers');
    return [
      table('Your inference offers', ['Model', 'Provider', 'In / out per 1M', 'Used today', 'Left today', 'Status', 'Actions'],
        offers.map((o) => [o.model_id, o.provider === 'mock' ? 'mock (simulated)' : o.provider, perMtok(o),
          `${usd(o.used_today_uusd)} of ${usd(o.daily_cap_uusd)}`, usd(o.remaining_today_uusd), badge(o.status),
          rowActions(card, editor, o, '/api/offers', o.model_id, edit)]),
        'No offers yet. Create one above.'),
      muted('Daily capacity resets at 00:00 UTC.'), editor.el];
  });
  return card;
}

function newOfferForm(models, onCreated) {
  const byId = new Map(models.map((m) => [m.id, m]));
  const preview = h('p', { class: 'muted', 'aria-live': 'polite' });
  const live = (raw) => raw.provider !== 'mock';
  const form = buildForm([
    { name: 'model_id', label: 'Model', type: 'select', options: models.map((m) => [m.id, m.name]) },
    { name: 'provider', label: 'Provider', type: 'select', options: PROVIDERS },
    { name: 'base_url', label: 'Base URL (https)', show: (raw) => raw.provider === 'openai_compatible' },
    { name: 'api_key', label: 'Upstream API key (stored encrypted)', type: 'password', show: live },
    { name: 'upstream_model', label: 'Upstream model name (optional)', optional: true },
    { name: 'pricing', label: 'Pricing', type: 'select', options: [['discount', 'Discount on reference price'], ['explicit', 'Set prices']] },
    { name: 'discount_percent', label: 'Discount, % (0 to 95)', type: 'int', max: 95, value: 40, show: (raw) => raw.pricing === 'discount' },
    { name: 'input_uusd_per_mtok', label: 'Input price, $ per 1M tokens', type: 'usd', max: MAX_TOKEN_PRICE, show: (raw) => raw.pricing === 'explicit' },
    { name: 'output_uusd_per_mtok', label: 'Output price, $ per 1M tokens', type: 'usd', max: MAX_TOKEN_PRICE, show: (raw) => raw.pricing === 'explicit' },
    capSpec(5),
    concurrencySpec(4),
  ], 'Create offer', async ({ pricing, ...input }) => {
    await api('POST', '/api/offers', input);
    await onCreated();
    return 'Offer created and active.';
  }, (_values, raw) => {
    const model = byId.get(raw.model_id);
    preview.textContent = `Reference price for ${model.name}: ${usd(model.ref_input_uusd_per_mtok)} in / `
      + `${usd(model.ref_output_uusd_per_mtok)} out per 1M tokens.`;
  });
  return h('div', {}, preview, form);
}

const listingLimits = (row = {}) => [
  { name: 'price_uusd_per_hour', label: 'Price per unit, $ per hour (up to 1,000)', type: 'usd', min: 1, max: 1_000_000_000,
    value: row.price_uusd_per_hour && dollars(row.price_uusd_per_hour) },
  { name: 'units_total', label: 'Units', type: 'int', min: 1, max: 1000, value: row.units_total ?? 1 },
  { name: 'min_hours', label: 'Minimum hours', type: 'int', min: 1, max: 8760, value: row.min_hours ?? 1 },
  { name: 'max_hours', label: 'Maximum hours', type: 'int', min: 1, max: 8760, value: row.max_hours ?? 168 },
];

function listingsCard() {
  const editor = createEditor(() => card);
  function edit(listing, url) {
    editor.open(listing, url, listing.title, listingLimits(listing));
  }
  const card = section('Your GPU listings', async () => {
    const listings = await list('/api/compute/listings');
    return [
      table('Your GPU listings', ['Title', 'GPU', 'Region', 'Per unit-hour', 'Free units', 'Status', 'Actions'],
        listings.map((l) => [l.title, `${l.gpus_per_unit}x ${l.gpu_model}`, l.region, usd(l.price_uusd_per_hour),
          `${l.units_available} of ${l.units_total}`, badge(l.status), rowActions(card, editor, l, '/api/compute/listings', l.title, edit)]),
        'No GPU listings yet.'),
      editor.el];
  });
  return card;
}

const newListingForm = (onCreated) => buildForm([
  { name: 'title', label: 'Title' },
  { name: 'gpu_model', label: 'GPU model' },
  { name: 'gpus_per_unit', label: 'GPUs per unit', type: 'int', min: 1, max: 64, value: 1 },
  { name: 'vram_gb', label: 'VRAM, GB', type: 'int', min: 1, max: 4096 },
  { name: 'vcpus', label: 'vCPUs', type: 'int', min: 1, max: 4096 },
  { name: 'ram_gb', label: 'RAM, GB', type: 'int', min: 1, max: 65_536 },
  { name: 'disk_gb', label: 'Disk, GB', type: 'int', min: 1, max: 1_000_000 },
  { name: 'region', label: 'Region' },
  ...listingLimits(),
], 'List GPUs', async (input) => {
  await api('POST', '/api/compute/listings', input);
  await onCreated();
  return 'Listing created and active.';
});

function sellerLeasesCard() {
  const card = section('Leases on your GPUs (simulated)', async () => {
    const leases = await list('/api/compute/leases?role=seller');
    return [table('Leases on your GPUs', ['Listing', 'Units', 'Started', 'Ends', 'Charged', 'Status', 'Actions'],
      leases.map((l) => [l.title, l.units, when(l.started_at), when(l.ended_at ?? l.ends_at),
        l.status === 'running' ? 'on end' : usd(l.cost_uusd), badge(l.status),
        l.status !== 'running' ? '-' : button('Stop', async () => {
          if (!window.confirm(`Stop the lease on ${l.title}? The buyer loses access.`)) return;
          await card.act(() => api('POST', `/api/compute/leases/${encodeURIComponent(l.id)}/stop`), 'Lease stopped.');
        }, { 'aria-label': `Stop lease on ${l.title}` })]),
      'Nobody has leased your GPUs yet.')];
  });
  return card;
}

const salesCard = () => section('Inference sales', async () => [
  table('Inference sales', ['Time', 'Model', 'Tokens in / out', 'Charged', 'Status'],
    (await list('/api/sales')).map((s) => [when(s.created_at), s.model_id,
      `${count(s.prompt_tokens)} / ${count(s.completion_tokens)}`, usd(s.cost_uusd), badge(s.status)]),
    'No sales yet.')]);

function payoutsCard() {
  const card = section('Payouts (simulated)', async () => {
    const [{ data = [], pending }, { seller }] = await Promise.all([api('GET', '/api/payouts'), api('GET', '/api/me/stats')]);
    const stat = (label, uusd) => h('div', { class: 'stat' }, h('span', { class: 'muted' }, label), h('strong', {}, usd(uusd)));
    return [
      h('div', { class: 'row' }, stat('Unpaid earnings', seller.unpaid_uusd), stat('Paid out', seller.paid_out_uusd),
        stat('Total earned', seller.earned_total_uusd)),
      muted(PAYOUT_REASONS[pending?.reason] ?? 'Balances are paid once they reach the minimum or are old enough.'),
      button('Run my payout', () => card.act(() => api('POST', '/api/payouts/run', {}),
        (out) => (out?.data?.length ? 'Simulated payout recorded. No real money moved.' : 'Nothing was eligible for payout.'))),
      table('Payouts', ['Time', 'Amount', 'Address', 'Reference', 'Status'],
        data.map((p) => [when(p.created_at), usd(p.amount_uusd), p.address, p.reference, badge(p.status)]), 'No payouts yet.')];
  });
  return card;
}

export async function render(root) {
  root.replaceChildren(h('h1', {}, 'Sell spare capacity'), muted('Loading...'));
  let models;
  try {
    [models] = await Promise.all([list('/api/markets'), api('GET', '/api/me')]);
  } catch (err) {
    root.lastChild.replaceWith(errorNode(err));
    return;
  }
  const offers = offersCard();
  const listings = listingsCard();
  const cards = [offers, listings, sellerLeasesCard(), salesCard(), payoutsCard()];
  root.replaceChildren(
    h('h1', {}, 'Sell spare capacity'),
    muted('Test balances only. Payouts and GPU leases are simulated.'),
    h('section', { class: 'card' }, h('h2', {}, 'New inference offer'),
      models.length ? newOfferForm(models, offers.reload) : h('p', { class: 'empty' }, 'No models in the catalog.')),
    offers.el,
    h('section', { class: 'card' }, h('h2', {}, 'New GPU listing'), newListingForm(listings.reload)),
    ...cards.slice(1).map((card) => card.el));
  await Promise.all(cards.map((card) => card.reload()));
}
