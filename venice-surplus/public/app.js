import { api, getKey, h, usd } from './api.js';

const TITLES = {
  market: 'Market', playground: 'Playground', compute: 'Compute', sell: 'Sell', account: 'Account',
};
const main = document.getElementById('main');
const chip = document.getElementById('account-chip');

// "#/market/some-model?x=1" -> "market". Views read the rest of the hash themselves.
const routeName = () => {
  const name = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return Object.hasOwn(TITLES, name) ? name : 'market';
};

async function navigate({ focus = true } = {}) {
  const name = routeName();
  document.title = `${TITLES[name]} – Spare`;
  for (const link of document.querySelectorAll('#nav a')) {
    if (link.hash === `#/${name}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  // Each visit gets its own root, so a slow view cannot draw over the one that replaced it.
  const root = h('div', { class: 'view' }, h('p', { class: 'muted' }, 'Loading…'));
  main.replaceChildren(root);
  scrollTo(0, 0);
  if (focus) main.focus({ preventScroll: true });
  try {
    const view = await import(`./views/${name}.js`);
    if (!root.isConnected) return;
    root.replaceChildren();
    await view.render(root);
  } catch (err) {
    console.error(err);
    root.replaceChildren(h('div', { class: 'card' },
      h('h1', {}, 'This page did not load'),
      h('p', { class: 'error', role: 'alert' }, err.message),
      h('button', { class: 'btn', type: 'button', onClick: () => navigate() }, 'Try again')));
  }
}

let latest = 0;
async function refreshChip() {
  const turn = ++latest;
  let label = ['Sign in'];
  if (getKey()) {
    try {
      const { user, balances } = await api('GET', '/api/me');
      label = [h('span', { class: 'handle' }, user.handle), h('span', {}, ` · ${usd(balances.available_uusd)} test`)];
    } catch (err) {
      label = [err.status === 401 ? 'Sign in again' : 'Balance unavailable'];
    }
  }
  if (turn !== latest) return;
  chip.replaceChildren(...label);
  chip.title = chip.textContent; // a long handle is cut off, never the balance
}

document.getElementById('skip').addEventListener('click', (event) => {
  event.preventDefault(); // the hash belongs to the router
  main.focus();
});
addEventListener('hashchange', () => { navigate(); refreshChip(); });
addEventListener('spare:changed', refreshChip);
navigate({ focus: false });
refreshChip();
