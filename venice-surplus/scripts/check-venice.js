// Buys two tiny completions from the real Venice API through an in-memory marketplace. Run: npm run check:venice [model]
// Uses the caller's own key from VENICE_API_KEY and spends a small amount of its Venice credit.
// Behind a proxy that adds the credential itself, leave VENICE_API_KEY unset; needs NODE_USE_ENV_PROXY=1.
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';

const BASE = 'https://api.venice.ai/api/v1';
const apiKey = process.env.VENICE_API_KEY || 'injected-by-proxy';

const listed = await fetch(`${BASE}/models?type=text`, { headers: { authorization: `Bearer ${apiKey}` } });
if (!listed.ok) throw new Error(`Venice model list: HTTP ${listed.status} ${(await listed.text()).slice(0, 200)}`);
const models = (await listed.json()).data;
const price = (m) => m.model_spec?.pricing?.output?.usd ?? Infinity;
const upstream = process.argv[2] ?? models.toSorted((a, b) => price(a) - price(b))[0]?.id;
if (!models.some((m) => m.id === upstream)) throw new Error(`Venice does not list the model ${upstream}`);
console.log(`Venice lists ${models.length} text models; using ${upstream}`);

const app = createApp({ dbPath: ':memory:', config: { vaultKey: randomBytes(32) } });
const { ctx } = app;
// Behind an HTTP proxy the sandbox may have no DNS. The host is fixed to Venice, so the address check adds nothing here.
if (process.env.NODE_USE_ENV_PROXY === '1') ctx.lookup = async () => [{ address: '1.1.1.1', family: 4 }];
try {
  const { accounts, ledger, offers, inference } = ctx.services;
  const model = 'llama-3.2-3b'; // catalog entry used for pricing only
  const seller = accounts.register({ handle: 'check-seller' });
  const buyer = accounts.register({ handle: 'check-buyer' });
  ledger.faucet(buyer.user.id, 1_000_000);
  offers.create(seller.user.id, {
    model_id: model, provider: 'venice', upstream_model: upstream, api_key: apiKey, discount_percent: 40, daily_cap_uusd: 1_000_000,
  });
  const auth = accounts.authenticate(buyer.api_key);
  for (const stream of [false, true]) {
    let text = '';
    const result = await inference.run({
      ...auth,
      body: { model, stream, max_tokens: 200, messages: [{ role: 'user', content: 'Reply with the single word: ready' }] },
      onChunk: (c) => { text += c.choices?.[0]?.delta?.content ?? ''; },
    });
    const meta = stream ? result : result.meta;
    if (!stream) text = result.response.choices[0].message.content;
    console.log(`${stream ? 'stream    ' : 'non-stream'} ${meta.status ?? 'ok'}, reply ${JSON.stringify(text)}, charged ${meta.cost_uusd} uusd (test balance)`);
  }
  console.log(`ledger audit ${ledger.audit().ok ? 'ok' : 'FAILED'}`);
} finally {
  await app.close();
}
