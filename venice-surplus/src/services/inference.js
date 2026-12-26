import { AppError, newId, tx } from '../lib/core.js';

const MAX_ATTEMPTS = 3;
const ROLES = new Set(['system', 'developer', 'user', 'assistant']);
// Ranges for the numeric options we forward upstream.
const SAMPLING = { temperature: [0, 2], top_p: [0, 1], presence_penalty: [-2, 2], frequency_penalty: [-2, 2] };
// Everything else is refused: silently ignoring tools, n, etc. would mislead the buyer or break the cost bound.
const ALLOWED = new Set(['model', 'messages', 'stream', 'stream_options', 'max_tokens', 'max_completion_tokens',
  'max_price', 'stop', 'seed', 'n', 'user', ...Object.keys(SAMPLING)]);

const bad = (message, code = 'invalid_request') => new AppError(400, code, message);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function parseMessage(message) {
  if (!isObject(message) || !ROLES.has(message.role)) throw bad('each message needs a supported role');
  let { content } = message;
  if (Array.isArray(content)) {
    if (!content.every((p) => p?.type === 'text' && typeof p.text === 'string')) throw bad('only text content is supported');
    content = content.map((p) => p.text).join('\n');
  }
  if (typeof content !== 'string') throw bad('message content must be text');
  return { role: message.role, content };
}

function parseBody(body) {
  if (!isObject(body)) throw bad('body must be an object');
  for (const name of Object.keys(body)) {
    if (ALLOWED.has(name) || body[name] === null) continue; // null means "not set"
    if (name === 'response_format' && body[name]?.type === 'text') continue; // the default
    throw bad(`unsupported parameter: ${name}`, 'unsupported_parameter');
  }
  if (typeof body.model !== 'string' || !body.model) throw bad('model is required');
  if (!Array.isArray(body.messages) || !body.messages.length) throw bad('messages must be a non-empty array');
  if (body.stream != null && typeof body.stream !== 'boolean') throw bad('stream must be a boolean');
  if (body.n != null && body.n !== 1) throw bad('only n=1 is supported', 'unsupported_parameter');

  const options = {};
  for (const [name, [min, max]] of Object.entries(SAMPLING)) {
    const value = body[name];
    if (value == null) continue;
    if (!Number.isFinite(value) || value < min || value > max) throw bad(`${name} must be between ${min} and ${max}`);
    options[name] = value;
  }
  if (body.seed != null) {
    if (!Number.isSafeInteger(body.seed)) throw bad('seed must be an integer');
    options.seed = body.seed;
  }
  if (body.stop != null) {
    const stops = [body.stop].flat();
    if (!stops.length || stops.length > 4 || !stops.every((s) => typeof s === 'string')) throw bad('stop must be 1 to 4 strings');
    options.stop = body.stop;
  }
  const maxTokens = body.max_completion_tokens ?? body.max_tokens;
  if (maxTokens != null && (!Number.isSafeInteger(maxTokens) || maxTokens < 1)) throw bad('max_tokens must be a positive integer');
  return {
    modelId: body.model, messages: body.messages.map(parseMessage), options, maxTokens,
    stream: body.stream === true, includeUsage: body.stream_options?.include_usage === true, maxPrice: body.max_price ?? undefined,
  };
}

const usageBody = ({ prompt_tokens, completion_tokens }) =>
  ({ prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens });

const chunkText = (chunk) => chunk.choices
  .map(({ delta }) => [delta?.reasoning_content, delta?.content, delta?.refusal].filter((t) => typeof t === 'string').join('')).join('');

