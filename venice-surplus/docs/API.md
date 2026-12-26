# Spare HTTP API

Prototype: test balances, simulated payouts and compute.

## Conventions

- Base URL: `http://127.0.0.1:8787`. Bodies are JSON objects of at most 2 MB.
- Auth: `Authorization: Bearer sk-spare-...`. Endpoints marked "public" need none. There are no cookies and no CORS.
- Money: integer micro-USD in fields ending `_uusd` (`1000000` = $1). `_uusd_per_mtok` is per million tokens.
- Times: epoch milliseconds, UTC. Daily capacity resets at 00:00 UTC.
- Lists return `{"data": [...]}`. Single resources are returned as the bare object.
- Creating a user, key, offer, listing or lease returns 201. Other successes return 200.
- Rate limit: 120 requests a minute per API key and 600 for all keys of one user, or 120 per IP address for public
  calls. 429 replies carry `retry-after`.

### Errors

```json
{ "error": { "code": "insufficient_balance", "message": "Insufficient available balance", "type": "billing_error" } }
```

`type` is `authentication_error` (401), `billing_error` (402), `rate_limit_error` (429), `invalid_request_error`
(other 4xx) or `api_error` (5xx).

| Status | Common codes |
| --- | --- |
| 400 | `invalid_json`, `invalid_request`, `invalid_offer`, `invalid_amount`, `invalid_handle`, `invalid_hours`, `unsupported_parameter`, `faucet_limit_exceeded`, `upstream_rejected` |
| 401 | `invalid_api_key` |
| 402 | `insufficient_balance`, `key_limit_exceeded` |
| 403 | `self_lease`, `key_has_spend_limit` |
| 404 | `not_found`, `model_not_found`, `offer_not_found`, `listing_not_found`, `lease_not_found`, `key_not_found` |
| 405, 413, 429 | `method_not_allowed`, `body_too_large`, `rate_limited` |
| 409 | `handle_taken`, `offer_limit_reached`, `listing_unavailable`, `units_unavailable`, `units_in_use`, `listing_leased`, `price_changed` |
| 500 | `internal_error` |
| 502 | `upstream_failed`, `provision_failed` |
| 503 | `no_capacity` |

## Account

| Endpoint | Body | Returns |
| --- | --- | --- |
| `POST /api/register` (public) | `{handle, payout_address?}` | `{user, api_key}`; the key is shown once |
| `GET /api/me` | | `{user, balances}` |
| `GET /api/me/stats` | | `{buyer, seller}` totals |
| `POST /api/faucet` | `{amount_uusd}` | balances; at most $100 per call |
| `GET /api/keys` | | list, without the secret |
| `POST /api/keys` | `{name, spend_limit_uusd?}` | the key row plus `api_key`, shown once |
| `DELETE /api/keys/:id` | | the revoked key row |
| `PUT /api/payout-address` | `{payout_address}` | the user |
| `GET /api/ledger?limit=50` | | your ledger entries, newest first, at most 200 |

- `handle` is 3-32 lowercase letters, digits, `-` or `_`, starting with a letter or digit. Uppercase is lowered.
- `payout_address` is `0x` plus 40 hex characters.
- `balances` is `{available_uusd, held_uusd, earned_uusd}`. Earnings cannot be spent; they are paid out.
- A key with a spend limit can buy inference up to that limit and read the account. It cannot manage keys, the payout
  address, offers or listings, or start and stop leases (403 `key_has_spend_limit`).

## Markets (public)

| Endpoint | Returns |
| --- | --- |
| `GET /api/stats` | market totals: active offers, requests, volume, savings, free GPU units |
| `GET /api/markets` | models with `offer_count`, `best_input_uusd_per_mtok`, `best_output_uusd_per_mtok` |
| `GET /api/markets/:id/book` | offers with capacity left today, cheapest first, at most 200 |

A best price is `null` when there are no offers. `offer_count` stops at 200. URL-encode model ids that contain `/`. Book rows hold `id`,
`model_id`, `provider`, `simulated`, both prices and `remaining_today_uusd`, and never identify the seller.

## Inference (OpenAI-compatible)

`GET /v1/models` (public) returns `{"object": "list", "data": [...]}`.

### POST /v1/chat/completions

```json
{ "model": "llama-3.3-70b", "max_tokens": 200, "messages": [{ "role": "user", "content": "Hello" }] }
```

- Supported: `model`, `messages`, `stream`, `stream_options`, `max_tokens` or `max_completion_tokens`,
  `temperature`, `top_p`, `presence_penalty`, `frequency_penalty`, `stop`, `seed`, `user`, and `n` when it is 1.
  Anything else, such as `tools`, gets 400 `unsupported_parameter`. Messages are text only.
- `max_price` (Spare only): `{input_uusd_per_mtok?, output_uusd_per_mtok?}`, the most you will pay on each side.
- Set `max_tokens`. The highest possible cost is held while the request runs, and without `max_tokens` that is based
  on the model's full output limit.

