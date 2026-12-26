import { api, ApiError, getKey, h, usd } from '../api.js';

const DEFAULT_MAX_TOKENS = 512;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Yields the data of each server-sent event, however the bytes were split in transit.
export async function* sseData(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop();
      for (const line of lines) {
        if (line.startsWith('data:')) yield line.slice(5).trim();
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

// Streams one completion. onDelta gets {content, reasoning}, onId the request id used to look up the bill.
export async function streamChat({ body, signal, onDelta, onId }) {
  const res = await fetch('/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${getKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, stream: true }),
    signal,
  });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw new ApiError(res.status, error?.code ?? 'request_failed', error?.message ?? `Request failed (${res.status}).`);
  }
  for await (const data of sseData(res.body)) {
    if (data === '[DONE]') return;
    const chunk = JSON.parse(data);
    if (chunk.error) throw new ApiError(502, chunk.error.code, chunk.error.message);
    if (chunk.id) onId(chunk.id);
    const delta = chunk.choices?.[0]?.delta ?? {};
    onDelta({ content: delta.content ?? delta.refusal ?? '', reasoning: delta.reasoning_content ?? '' });
  }
  throw new ApiError(502, 'stream_interrupted', 'The reply ended early.');
}

// The bill for a finished request. After a stop, the server may need a moment to settle.
export async function fetchBill(id, { attempts = 5, delayMs = 300 } = {}) {
  for (let i = 0; i < attempts; i += 1) {
    if (i) await wait(delayMs);
    const row = (await api('GET', '/api/requests')).data.find((r) => r.id === id);
    if (row && row.status !== 'pending') return row;
  }
  return null;
}

export function billText({ prompt_tokens, completion_tokens, cost_uusd, ref_cost_uusd, status }) {
  const difference = ref_cost_uusd - cost_uusd;
  const percent = ref_cost_uusd ? ` (${Math.round(Math.abs(difference) / ref_cost_uusd * 100)}%)` : '';
  const comparison = difference === 0 ? 'same as reference'
    : `${usd(Math.abs(difference))}${percent} ${difference > 0 ? 'saved' : 'above reference'}`;
  return [
    `Cost ${usd(cost_uusd)}`, comparison, `${prompt_tokens ?? 0} in, ${completion_tokens ?? 0} out`,
    status === 'partial' && 'billed for the part you received',
  ].filter(Boolean).join(' · ');
}

// The highest price on each side of the offers shown. Sent as max_price, so the seller of an offer cannot
// charge more than the buyer was told. No offers means nothing is acceptable yet.
export const priceLimits = (book) => Object.fromEntries(['input_uusd_per_mtok', 'output_uusd_per_mtok']
  .map((side) => [side, Math.max(0, ...book.map((offer) => offer[side]))]));

const explain = (err) => {
  if (err.code === 'no_capacity') return `${err.message}. Offers may have changed, so check the prices above. Your own offers are never used.`;
  if (err instanceof ApiError) return err.message;
  return 'The connection was lost before the reply finished.';
};

function initialModel(models) {
  const wanted = new URLSearchParams(location.hash.split('?')[1]).get('model');
  return models.find((m) => m.id === wanted) ?? models.find((m) => m.offer_count) ?? models[0];
}

const simulatedBadge = (text, attrs) => h('span', { class: 'badge', ...attrs }, text);