// deps.getProvider lets tests inject a provider; production loads the registry on first use.
export function createInference(ctx, deps = {}) {
  const { db } = ctx;
  const services = () => ctx.services;
  // seller id -> upstream rejections (400, 413, 422) since that seller last served a request
  const rejections = new Map();
  const pendingByKey = new Map(); // key id -> uusd held by running requests, so parallel calls cannot beat the key limit

  const getProvider = async (name) =>
    (deps.getProvider ?? (await import('../providers/index.js')).getProvider)(name);

  function updateRow(id, fields) {
    const names = Object.keys(fields);
    db.prepare(`UPDATE inference_requests SET ${names.map((n) => `${n} = ?`).join(', ')} WHERE id = ?`)
      .run(...names.map((n) => fields[n]), id);
  }

  // Takes a concurrency slot plus daily capacity. release() returns both, minus whatever was settled.
  function claim(offer, uusd) {
    const { health, offers } = services();
    if (!health.acquire(offer.id, offer.max_concurrency)) return null;
    let reservation;
    try {
      reservation = offers.reserve(offer.id, uusd);
    } finally {
      if (!reservation) health.releaseSlot(offer.id);
    }
    if (!reservation) return null;
    return {
      reservation,
      settled: false,
      release() {
        try {
          if (!this.settled) offers.release(reservation);
        } finally {
          health.releaseSlot(offer.id);
        }
      },
    };
  }

  // Up to MAX_ATTEMPTS ranked offers that have room right now; the hold covers the dearest of them.
  // Listing offers is free, so a seller gets a second attempt only when no other seller is left.
  // The last attempt prefers sellers with few recent rejections: offers that refuse everything
  // could otherwise block the model from the top of the ranking.
  function shortlist(job) {
    const ranked = services().router.rank(job.model.id, {
      promptTokens: job.promptTokens, maxTokens: job.maxTokens, excludeSellerId: job.user.id, max_price: job.maxPrice,
    });
    const picked = [];
    const tried = new Set();
    const sellers = new Set();
    const strikes = (offer) => rejections.get(offer.seller_id) ?? 0;
    const pickIfFree = (offer) => {
      tried.add(offer.id);
      const maxCost = services().metering.cost(offer, job.promptTokens, job.maxTokens);
      const trial = claim(offer, maxCost);
      if (!trial) return false;
      trial.release();
      sellers.add(offer.seller_id);
      picked.push({ offer, maxCost });
      return true;
    };
    while (picked.length < MAX_ATTEMPTS) {
      const isLast = picked.length === MAX_ATTEMPTS - 1;
      const order = ranked.filter((offer) => !tried.has(offer.id)).sort((a, b) => // stable: ties keep their rank
        sellers.has(a.seller_id) - sellers.has(b.seller_id) || (isLast ? strikes(a) - strikes(b) : 0));
      if (!order.some(pickIfFree)) break;
    }
    return picked;
  }

  // Charges the buyer and closes the request row in one transaction.
  function settle(job, offer, held, usage, status, errorCode = null) {
    const { metering, ledger, accounts, offers } = services();
    const cost = metering.cost(offer, usage.prompt_tokens, usage.completion_tokens);
    const refCost = metering.refCost(job.model, usage.prompt_tokens, usage.completion_tokens);
    tx(db, () => {
      if (cost > 0) {
        ledger.capture(job.holdId, cost, offer.seller_id, job.id);
        accounts.addKeySpend(job.key.id, cost);
      }
      offers.settle(held.reservation, cost);
      updateRow(job.id, {
        status, error_code: errorCode, prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens,
        cost_uusd: cost, ref_cost_uusd: refCost, finished_at: ctx.clock(),
      });
    });
    held.settled = true;
    return { request_id: job.id, offer_id: offer.id, cost_uusd: cost, ref_cost_uusd: refCost, status };
  }

  // Never bill beyond what was reserved, whatever the upstream claims.
  function measure(job, upstream, completionText) {
    const usage = services().metering.normalizeUsage(upstream,
      { promptEstimate: job.promptTokens, completionText, maxTokens: job.maxTokens });
    return {
      prompt_tokens: Math.min(usage.prompt_tokens, job.promptTokens),
      completion_tokens: Math.min(usage.completion_tokens, job.maxTokens),
    };
  }

  // Tells the buyer something after the money is settled; a closed connection no longer matters.
  function notify(job, chunk) {
    try { job.onChunk(chunk); } catch { /* buyer already left */ }
  }

  const envelope = (job) => ({
    id: job.id, object: 'chat.completion.chunk', created: Math.floor(job.createdAt / 1000), model: job.model.id,
  });

  // Returns { done } when the request is finished, or { error } when the next offer may be tried.
  async function attempt(job, offer, held) {
    const { health, vault } = services();
    const startedAt = ctx.clock();
    let firstChunkAt = null;
    let text = '';
    let role; // from an opening chunk without text, sent along with the first text
    let finished = false; // the buyer has the complete answer
    let buyerGone = false;

    const forward = (raw) => {
      if (job.signal?.aborted) throw new Error('buyer disconnected');
      if (!Array.isArray(raw?.choices) || !raw.choices.length) return undefined; // usage-only: we send our own
      const { usage, ...chunk } = raw;
      const newText = chunkText(chunk);
      const finishes = chunk.choices.some((c) => c.finish_reason);
      // Chunks without output are not worth sending, and before any text they would rule out failover.
      if (!newText && !(finishes && text)) {
        role ??= chunk.choices[0].delta?.role;
        return undefined;
      }
      if (firstChunkAt === null && role) {
        const [first, ...others] = chunk.choices;
        chunk.choices = [{ ...first, delta: { role, ...first.delta } }, ...others];
      }
      firstChunkAt ??= ctx.clock();
      let sent;
      try {
        sent = job.onChunk({ ...chunk, ...envelope(job) });
      } catch (err) {
        buyerGone = true;
        throw err;
      }
      text += newText;
      finished ||= finishes;
      return sent; // a promise when the buyer reads slowly; the provider awaits it
    };

    let result;
    try {
      const provider = await getProvider(offer.provider);
      result = await provider.chat({
        offer,
        apiKey: offer.encrypted_key ? vault.decrypt(offer.encrypted_key) : null,
        body: { ...job.options, model: offer.upstream_model, messages: job.messages, max_tokens: job.maxTokens, stream: job.stream },
        signal: job.signal,
        ctx,
        ...(job.stream && { onChunk: forward }),
      });
      if (!job.stream) text = result?.text ?? result?.response?.choices?.[0]?.message?.content ?? '';
      if (!text || (!job.stream && !isObject(result.response))) throw new Error('empty upstream response');
    } catch (error) {
      if (finished) return succeed();
      buyerGone ||= Boolean(job.signal?.aborted);
      // A buyer leaving says nothing about the offer's health. Neither does a rejection on its own:
      // execute() counts it as a failure once another offer accepts the same request.
      const rejected = [400, 413, 422].includes(error?.status);
      if (!buyerGone && !rejected) health.failure(offer.id);
      if (!buyerGone && rejected) rejections.set(offer.seller_id, (rejections.get(offer.seller_id) ?? 0) + 1);
      if (firstChunkAt === null) {
        if (buyerGone) throw new AppError(499, 'client_closed_request', 'Buyer disconnected');
        return { error, rejected };
      }
      // Interrupted stream: delivered output is billed. The prompt is billed only when the buyer left, otherwise
      // leaving just before the end would be a way to get it for free. No output delivered means no charge.
      const usage = text ? measure(job, null, text) : { prompt_tokens: 0, completion_tokens: 0 };
      if (!buyerGone) usage.prompt_tokens = 0;
      const code = buyerGone ? 'client_closed_request' : 'upstream_interrupted';
      const meta = settle(job, offer, held, usage, 'partial', code);
      if (!buyerGone) {
        notify(job, { error: { code, message: 'The upstream stream was interrupted', type: 'upstream_error' } });
      }
      return { done: meta };
    }
    return succeed();

    function succeed() {
      health.success(offer.id, (firstChunkAt ?? ctx.clock()) - startedAt);
      rejections.delete(offer.seller_id);
      const usage = measure(job, result?.usage ?? result?.response?.usage, text);
      const meta = settle(job, offer, held, usage, 'succeeded');
      if (!job.stream) {
        return { done: { response: { ...result.response, id: job.id, model: job.model.id, usage: usageBody(usage) }, meta } };
      }
      if (job.includeUsage) notify(job, { ...envelope(job), choices: [], usage: usageBody(usage) });
      return { done: meta };
    }
  }

  async function execute(job) {
    const { accounts, health, ledger } = services();
    const candidates = shortlist(job);
    if (!candidates.length) throw new AppError(503, 'no_capacity', 'No offer can serve this request right now');

    const keyId = job.key.id;
    const holdUusd = Math.max(...candidates.map((c) => c.maxCost));
    accounts.assertKeyBudget(keyId, holdUusd + (pendingByKey.get(keyId) ?? 0));
    if (holdUusd > 0) job.holdId = ledger.hold(job.user.id, holdUusd, job.id);
    pendingByKey.set(keyId, (pendingByKey.get(keyId) ?? 0) + holdUusd);
    try {
      let attempts = 0;
      const rejecters = [];
      for (const { offer, maxCost } of candidates) {
        if (job.signal?.aborted) throw new AppError(499, 'client_closed_request', 'Buyer disconnected');
        const held = claim(offer, maxCost);
        if (!held) continue;
        try {
          updateRow(job.id, { attempts: ++attempts, offer_id: offer.id, seller_id: offer.seller_id });
          const { done, rejected } = await attempt(job, offer, held);
          if (done) {
            for (const id of rejecters) health.failure(id); // the request was valid after all
            return done;
          }
          if (rejected) rejecters.push(offer.id);
        } finally {
          held.release();
        }
      }
      if (!attempts) throw new AppError(503, 'no_capacity', 'No offer can serve this request right now');
      if (rejecters.length === attempts) throw new AppError(400, 'upstream_rejected', 'The upstream rejected this request as invalid');
      throw new AppError(502, 'upstream_failed', 'All attempted offers failed');
    } finally {
      const left = pendingByKey.get(keyId) - holdUusd;
      if (left > 0) pendingByKey.set(keyId, left); else pendingByKey.delete(keyId);
      if (job.holdId) ledger.closeHold(job.holdId);
    }
  }

  async function run({ user, key, body, signal, onChunk }) {
    const { modelId, ...request } = parseBody(body);
    if (request.stream && typeof onChunk !== 'function') throw bad('streaming requires onChunk');
    const model = services().catalog.get(modelId);
    const maxTokens = request.maxTokens ?? model.max_output_tokens;
    if (maxTokens > model.max_output_tokens) throw bad(`max_tokens must be at most ${model.max_output_tokens}`);

    const job = {
      ...request, id: newId('req'), createdAt: ctx.clock(), user, key, model, maxTokens, signal, onChunk, holdId: null,
      // The estimate is an upper bound, so it can exceed what the model could ever accept.
      promptTokens: Math.min(services().metering.estimatePromptTokens(request.messages), model.context_tokens),
    };
    db.prepare(`INSERT INTO inference_requests (id, buyer_id, api_key_id, model_id, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?)`).run(job.id, user.id, key.id, model.id, job.createdAt);
    try {
      return await execute(job);
    } catch (err) {
      db.prepare(`UPDATE inference_requests SET status = 'failed', error_code = ?, finished_at = ?
        WHERE id = ? AND status = 'pending'`).run(err instanceof AppError ? err.code : 'internal_error', ctx.clock(), job.id);
      throw err;
    }
  }

  // Run once at startup, before serving: whatever is still open belongs to a process that died.
  // Settlement is atomic, so a pending request was never charged and is refunded in full.
  function recover() {
    return tx(db, () => {
      const holds = db.prepare(`SELECT id FROM holds WHERE status = 'open' AND ref IN (SELECT id FROM inference_requests)`).all();
      for (const { id } of holds) services().ledger.closeHold(id);
      db.prepare('UPDATE offer_usage SET reserved_uusd = 0 WHERE reserved_uusd > 0').run();
      return db.prepare(`UPDATE inference_requests SET status = 'failed', error_code = 'server_restarted', finished_at = ?
        WHERE status = 'pending'`).run(ctx.clock()).changes;
    });
  }

  const list = (column, extra) => (userId, { limit = 100 } = {}) => {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw bad('limit must be between 1 and 1000');
    return db.prepare(`SELECT id, model_id, offer_id, status, prompt_tokens, completion_tokens, cost_uusd, ref_cost_uusd,
      ${extra} error_code, created_at, finished_at FROM inference_requests
      WHERE ${column} = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`).all(userId, limit);
  };

  return {
    run,
    recover,
    listForBuyer: list('buyer_id', 'api_key_id, attempts,'),
    listForSeller: list('seller_id', ''),
  };
}
