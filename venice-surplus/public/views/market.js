import { api, h, usd } from '../api.js';

const count = (n) => n.toLocaleString('en-US');
const errorText = (err) => h('p', { class: 'error', role: 'alert' }, err.message);

// Whole percent below the reference price, comparing one input token plus one output token.
// Negative when dearer; null when there is no offer or no reference to compare with.
export function discount(price, reference) {
  if (price === null || !reference) return null;
  return Math.round((1 - price / reference) * 100);
}

function discountText(percent) {
  if (percent === null) return '–';
  if (percent === 0) return 'Same';
  return percent > 0 ? `${percent}% less` : `${-percent}% more`;
}

const modelDiscount = (m, input, output) => discount(
  input === null ? null : input + output, m.ref_input_uusd_per_mtok + m.ref_output_uusd_per_mtok);

const discountCell = (percent) =>
  h('td', { class: percent > 0 ? 'num success' : 'num' }, discountText(percent));

const stat = (label, value, note) =>
  h('div', { class: 'stat' }, h('span', { class: 'muted' }, label), h('strong', {}, value),
    note && h('small', { class: 'muted' }, note));

function statsCard(s) {
  return h('section', { class: 'card grid', 'aria-label': 'Marketplace totals' },
    stat('Active offers', count(s.active_offers), `across ${count(s.models)} models`),
    stat('Requests served', count(s.requests)),
    stat('Volume', usd(s.volume_uusd), 'test balances'),
    stat(s.savings_uusd < 0 ? 'Paid above reference' : 'Saved vs reference', usd(Math.abs(s.savings_uusd))),
    stat('GPU units free', count(s.gpu_units_available), 'simulated compute'));
}

function bookTable(model, offers) {
  if (!offers.length) return h('p', { class: 'empty' }, 'No capacity left today. Daily caps reset at 00:00 UTC.');
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, 'Source'),
      ...['Input / M', 'Output / M', 'vs reference', 'Left today'].map((t) => h('th', { scope: 'col', class: 'num' }, t)))),
    h('tbody', {}, offers.map((o) => h('tr', {},
      h('td', {}, o.provider === 'openai_compatible' ? 'OpenAI-compatible' : o.provider === 'venice' ? 'Venice' : 'Mock',
        o.simulated && [' ', h('span', { class: 'badge' }, 'Simulated')]),
      h('td', { class: 'num' }, usd(o.input_uusd_per_mtok)),
      h('td', { class: 'num' }, usd(o.output_uusd_per_mtok)),
      discountCell(modelDiscount(model, o.input_uusd_per_mtok, o.output_uusd_per_mtok)),
      h('td', { class: 'num' }, usd(o.remaining_today_uusd)))))));
}

// A model row plus the hidden row that holds its offers, loaded each time it opens.
function modelRows(m, index) {
  const cell = h('td', { colspan: 7 });
  const detail = h('tr', { id: `book-${index}`, hidden: true }, cell);

  async function toggle() {
    detail.hidden = !detail.hidden;
    button.setAttribute('aria-expanded', String(!detail.hidden));
    if (detail.hidden) return;
    cell.replaceChildren(h('p', { class: 'muted' }, 'Loading offers…'));
    try {
      const { data } = await api('GET', `/api/markets/${encodeURIComponent(m.id)}/book`);
      cell.replaceChildren(bookTable(m, data));
    } catch (err) {
      cell.replaceChildren(errorText(err));
    }
  }
  const button = h('button', {
    class: 'btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': detail.id,
    'aria-label': `Offers for ${m.name}`, onClick: toggle, disabled: !m.offer_count,
  }, `Offers (${m.offer_count})`);

  const price = (best, reference) => h('td', { class: 'num' },
    best === null ? '–' : usd(best), h('br'), h('small', { class: 'muted' }, `ref ${usd(reference)}`));

  const row = h('tr', {},
    h('th', { scope: 'row' }, m.name, h('br'), h('code', {}, m.id)),
    h('td', { class: 'num' }, count(m.context_tokens)),
    price(m.best_input_uusd_per_mtok, m.ref_input_uusd_per_mtok),
    price(m.best_output_uusd_per_mtok, m.ref_output_uusd_per_mtok),
    discountCell(modelDiscount(m, m.best_input_uusd_per_mtok, m.best_output_uusd_per_mtok)),
    h('td', {}, button),
    h('td', {}, m.offer_count
      ? h('a', { class: 'btn', href: `#/playground?model=${encodeURIComponent(m.id)}`, 'aria-label': `Try ${m.name}` }, 'Try')
      : h('a', { class: 'btn', href: '#/sell', 'aria-label': `Sell ${m.name}` }, 'Sell')));
  return { row, detail, search: `${m.name} ${m.id}`.toLowerCase() };
}

function modelsCard(models) {
  const rows = [...models].sort((a, b) => Boolean(b.offer_count) - Boolean(a.offer_count)).map(modelRows);
  const none = h('p', { class: 'empty', role: 'status', hidden: rows.length > 0 }, 'No models match.');

  function filter(event) {
    const query = event.target.value.trim().toLowerCase();
    let shown = 0;
    for (const { row, detail, search } of rows) {
      row.hidden = !search.includes(query);
      if (row.hidden) {
        detail.hidden = true;
        row.querySelector('button').setAttribute('aria-expanded', 'false');
      } else shown += 1;
    }
    none.hidden = shown > 0;
  }

  return h('section', { class: 'card' },
    h('div', { class: 'row spread' },
      h('h2', {}, 'Inference'),
      h('label', { class: 'field' }, 'Find a model', h('input', { type: 'search', autocomplete: 'off', onInput: filter }))),
    h('p', { class: 'muted' },
      'Lowest price on offer, per million tokens. Reference prices are illustrative, not live quotes. ',
      'The comparison weighs input and output equally.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, 'Model'),
        ...['Context', 'Input / M', 'Output / M', 'vs reference'].map((t) => h('th', { scope: 'col', class: 'num' }, t)),
        h('th', { scope: 'col' }, 'Offers'),
        h('th', { scope: 'col' }, 'Action'))),
      h('tbody', {}, rows.map(({ row, detail }) => [row, detail])))),
    none);
}

export async function render(root) {
  const stats = h('div', {}, h('p', { class: 'muted' }, 'Loading totals…'));
  const models = h('div', {}, h('p', { class: 'muted' }, 'Loading models…'));
  root.append(
    h('div', { class: 'row spread' },
      h('div', {}, h('h1', {}, 'Market'), h('p', { class: 'muted' }, 'Spare inference and GPU capacity from independent sellers.')),
      h('a', { class: 'btn', href: '#/compute' }, 'Browse GPUs')),
    stats, models);

  // Independent, so that one failing does not hide the other.
  const load = async (slot, path, build) => {
    try {
      slot.replaceChildren(build(await api('GET', path)));
    } catch (err) {
      slot.replaceChildren(h('div', { class: 'card' }, errorText(err)));
    }
  };
  await Promise.all([
    load(stats, '/api/stats', statsCard),
    load(models, '/api/markets', ({ data }) => modelsCard(data)),
  ]);
}
