import { api, h, usd } from '../api.js';
import { badge, buildForm, button, list, muted, section, table, when } from './sell.js';

function accessCell(lease) {
  if (!lease.access) return '-';
  return h('div', {}, h('code', {}, lease.access.ssh_command), muted(lease.access.note));
}

function leasesCard(onStopped) {
  const card = section('Your leases (simulated)', async () => {
    const leases = await list('/api/compute/leases');
    return [
      table('Your leases', ['Machine', 'Units', 'Image', 'Ends', 'Cost', 'Status', 'Access', 'Actions'],
        leases.map((l) => [`${l.title} (${l.gpu_model}, ${l.region})`, l.units, l.image, when(l.ended_at ?? l.ends_at),
          l.status === 'running' ? `up to ${usd(l.max_cost_uusd)}` : usd(l.cost_uusd), badge(l.status), accessCell(l),
          l.status !== 'running' ? '-' : button('Stop', async () => {
            await card.act(() => api('POST', `/api/compute/leases/${encodeURIComponent(l.id)}/stop`),
              (ended) => `Lease ended. Charged ${usd(ended.cost_uusd)}; the rest of the hold was returned.`);
            await onStopped();
          }, { 'aria-label': `Stop lease on ${l.title}` })]),
        'No leases yet. Find a machine above.'),
      button('Refresh', () => card.act(() => {}, 'Leases refreshed.'))];
  });
  return card;
}

export async function render(root) {
  let filters = {};
  const rentSlot = h('div', {});
  let renting = null; // the listing in the rent form
  const leases = leasesCard(() => results.reload());

  function closeRent() {
    renting = null;
    rentSlot.replaceChildren();
  }

  function openRent(listing) {
    renting = listing;
    const { min_hours, max_hours, units_available, price_uusd_per_hour } = listing;
    const estimate = h('p', { class: 'muted', 'aria-live': 'polite' });
    const form = buildForm([
      { name: 'units', label: `Units (${units_available} free)`, type: 'int', min: 1, max: units_available, value: 1 },
      { name: 'hours', label: `Hours (${min_hours} to ${max_hours})`, type: 'int', min: min_hours, max: max_hours, value: min_hours },
      { name: 'image', label: 'Container image', value: 'ubuntu:24.04' },
    ], 'Start simulated lease', async (input) => {
      await api('POST', '/api/compute/leases', {
        listing_id: listing.id, max_price_uusd_per_hour: price_uusd_per_hour, ...input,
      });
      closeRent();
      await Promise.all([results.reload(), leases.act(async () => {}, 'Lease started. This is simulated: no real machine exists.')]);
      leases.el.scrollIntoView({ block: 'nearest' });
    }, (values) => {
      estimate.textContent = values
        ? `Holds ${usd(price_uusd_per_hour * values.units * values.hours)} now. You are billed per started minute and the rest is returned.`
        : `Enter 1 to ${units_available} units, ${min_hours} to ${max_hours} hours and an image to see the price.`;
    });
    rentSlot.replaceChildren(h('section', { class: 'card' },
      h('h2', {}, `Rent ${listing.title}`), estimate, form, button('Cancel', () => { closeRent(); results.focus(); })));
    rentSlot.querySelector('input').focus();
  }

  const results = section('Available machines', async () => {
    const rows = await list(`/api/compute/search?${new URLSearchParams(filters)}`);
    // The form quotes the row it was opened from, so it closes when that row is gone or has a new price.
    const current = renting && rows.find((l) => l.id === renting.id);
    if (renting && current?.price_uusd_per_hour !== renting.price_uusd_per_hour) closeRent();
    return [table('Available machines', ['Machine', 'GPU', 'VRAM', 'CPU / RAM / disk', 'Region', 'Per unit-hour', 'Free', 'Actions'],
      rows.map((l) => [l.title, `${l.gpus_per_unit}x ${l.gpu_model}`, `${l.vram_gb} GB`,
        `${l.vcpus} vCPU / ${l.ram_gb} GB / ${l.disk_gb} GB`, l.region, usd(l.price_uusd_per_hour),
        `${l.units_available} of ${l.units_total}`,
        button('Rent', () => openRent(l), { 'aria-label': `Rent ${l.title}` })]),
      'No machines match these filters.')];
  });

  const search = buildForm([
    { name: 'gpu_model', label: 'GPU model', optional: true },
    { name: 'region', label: 'Region', optional: true },
    { name: 'min_vram_gb', label: 'Minimum VRAM, GB', type: 'int', optional: true },
    { name: 'max_price_uusd_per_hour', label: 'Maximum $ per unit-hour', type: 'usd', optional: true },
    { name: 'units', label: 'Units needed', type: 'int', optional: true },
    { name: 'sort', label: 'Sort by', type: 'select',
      options: [['price', 'Lowest price'], ['price_desc', 'Highest price'], ['vram', 'Most VRAM'], ['newest', 'Newest']] },
  ], 'Search', (values) => {
    filters = values;
    return results.reload();
  });

  root.replaceChildren(
    h('h1', {}, 'Rent GPU compute'),
    muted('Simulated: leases use test balances and no real machine is started.'),
    h('section', { class: 'card' }, h('h2', {}, 'Find a machine'), search),
    results.el, rentSlot, leases.el);
  await Promise.all([results.reload(), leases.reload()]);
}
