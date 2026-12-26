import { api, getKey, h, parseUsd, setKey, usd } from '../api.js';

const when = (ms) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const field = (label, attrs, hint) => h('label', { class: 'field' },
  h('span', {}, label), h('input', { type: 'text', autocomplete: 'off', ...attrs }), hint && h('small', { class: 'muted' }, hint));

// onSubmit receives trimmed values by input name. Anything it throws is shown in the form.
function form(label, fields, onSubmit, primary = false) {
  const error = h('p', { class: 'error', role: 'alert', hidden: true });
  const button = h('button', { class: primary ? 'btn btn-primary' : 'btn', type: 'submit' }, label);
  return h('form', {
    async onSubmit(event) {
      event.preventDefault();
      const values = Object.fromEntries([...new FormData(event.target)].map(([k, v]) => [k, v.trim()]));
      error.hidden = true;
      button.disabled = true;
      try {
        await onSubmit(values);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      } finally {
        button.disabled = false;
      }
    },
  }, fields, error, button);
}

function table(caption, heads, rows) {
  return h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': caption },
    h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, heads.map((head) => h('th', { scope: 'col', class: head.num && 'num' }, head.text ?? head)))),
      h('tbody', {}, rows)));
}

// Keys that were shown but not yet dismissed. They survive redraws and visits to other pages of this tab.
let unsavedKeys = [];

function newKeyCard({ name, token }, onDismiss) {
  const input = h('input', { type: 'text', readonly: true, value: token, onFocus: (e) => e.target.select() });
  const copy = h('button', {
    class: 'btn', type: 'button',
    async onClick() {
      try {
        await navigator.clipboard.writeText(token);
        copy.textContent = 'Copied';
      } catch {
        input.focus(); // selects the text for a manual copy
        copy.textContent = 'Press Ctrl+C or ⌘C';
      }
    },
  }, 'Copy key');
  return h('section', { class: 'card notice' },
    h('h2', {}, `Save your new API key "${name}"`),
    h('p', {}, 'It is shown only once and cannot be recovered. Anyone who has it can spend your balance.'),
    h('div', { class: 'row' }, h('label', { class: 'field grow' }, h('span', {}, 'API key'), input), copy,
      h('button', { class: 'btn', type: 'button', onClick: onDismiss }, 'I have saved it')));
}

function drawSignedOut(root, message, signedIn) {
  const heading = h('h1', { tabindex: '-1' }, 'Account');
  root.replaceChildren(
    heading,
    h('p', { class: 'muted' }, 'An API key is your sign-in. There is no password or email.'),
    message && h('p', { class: 'error', role: 'alert' }, message) || '',
    h('div', { class: 'grid' },
      h('section', { class: 'card' },
        h('h2', {}, 'Create an account'),
        form('Create account', [
          field('Handle', { name: 'handle', required: true, minlength: 3, maxlength: 32, autocapitalize: 'none', spellcheck: 'false' },
            '3–32 letters, digits, hyphens or underscores'),
        ], async ({ handle }) => {
          const { api_key } = await api('POST', '/api/register', { handle });
          setKey(api_key);
          await signedIn({ newKey: { name: 'default', token: api_key }, message: 'Account created.' });
        }, true)),
      h('section', { class: 'card' },
        h('h2', {}, 'Sign in with a key'),
        form('Sign in', [
          field('API key', { name: 'key', type: 'password', required: true, spellcheck: 'false' },
            'Kept in this tab only, until you close it'),
        ], async ({ key }) => {
          if (!/^sk-spare-[0-9a-f]+$/.test(key)) throw new Error('A Spare key starts with sk-spare-. Check that you copied all of it.');
          setKey(key);
          await signedIn();
        }))));
}

function keyRow(key, reload) {
  const current = getKey()?.startsWith(key.key_prefix);
  const error = h('span', { class: 'error', role: 'alert' });
  let armed = false;
  const revoke = h('button', {
    class: 'btn', type: 'button', 'aria-label': `Revoke ${key.name}`,
    onBlur: () => { armed = false; revoke.textContent = 'Revoke'; revoke.setAttribute('aria-label', `Revoke ${key.name}`); },
    async onClick() {
      if (!armed) {
        armed = true;
        revoke.textContent = 'Confirm revoke';
        revoke.setAttribute('aria-label', `Confirm revoke ${key.name}`);
        return;
      }
      try {
        await api('DELETE', `/api/keys/${encodeURIComponent(key.id)}`);
        unsavedKeys = unsavedKeys.filter(({ token }) => !token.startsWith(key.key_prefix));
        await reload({ message: `Key "${key.name}" revoked.` });
      } catch (err) {
        error.textContent = err.message;
      }
    },
  }, 'Revoke');
  return h('tr', {},
    h('td', {}, key.name, ' ', current && h('span', { class: 'badge' }, 'This tab')),
    h('td', {}, h('code', {}, `${key.key_prefix}…`)),
    h('td', { class: 'num' }, usd(key.spent_uusd)),
    h('td', { class: 'num' }, key.spend_limit_uusd === null ? 'No limit' : usd(key.spend_limit_uusd)),
    h('td', {}, when(key.created_at)),
    h('td', {}, key.revoked_at ? h('span', { class: 'muted' }, 'Revoked') : [revoke, error]));
}

