# Build contract

Prototype marketplace for spare AI inference and GPU compute. **Test balances only**: no real money, chain,
or hardware. Anything simulated must be labelled as simulated in API output and UI. Working name: "Spare".
Do not use Surplus Intelligence's name, branding or copy in the product.

Rules: Node 22 ESM JavaScript, zero npm dependencies, `node:sqlite` (synchronous), `node:test`.
`src/schema.sql`, `src/lib/core.js`, `package.json` and this file are fixed. Money = integer micro-USD ("uusd",
$1 = 1_000_000), times = epoch ms from `ctx.clock()`, never `Date.now()` in services. Throw `AppError(status, code, message)`.
JSON uses snake_case column names. Validate all input: integers must be safe integers. Never log or return secrets.

## Context
`ctx = { db, config, clock, fetch, services }`. Every service file exports `createX(ctx)`; it looks up others lazily via
`ctx.services.name` at call time. `src/app.js` exports `createApp({ dbPath, config, clock, fetch })` -> `{ ctx, server, close() }`.
`src/config.js` exports `loadConfig(env)` -> `{ port:8787, host:'127.0.0.1', dbPath:'data/spare.db', vaultKey:Buffer(32),
feeBps:0, faucetMaxUusd:100_000_000, payoutMinUusd:5_000_000, payoutMaxAgeMs:259_200_000, allowPrivateUpstreams:false,
upstreamTimeoutMs:60_000, maxBodyBytes:2_000_000, rateLimitPerMin:120 }`. Vault key comes from SPARE_VAULT_KEY (64 hex);
if absent generate and persist to data/vault.key mode 0600. Tests pass config overrides directly.

## Services (file src/services/<name>.js, ctx.services.<name>)
All synchronous unless marked async.
- accounts `createAccounts`: `register({handle, payout_address?})`->`{user, api_key}` (plaintext `sk-spare-...` once, SHA-256 stored);
  `authenticate(token)`->`{user, key}` or throws 401 invalid_api_key; `createKey(userId,{name,spend_limit_uusd?})`; `listKeys(userId)`; `revokeKey(userId,id)`;
  `assertKeyBudget(keyId, uusd)` throws 402 key_limit_exceeded; `addKeySpend(keyId, uusd)`; `setPayoutAddress(userId, address)` (0x + 40 hex).
- ledger `createLedger`: double entry, each txn sums to 0. Accounts: `user:<id>:available|held|earned`, `platform:fees`, `external:faucet`, `external:payouts`.
  `balances(userId)`->`{available_uusd, held_uusd, earned_uusd}`; `faucet(userId, uusd)`; `hold(userId, uusd, ref)`->hold id, throws 402 insufficient_balance;
  `capture(holdId, uusd, sellerId, ref)` charges uusd (<= remaining), credits seller earned minus feeBps to platform:fees, KEEPS hold open for more captures;
  `closeHold(holdId)` returns the remainder to available, idempotent; `payout(userId, uusd, ref)`; `history(userId,{limit})`; `audit()`->`{ok, problems}`.
- vault `createVault`: `encrypt(text)`, `decrypt(blob)`; AES-256-GCM, random IV, versioned string.
- catalog `createCatalog`: `list()`, `get(id)` (404 model_not_found), `upsert(model)`, `seedDefaults()` (about 8 text models, illustrative reference prices).
- offers `createOffers`: `create(sellerId, input)`; input `{model_id, provider, base_url?, upstream_model?, api_key?, discount_percent? (integer 0-95) | input_uusd_per_mtok+output_uusd_per_mtok, daily_cap_uusd, max_concurrency?}`;
  `update(sellerId,id,patch)`, `setStatus(sellerId,id,status)`, `listMine(sellerId)`, `book(modelId)` public rows cheapest first WITHOUT seller id, base_url or key;
  `candidates(modelId)` internal full rows active; `reserve(offerId, uusd)`->`{offer_id, day, uusd}` or null if cap would be exceeded; `settle(reservation, actualUusd)`; `release(reservation)`.
  Reservation always settles against its own `day`. provider venice defaults base_url `https://api.venice.ai/api/v1`; non-mock requires api_key.
- health `createHealth`: `isAvailable(offerId)`, `success(offerId, latencyMs)`, `failure(offerId)`; circuit opens after 3 consecutive failures, 30s doubling to 10min max;
  after open_until one probe is permitted. `snapshot(offerId)`. In-memory concurrency: `acquire(offerId, max)`->bool, `releaseSlot(offerId)`.
- metering `createMetering`: `estimatePromptTokens(messages)` (conservative upper bound: UTF-8 bytes + 8 per message), `cost(offerOrModelPrices, prompt, completion)` = ceil per side,
  `refCost(model, prompt, completion)`, `normalizeUsage(upstreamUsage, {promptEstimate, completionText})`-> `{prompt_tokens, completion_tokens, estimated}`; upstream usage is untrusted: clamp to prompt estimate and requested max.