export async function render(root) {
  const { data: models } = await api('GET', '/api/markets');
  const signedIn = Boolean(getKey());
  root.append(h('div', {}, h('h1', {}, 'Playground'),
    h('p', { class: 'muted' }, 'Chat through the marketplace. Each request goes to the cheapest available offer.')));
  if (!models.length) {
    root.append(h('p', { class: 'card empty' }, 'No models are listed yet.'));
    return;
  }

  let messages = []; // completed turns, resent as context
  let running = null; // AbortController of the current request
  const total = { cost: 0, reference: 0 };
  let limits = null; // the most this buyer pays, once shown on the page
  const simulated = new Map(); // offer id -> whether it is a mock

  const modelSelect = h('select', { value: initialModel(models).id, onChange: showModel },
    models.map((m) => h('option', { value: m.id }, m.offer_count ? m.name : `${m.name} (no offers)`)));
  const maxTokens = h('input', { type: 'number', min: 1, step: 1, required: true, value: DEFAULT_MAX_TOKENS });
  const price = h('p', { class: 'muted' });
  const prompt = h('textarea', { required: true, rows: 4, onKeydown: (event) => {
    if (event.key !== 'Enter' || event.isComposing || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (!running) form.requestSubmit();
  } });
  const send = h('button', { class: 'btn btn-primary', type: 'submit', disabled: !signedIn }, 'Send');
  const stop = h('button', { class: 'btn', type: 'button', hidden: true, onClick: () => running?.abort() }, 'Stop');
  const clear = h('button', { class: 'btn', type: 'button', onClick: reset }, 'Clear chat');
  const status = h('p', { class: 'muted', role: 'status' });
  const cost = h('strong');
  const saved = h('strong');
  const savedLabel = h('span', { class: 'muted' });
  const log = h('section', { class: 'view', 'aria-label': 'Conversation' });

  const selectedModel = () => models.find(({ id }) => id === modelSelect.value);

  // The prices on offer now. The page and the request limit always come from the same reply.
  async function showModel() {
    const m = selectedModel();
    maxTokens.max = m.max_output_tokens;
    limits = null;
    price.textContent = 'Loading prices…';
    let book;
    try {
      ({ data: book } = await api('GET', `/api/markets/${encodeURIComponent(m.id)}/book`));
    } catch {
      if (m === selectedModel()) price.textContent = 'The prices could not be loaded.';
      return;
    }
    if (m !== selectedModel()) return; // another model was picked meanwhile
    for (const offer of book) simulated.set(offer.id, offer.simulated);
    limits = priceLimits(book);
    price.replaceChildren(...(book.length ? [
      `You pay at most ${usd(limits.input_uusd_per_mtok)} in and ${usd(limits.output_uusd_per_mtok)} out per million tokens; `
        + `the cheapest offer is ${usd(book[0].input_uusd_per_mtok)} in, ${usd(book[0].output_uusd_per_mtok)} out. `
        + `Reference: ${usd(m.ref_input_uusd_per_mtok)} in, ${usd(m.ref_output_uusd_per_mtok)} out (illustrative).`,
      ...(book.every((offer) => offer.simulated) ? [' ', simulatedBadge('Simulated: no model runs')] : []),
    ] : ['Nobody is offering this model right now.']));
  }

  function showTotals() {
    const difference = total.reference - total.cost;
    cost.textContent = usd(total.cost);
    saved.textContent = usd(Math.abs(difference));
    savedLabel.textContent = difference < 0 ? 'Above reference' : 'Saved vs reference';
  }

  function reset() {
    messages = [];
    Object.assign(total, { cost: 0, reference: 0 });
    log.replaceChildren(h('p', { class: 'card empty' }, 'Send a message to see the reply, its cost and what you saved.'));
    status.textContent = '';
    showTotals();
  }

  function setRunning(controller) {
    running = controller;
    send.disabled = Boolean(controller);
    clear.disabled = Boolean(controller);
    stop.hidden = !controller;
  }

  async function submit(event) {
    event.preventDefault();
    const content = prompt.value.trim();
    if (running || !content) return;
    if (!limits) {
      await showModel();
      status.textContent = limits ? 'Prices loaded. Check them, then send again.' : 'Prices are needed before sending. Try again.';
      return;
    }

    const model = selectedModel();
    const mockTag = simulatedBadge('Simulated: no model ran', { hidden: true });
    const reply = h('pre');
    const reasoning = h('pre', { class: 'muted' });
    const thinking = h('details', { hidden: true }, h('summary', {}, 'Reasoning'), reasoning);
    const footer = h('p', { class: 'muted' }, 'Waiting for the first token…');
    if (!messages.length) log.replaceChildren();
    log.append(h('article', { class: 'card' },
      h('h3', {}, 'You'), h('pre', {}, content), h('h3', {}, model.name, ' ', mockTag), thinking, reply, footer));

    const controller = new AbortController();
    const leave = () => controller.abort(); // the router is replacing this view
    addEventListener('hashchange', leave, { once: true });
    setRunning(controller);
    status.textContent = 'Replying…';
    prompt.value = '';

    let requestId = null;
    let text = '';
    let failure = null;
    try {
      await streamChat({
        body: {
          model: model.id, messages: [...messages, { role: 'user', content }],
          max_tokens: Number(maxTokens.value), max_price: limits,
        },
        signal: controller.signal,
        onId: (id) => { requestId = id; },
        onDelta(delta) {
          footer.textContent = 'Replying…';
          text += delta.content;
          reply.append(delta.content);
          reasoning.append(delta.reasoning);
          if (delta.reasoning) thinking.hidden = false;
        },
      });
    } catch (err) {
      failure = controller.signal.aborted ? 'Stopped.' : explain(err);
      if (err.code === 'no_capacity') await showModel();
    }
    removeEventListener('hashchange', leave);

    // A turn without a reply is not context, so give the prompt back for another try.
    if (text) messages.push({ role: 'user', content }, { role: 'assistant', content: text });
    else if (!prompt.value) prompt.value = content;
    if (failure) footer.before(h('p', { class: controller.signal.aborted ? 'muted' : 'error' }, failure));

    footer.textContent = requestId ? 'Getting the cost…' : 'Not charged.';
    if (requestId) {
      try {
        const bill = await fetchBill(requestId);
        if (bill) {
          mockTag.hidden = !simulated.get(bill.offer_id);
          total.cost += bill.cost_uusd;
          total.reference += bill.ref_cost_uusd;
          showTotals();
        }
        footer.textContent = bill ? billText(bill) : 'The cost is not settled yet. It will show in your balance.';
      } catch {
        footer.textContent = 'The cost could not be loaded.';
      }
    }
    status.textContent = `${failure ?? 'Reply finished.'} ${footer.textContent}`;
    setRunning(null);
    dispatchEvent(new Event('spare:changed')); // refreshes the header balance
  }

  const form = h('form', { class: 'card', onSubmit: submit },
    h('div', { class: 'row' },
      h('label', { class: 'field' }, 'Model', modelSelect),
      h('label', { class: 'field' }, 'Max output tokens', maxTokens)),
    price,
    h('label', { class: 'field' }, 'Message', prompt),
    h('div', { class: 'row' }, send, stop, clear),
    h('p', { class: 'muted' }, h('small', {},
      'Sellers and their providers process your messages, so leave out anything private. ',
      'The highest possible cost is held while a request runs, then the unused part is returned.')),
    status);

  if (!signedIn) {
    root.append(h('p', { class: 'card notice' },
      h('a', { href: '#/account' }, 'Create an account or sign in'), ' to send messages with a test balance.'));
  }
  root.append(form,
    h('section', { class: 'card grid', 'aria-label': 'Chat totals' },
      h('div', { class: 'stat' }, h('span', { class: 'muted' }, 'Cost of this chat (test balance)'), cost),
      h('div', { class: 'stat' }, savedLabel, saved)),
    log);
  showModel();
  reset();
}