The reply is a standard chat completion with these extra headers:

| Header | Meaning |
| --- | --- |
| `x-spare-request-id` | The id shown in `GET /api/requests` |
| `x-spare-cost-uusd` | What you were charged |

With `"stream": true` the reply is server-sent events ending in `data: [DONE]`. Add
`"stream_options": {"include_usage": true}` for a final usage chunk. Streams have no cost header; look the request up
in `GET /api/requests`. An error before any output is a normal JSON error. If the upstream fails midway, the
stream carries a `data: {"error": ...}` event and ends without `[DONE]`. The request is then `partial` and only delivered output is charged.
If you disconnect after output has started, you pay for the prompt and the delivered output.

### GET /api/requests

Your latest 100 requests, with status (`pending`, `succeeded`, `failed`, `partial`), tokens, `cost_uusd`,
`ref_cost_uusd`, `attempts` and `error_code`.

## Selling inference

| Endpoint | Returns |
| --- | --- |
| `GET /api/offers` | your offers, with today's usage |
| `POST /api/offers` | the new offer |
| `PATCH /api/offers/:id` | the updated offer |
| `DELETE /api/offers/:id` | the deleted offer; its stored upstream key is erased |
| `GET /api/sales` | requests your offers served, without buyer identity |

| Offer field | Notes |
| --- | --- |
| `model_id` | Required; from `GET /api/markets` |
| `provider` | Required: `mock` (simulated), `venice` or `openai_compatible` |
| `discount_percent` | Integer 0-95 off the reference price. Give this or both explicit prices |
| `input_uusd_per_mtok`, `output_uusd_per_mtok` | Explicit prices |
| `daily_cap_uusd` | Required: the most to sell per UTC day |
| `max_concurrency` | 1-100, default 4 |
| `api_key` | Required unless `mock`. Encrypted, and never returned (`has_api_key` shows it is set) |
| `base_url` | Public HTTPS. Required for `openai_compatible`; `venice` has a default |
| `upstream_model` | Default: `model_id` |

A seller can have at most 50 offers, active or paused (409 `offer_limit_reached`).

`PATCH` accepts every field except `model_id` and `provider`, plus `status` (`active` or `paused`). Changing
`base_url` requires sending `api_key` again.

## Payouts (simulated)

| Endpoint | Returns |
| --- | --- |
| `GET /api/payouts` | `{data, pending, simulated: true}` |
| `POST /api/payouts/run` | `{data, simulated: true}`: payouts just made, for the caller only |

You are paid when you have a payout address and have earned at least $5, or your oldest unpaid earning is over 3 days
old. `pending.reason` says why you are or are not eligible. The server also runs payouts hourly. Nothing is sent.

## Compute (simulated)

| Endpoint | Body | Returns |
| --- | --- | --- |
| `GET /api/compute/search` (public) | | listings with `units_available`, without the seller |
| `GET /api/compute/listings` | | your listings |
| `POST /api/compute/listings` | listing fields | the new listing |
| `PATCH /api/compute/listings/:id` | any listing fields, `status` | the updated listing |
| `DELETE /api/compute/listings/:id` | | the deleted listing; running leases continue |
| `GET /api/compute/leases?role=buyer` | | your leases; `role=seller` shows leases on your listings |
| `POST /api/compute/leases` | `{listing_id, units, hours, image, max_price_uusd_per_hour?}` | the running lease |
| `POST /api/compute/leases/:id/stop` | | the ended lease; the buyer or the seller may stop it |

Search filters, all optional: `gpu_model` (partial match), `region`, `min_vram_gb`, `max_price_uusd_per_hour`,
`units`, and `sort` (`price`, `price_desc`, `vram`, `newest`).

Listing fields:

```json
{ "title": "Spare H100", "gpu_model": "NVIDIA H100", "gpus_per_unit": 1, "vram_gb": 80, "vcpus": 26, "ram_gb": 220,
  "disk_gb": 1000, "region": "us-east", "price_uusd_per_hour": 1890000, "units_total": 4, "min_hours": 1, "max_hours": 168 }
```

The price is per unit. `min_hours` and `max_hours` default to 1 and 168; everything else is required.
Listings are returned with `simulated: true`. Once a listing has been leased, its title, hardware and region are
fixed (409 `listing_leased`), so that leases keep describing what was rented. Create a new listing instead.

Send `max_price_uusd_per_hour` (per unit) with the price you saw: if the listing now costs more, the lease is refused
with 409 `price_changed`.

A lease holds `price x units x hours` at the start (`max_cost_uusd`). When it ends you pay per started minute, at
least one, and the rest is returned. While it runs, the buyer sees
`access: {simulated: true, ssh_command, note}`. No machine exists and the host ends in `.invalid`.
