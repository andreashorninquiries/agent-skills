# Spare

A prototype marketplace for spare AI inference and GPU compute. Sellers offer unused model capacity or
machines at a discount; buyers use them through one OpenAI-compatible API and one balance.

**Test balances only.** There is no real money, chain or hardware here. See [What is simulated](#what-is-simulated)
and [Before real money](#before-real-money).

"Spare" is a working name. This is an independent build, not affiliated with Venice or any existing marketplace.

## Run it

Needs Node 22.16 or later.
There are no npm dependencies, so there is nothing to install.

```sh
npm run demo    # a purchase, a lease and a payout, all in memory
npm run seed    # optional: demo sellers, mock offers, compute listings (safe to repeat)
npm start       # http://127.0.0.1:8787
npm test
```

`VENICE_API_KEY=... npm run check:venice` buys two tiny completions from the real Venice API through an in-memory
marketplace, to test the connection. It spends a little of that key's Venice credit.

The first `seed` or `start` creates `data/spare.db` and `data/vault.key`. The vault key encrypts sellers' upstream
API keys: if you lose it, they cannot be read again. Delete `data/` to start over.

Open the site, register a handle, and take test funds on the Account page. Your API key is shown once.

### Settings

All are optional environment variables.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SPARE_PORT`, `SPARE_HOST` | `8787`, `127.0.0.1` | Listen address |
| `SPARE_DB_PATH` | `data/spare.db` | SQLite file |
| `SPARE_VAULT_KEY` | from the key file | 64 hex characters |
| `SPARE_VAULT_KEY_FILE` | `data/vault.key` | Created with mode 0600 if absent |
| `SPARE_FEE_BPS` | `0` | Platform fee in basis points, taken from the seller's side |
| `SPARE_FAUCET_MAX_UUSD` | `100000000` | Largest single faucet request ($100) |
| `SPARE_PAYOUT_MIN_UUSD` | `5000000` | Pay a seller once this much is earned ($5) |
| `SPARE_PAYOUT_MAX_AGE_MS` | `259200000` | Pay smaller amounts after this long (3 days) |
| `SPARE_ALLOW_PRIVATE_UPSTREAMS` | `false` | Allow private and plain-http upstreams. Local development only |
| `SPARE_UPSTREAM_TIMEOUT_MS` | `60000` | Upstream timeout per read |
| `SPARE_MAX_BODY_BYTES` | `2000000` | Largest request body |
| `SPARE_RATE_LIMIT_PER_MIN` | `120` | Requests per minute, per API key or IP address. A user's keys together get five times this |

## Try it with curl

Money is in integer micro-USD (`uusd`): `1000000` is $1. The full reference is in [docs/API.md](docs/API.md).
These examples expect seeded data.

```sh
BASE=http://127.0.0.1:8787
JSON='content-type: application/json'

# Register. Copy the api_key from the reply; it is not shown again.
curl -s $BASE/api/register -H "$JSON" -d '{"handle":"alice"}'
AUTH='authorization: Bearer sk-spare-...'

# Take $25 of test funds
curl -s $BASE/api/faucet -H "$AUTH" -H "$JSON" -d '{"amount_uusd":25000000}'

# Buy inference. -i shows the cost header; add "stream":true for server-sent events.
curl -si $BASE/v1/chat/completions -H "$AUTH" -H "$JSON" \
  -d '{"model":"llama-3.3-70b","max_tokens":100,"messages":[{"role":"user","content":"Hello"}]}'

# Lease a GPU (simulated), using a listing id from the search, then stop it with the lease id
curl -s "$BASE/api/compute/search?gpu_model=4090"
curl -s $BASE/api/compute/leases -H "$AUTH" -H "$JSON" \
  -d '{"listing_id":"gpu_...","units":1,"hours":2,"image":"ubuntu:24.04"}'
curl -s -X POST $BASE/api/compute/leases/lease_.../stop -H "$AUTH"

# Sell: a mock offer at 40% below the reference price, at most $5 a day
curl -s $BASE/api/offers -H "$AUTH" -H "$JSON" \
  -d '{"model_id":"deepseek-v3","provider":"mock","discount_percent":40,"daily_cap_uusd":5000000}'
```

An OpenAI client works with base URL `http://127.0.0.1:8787/v1` and a Spare key, for text chat without tools.

**Real upstreams.** An offer with provider `venice` or `openai_compatible` stores your upstream key and really calls
that provider, which spends your real quota in exchange for test balances. Read
[Before real money](#before-real-money) first. Seeded data uses only `mock`, which runs no model.

## How it works

```
browser UI (public/)   OpenAI clients   curl
          \                 |            /
           HTTP: auth, rate limits, routes        src/lib/router.js, src/routes/
                            |
   inference ---------- accounts ---------- leases    src/services/
   router, health       ledger, payouts     compute
   offers, metering     vault, stats        provisioner (simulated)
        |                   |
   providers:            SQLite (node:sqlite)
   mock | openai.js  ->  Venice or another OpenAI-compatible API
```

`src/app.js` wires one `ctx` (database, config, clock, fetch, services). Services find each other through
`ctx.services`, so tests replace the clock, network or a service. [CONTRACT.md](CONTRACT.md) defines each module.

**An inference request**
1. Offers for the model are ranked by expected cost. Paused, unhealthy, busy and sold-out offers are skipped, and so
   are the buyer's own.
2. The highest possible cost among up to three candidates is held from the buyer's balance.
3. Candidates are tried in order. Moving to the next one is only possible before any output has reached the buyer.
4. The actual cost is charged and the rest of the hold is returned. Failed requests cost nothing. An interrupted
   stream bills the output that was delivered, plus the prompt if it was the buyer who disconnected.

**A lease** checks free units, holds the full price, and calls the provisioner. When it is stopped or expires, the
buyer pays per started minute (at least one) and the rest is returned. The server closes expired leases every 30 seconds.

**Money** is a double-entry ledger in which every transaction sums to zero. Balances are derived from entries, never
stored, and `ledger.audit()` checks the books. Seller capacity is a daily cap that resets at 00:00 UTC.

**Upstream safety.** Seller keys are encrypted with AES-256-GCM and never returned. Upstream URLs must be public
HTTPS and are checked before every call. Reported token usage is capped by what the buyer requested.

## What is simulated

| Part | Status |
| --- | --- |
| Balances and faucet | Simulated: free test funds, no deposits |
| Payouts | Simulated: a ledger entry and a `sim_...` reference; nothing is sent to the address |
| GPU compute | Simulated: no machine starts, and the SSH host ends in `.invalid` |
| `mock` offers | Simulated: replies echo your message |
| Reference prices | Illustrative, so "savings" are too |
| Routing, metering, holds, billing, ledger | Real code, on test balances |
| `venice` and `openai_compatible` offers | Real network calls with the seller's key |

## Before real money

None of this is done. Each item blocks a launch on its own.

1. **Permission to resell.** Provider terms commonly restrict sharing keys or reselling access. Nobody has checked
   Venice's current terms for this project. Get written permission from Venice, and from every other provider, before
   any seller lists a real key. Without it, sellers risk their accounts and the marketplace has no lawful supply.
2. **Licensing and KYC.** Holding buyer funds and paying sellers may count as money transmission or a similar
   regulated activity. Take legal advice for each country, and settle identity checks, sanctions screening, tax
   reporting, refunds, terms of service and abuse handling. A licensed payment provider may carry part of this.
3. **Key custody.** One process holds the vault key and can decrypt every seller's key. Move encryption to a KMS or
   HSM, isolate the component that calls upstreams, add rotation and access logs, and accept only scoped,
   spend-limited, revocable seller keys. A leaked key costs a seller real money.
4. **Buyer and seller privacy.** Prompts pass through this server and reach the provider under a seller's account.
   That seller may be able to see them in the provider's logs or dashboard, and Venice's privacy promises to its own
   users may not extend to resold traffic. Tell buyers this plainly. Sellers' identities are hidden from buyers in
   the API, but the operator can see who sold what. Compute hosts can inspect whatever runs on them.
5. **Audited settlement.** Replace simulated payouts with idempotent transfers, confirmation, retries and daily
   reconciliation against the bank or chain. Prove who owns each payout address. Have the ledger, and any smart
   contract, independently audited, and hold customer funds separately.
6. **Real compute.** The provisioner needs a real backend with tenant isolation, proof that the hardware matches the
   listing, uptime checks, dispute handling and abuse controls.
7. **Quality of supply.** Nothing verifies that a seller serves the model it advertises. Add test prompts,
   reputation and penalties.

Technical limits to fix as well:

- It is a single process on SQLite. Concurrency slots and rate limits are in memory.
- After a crash, the next server start refunds unfinished inference requests and frees their capacity. This assumes
  one server process per database.
- `fetch` resolves an upstream hostname again after the safety check, so DNS rebinding is narrowed, not prevented.
  Use an egress firewall that blocks private ranges.
- When a buyer disconnects midway, token counts are estimated from text length (about 4 bytes per token). A buyer who
  leaves before any output arrives pays nothing, although the seller may already have spent quota on the prompt.
- One person can register many accounts. Each new seller account with a broken offer can fail a few buyer requests
  before it is avoided. Compute listings per seller are not limited, and search shows at most 200.
- There is no TLS, account recovery, email check or limit on registrations beyond the rate limit. The server listens
  on localhost by default; do not expose it publicly as it is.