const stat = (label, uusd, note) => h('div', { class: 'stat' },
  h('span', { class: 'muted' }, label), h('strong', {}, usd(uusd)), h('small', { class: 'muted' }, note));

const ledgerRow = (entry) => h('tr', {},
  h('td', {}, when(entry.created_at)),
  h('td', {}, entry.kind),
  h('td', {}, entry.account.split(':').at(-1)),
  h('td', { class: 'num' }, `${entry.amount_uusd > 0 ? '+' : ''}${usd(entry.amount_uusd)}`),
  h('td', {}, entry.ref ? h('code', {}, entry.ref) : '–'));

export async function render(root) {
  // Every sign-out goes through here, so the next account in this tab never sees these keys.
  function signOut() {
    unsavedKeys = [];
    setKey(null);
  }

  async function draw({ message, newKey } = {}) {
    if (newKey) unsavedKeys.push(newKey);
    if (!getKey()) return drawSignedOut(root, null, draw);

    let me;
    let keys;
    let ledger;
    try {
      [me, { data: keys }, { data: ledger }] = await Promise.all([
        api('GET', '/api/me'), api('GET', '/api/keys'), api('GET', '/api/ledger?limit=25')]);
    } catch (err) {
      if (err.status !== 401) throw err;
      signOut();
      return drawSignedOut(root, 'That API key is not valid or was revoked. Sign in with another key.', draw);
    }
    const { user, balances } = me;
    const heading = h('h1', { tabindex: '-1' }, user.handle);
    const status = h('p', { class: 'success', role: 'status', tabindex: '-1' }, message);

    root.replaceChildren(
      h('div', { class: 'row spread' },
        heading,
        h('button', { class: 'btn', type: 'button', onClick: () => { signOut(); draw(); } }, 'Sign out')),
      message ? status : '',
      ...unsavedKeys.map((key) => {
        const card = newKeyCard(key, () => {
          unsavedKeys = unsavedKeys.filter((k) => k !== key);
          card.remove();
          heading.focus();
        });
        return card;
      }),
      h('section', { class: 'card grid', 'aria-label': 'Test balances' },
        stat('Available', balances.available_uusd, 'Ready to spend'),
        stat('Held', balances.held_uusd, 'Reserved for running requests and leases'),
        stat('Earned', balances.earned_uusd, 'From sales, not yet paid out')),
      h('div', { class: 'grid' },
        h('section', { class: 'card' },
          h('h2', {}, 'Add test balance'),
          form('Add test balance', [
            field('Amount in USD', { name: 'amount', value: '10', inputmode: 'decimal', required: true }, 'Test money with no real value, usually up to $100 at a time'),
          ], async ({ amount }) => {
            const amount_uusd = parseUsd(amount);
            if (!amount_uusd) throw new Error('Enter an amount above $0.');
            try {
              await api('POST', '/api/faucet', { amount_uusd });
            } catch (err) {
              if (err.code !== 'faucet_limit_exceeded') throw err;
              throw new Error('That is more than one request allows. The usual limit is $100.');
            }
            await draw({ message: `Added ${usd(amount_uusd)} in test balance.` });
          }, true)),
        h('section', { class: 'card' },
          h('h2', {}, 'Payout address'),
          form('Save address', [
            field('EVM address', {
              name: 'address', value: user.payout_address ?? '', required: true, pattern: '0x[0-9a-fA-F]{40}',
              title: '0x followed by 40 hex characters', spellcheck: 'false',
            }, 'Payouts are simulated. Nothing is sent on any chain.'),
          ], async ({ address }) => {
            await api('PUT', '/api/payout-address', { payout_address: address });
            await draw({ message: 'Payout address saved.' });
          }))),
      h('section', { class: 'card' },
        h('h2', {}, 'API keys'),
        table('API keys', ['Name', 'Key', { text: 'Spent', num: true }, { text: 'Limit', num: true }, 'Created', 'Action'],
          keys.map((key) => keyRow(key, draw))),
        h('h3', {}, 'Create another key'),
        form('Create key', [h('div', { class: 'row' },
          field('Name', { name: 'name', required: true, maxlength: 64 }),
          field('Spend limit in USD (optional)', { name: 'limit', inputmode: 'decimal' }))],
        async ({ name, limit }) => {
          const { api_key } = await api('POST', '/api/keys', { name, spend_limit_uusd: limit ? parseUsd(limit) : null });
          await draw({ newKey: { name, token: api_key }, message: `Key "${name}" created.` });
        })),
      h('section', { class: 'card' },
        h('h2', {}, 'Recent ledger entries'),
        ledger.length
          ? table('Recent ledger entries', ['Time', 'Type', 'Balance', { text: 'Amount', num: true }, 'Reference'], ledger.map(ledgerRow))
          : h('p', { class: 'empty' }, 'No entries yet. Add test balance to get started.')));
    if (message) status.focus();
  }
  await draw();
}