- router `createRouter`: `rank(modelId, {promptTokens, maxTokens, excludeSellerId, max_price?})` -> available candidates by expected cost, ties by latency then id. Buyers never route to their own offers.
- inference `createInference` async: `run({user, key, body, signal, onChunk})`. body = OpenAI chat completion request. Creates request row, holds max cost once at the most expensive attempted candidate,
  tries up to 3 candidates; failover only BEFORE any chunk reached the buyer; settles actual cost; failed requests cost 0; interrupted streams are `partial` and bill delivered tokens, plus the prompt when the buyer disconnected.
  Non-stream returns `{response, meta}`; stream calls `onChunk(object)` and returns meta. meta=`{request_id, offer_id, cost_uusd, ref_cost_uusd}`. Always releases slot, reservation and hold. `listForBuyer(userId)`, `listForSeller(userId)` (no buyer identity).
- compute `createCompute`: `createListing(sellerId,input)`, `updateListing`, `setListingStatus`, `listMine`, `search({gpu_model, region, min_vram_gb, max_price_uusd_per_hour, units, sort})` -> public rows with `units_available`, no seller id.
- leases `createLeases`: `start(buyerId,{listing_id,units,hours,image})` atomically checks units, holds full price, calls provisioner; `stop(userId,id)` buyer or seller;
  `get`, `listForBuyer`, `listForSeller`, `sweep()` ends expired leases. Billing per started minute, min 1 minute, max the held amount, rounded up; charged on end; remainder returned. No self-leasing.
- provisioner `createProvisioner`: `provision(lease)`->`{simulated:true, ssh_command, note}` (host under `.invalid`), `teardown(lease)`. SIMULATED; real backends plug in here.
- payouts `createPayouts`: `run()` pays each seller with an address whose earned >= payoutMinUusd or whose oldest unpaid earning exceeds payoutMaxAgeMs; status `simulated`, reference `sim_...`; `list(sellerId)`, `pending(sellerId)`.
- stats `createStats`: `overview()` (active offers, models, requests, volume, savings vs reference, GPU units available), `buyer(userId)`, `seller(userId)`.

## Providers
`src/providers/index.js`: `getProvider(name)`. Provider: async `chat({offer, apiKey, body, signal, ctx, onChunk})` -> `{response?, usage?, text}`; with onChunk stream OpenAI chunk objects.
Errors: `ProviderError(message, {retryable, status})` from `src/providers/errors.js`. `mock.js`: deterministic echo-style reply labelled mock; upstream_model `mock-fail` always fails, `mock-midfail` fails mid-stream.
`openai.js`: for venice and openai_compatible; HTTPS only, `redirect:'manual'`, timeout, size limits, SSE parser; asks for stream usage. `src/lib/ssrf.js`: `assertSafeUrl(url, {allowPrivate, lookup?})` async rejects private, loopback,
link-local, metadata and IPv6 equivalents, credentials in URL. Re-check before each call and document the DNS-rebinding residual.

## HTTP
`src/lib/router.js`: `createRequestHandler(ctx, routes)`; route `{method, path:'/api/offers/:id', auth:bool, handler}`; `handler({params, query, body, user, key, req, res, signal, ctx})` returns `{status?, body}` or undefined when it wrote `res`.
Errors `{error:{code,message,type}}`; unknown errors 500 without internals. Static files from `public/` with traversal protection, CSP `default-src 'self'`, nosniff. Rate limit per key or IP. Bearer auth only (no cookies). No CORS.
Route files export `routes` arrays:
- routes/accounts.js: POST /api/register, GET /api/me (user+balances), POST /api/faucet {amount_uusd}, GET|POST /api/keys, DELETE /api/keys/:id, PUT /api/payout-address, GET /api/ledger
- routes/market.js: GET /api/stats, GET /api/markets (models + best price + offer count), GET /api/markets/:id/book, GET /api/me/stats; :id may be URL-encoded
- routes/seller.js: GET|POST /api/offers, PATCH|DELETE /api/offers/:id, GET /api/sales, GET /api/payouts, POST /api/payouts/run (pays only the caller)
- routes/inference.js: GET /v1/models, POST /v1/chat/completions (SSE when stream:true, ends `data: [DONE]`; headers x-spare-request-id, x-spare-cost-uusd for non-stream), GET /api/requests
- routes/compute.js: GET /api/compute/search, GET|POST /api/compute/listings, PATCH|DELETE /api/compute/listings/:id, GET|POST /api/compute/leases, POST /api/compute/leases/:id/stop
List responses are `{data:[...]}`; single resources are the bare object. `payouts.run(sellerId?)` optionally limits to one seller.

## UI (public/, vanilla ES modules, no external assets, no inline script/style)
`index.html` shell + `app.js` hash router (#/market, #/playground, #/compute, #/sell, #/account), `api.js` (`api(method,path,body)`, key in sessionStorage, `usd(uusd)`, `h(tag,attrs,...children)` text-safe DOM helper).
Views export `render(root)`: `views/market.js`, `views/playground.js`, `views/compute.js`, `views/sell.js`, `views/account.js`. `styles.css`. Visible "Prototype: test balances, simulated payouts and compute" banner.
Shared CSS classes: `.card .grid .table .btn .btn-primary .field .badge .muted .error .stat .row .empty`. Quiet, precise trading-desk look; responsive to 375px; accessible labels and focus.
