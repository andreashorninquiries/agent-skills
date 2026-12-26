// OpenAI-compatible chat completions, used for `venice` and `openai_compatible` offers.
// The upstream is chosen by a seller, so everything it returns is untrusted.
import { assertSafeUrl } from '../lib/ssrf.js';
import { ProviderError } from './errors.js';

const MAX_RESPONSE_BYTES = 8_000_000;
const MAX_EVENT_CHARS = 1_000_000; // one server-sent event, or one unfinished line
const MAX_TIMEOUTS = 10; // whole-call ceiling, as a multiple of the per-read timeout
const TRAILING_MS = 2_000; // how long to wait for usage once the answer is complete
const BUYER_FAULT = new Set([400, 413, 422]); // another offer would reject these too

const REQUEST_FIELDS = [
  'messages', 'max_tokens', 'max_completion_tokens', 'temperature', 'top_p', 'stop', 'seed',
  'presence_penalty', 'frequency_penalty', 'tools', 'tool_choice', 'parallel_tool_calls',
  'response_format', 'reasoning_effort',
];
const MESSAGE_FIELDS = ['role', 'content', 'reasoning_content', 'refusal', 'tool_calls'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pick = (obj, fields) =>
  Object.fromEntries(fields.filter((f) => obj[f] !== undefined).map((f) => [f, obj[f]]));

function buildRequest(offer, body, stream) {
  const request = { ...pick(body, REQUEST_FIELDS), model: offer.upstream_model, stream };
  if (stream) request.stream_options = { include_usage: true };
  // Venice otherwise prepends its own system prompt to the buyer's conversation.
  if (offer.provider === 'venice') request.venice_parameters = { include_venice_system_prompt: false };
  return JSON.stringify(request);
}

function endpoint(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ProviderError('Upstream URL is invalid', { retryable: true });
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/chat/completions`;
  url.search = '';
  url.hash = '';
  return url.href;
}

// All billable output: visible text, reasoning, refusals and tool calls.
function outputText(message) {
  const parts = [message.reasoning_content, message.content, message.refusal];
  for (const call of Array.isArray(message.tool_calls) ? message.tool_calls : []) {
    parts.push(call?.function?.name, call?.function?.arguments);
  }
  return parts.filter((p) => typeof p === 'string').join('');
}

// Rebuild the payload from known fields so seller details (such as the upstream model) do not leak.
function envelope(data, object, body, ctx) {
  return {
    id: typeof data.id === 'string' ? data.id : 'chatcmpl-upstream',
    object,
    created: Number.isSafeInteger(data.created) ? data.created : Math.floor(ctx.clock() / 1000),
    model: body.model,
  };
}

// Incremental server-sent events parser: push(text) returns the completed `data` payloads.
// Only new text is scanned, so the cost stays linear however the upstream splits its lines.
export function createSseParser() {
  let pieces = []; // of the unfinished line
  let data = [];
  let size = 0; // of the unfinished event
  let afterCr = false;
  return function push(text) {
    if (!text) return [];
    const fresh = afterCr && text[0] === '\n' ? text.slice(1) : text; // second half of a split \r\n
    afterCr = fresh.endsWith('\r');
    const parts = fresh.split(/\r\n|\n|\r/);
    const events = [];
    parts.forEach((part, i) => {
      size += part.length;
      if (size > MAX_EVENT_CHARS) throw new ProviderError('Upstream event too large', { retryable: true });
      if (part) pieces.push(part);
      if (i === parts.length - 1) return; // line not finished yet
      const line = pieces.join('');
      pieces = [];
      if (line === '') {
        if (data.length) events.push(data.join('\n'));
        data = [];
        size = 0;
      } else if (line.startsWith('data:')) {
        data.push(line.slice(line[5] === ' ' ? 6 : 5));
      }
    });
    return events;
  };
}

// Combines buyer cancellation, a per-step timeout and a budget for the whole call.
// Only time spent waiting for the upstream counts: a slow buyer must not look like a slow seller.
function createGuard(signal, timeoutMs) {
  let budget = timeoutMs * MAX_TIMEOUTS;
  const controller = new AbortController();
  const stop = (error) => controller.abort(error);
  const onCancel = () => stop(new ProviderError('Request cancelled', { status: 499 }));
  const onTimeout = () => stop(new ProviderError('Upstream timed out', { retryable: true, status: 504 }));

  const stopped = new Promise((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
  });
  stopped.catch(() => {});
  if (signal?.aborted) onCancel();
  else signal?.addEventListener('abort', onCancel, { once: true });

  return {
    signal: controller.signal,
    // Runs one upstream step. Raw errors are replaced because they can contain header values or URLs.
    async step(fn, failure, limitMs = timeoutMs) {
      if (budget <= 0) onTimeout();
      const startedAt = performance.now();
      const timer = setTimeout(onTimeout, Math.min(limitMs, budget));
      try {
        controller.signal.throwIfAborted();
        return await Promise.race([fn(), stopped]);
      } catch (err) {
        if (controller.signal.aborted) throw controller.signal.reason;
        throw err instanceof ProviderError ? err : new ProviderError(failure, { retryable: true });
      } finally {
        clearTimeout(timer);
        budget -= performance.now() - startedAt;
      }
    },
    limitRest(ms) { budget = Math.min(budget, ms); },
    // Also aborts the fetch, which closes the connection if the body was not fully read.
    close() {
      signal?.removeEventListener('abort', onCancel);
      controller.abort();
    },
  };
}

// Yields decoded text, enforcing the size limit on decompressed bytes.
async function* readText(res, guard, limitMs) {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await guard.step(() => reader.read(), 'Upstream connection failed', limitMs);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new ProviderError('Upstream response too large', { retryable: true });
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    reader.cancel().catch(() => {});
  }
}

function parseJson(text) {
  try {
    const data = JSON.parse(text);
    if (isObject(data) && !data.error) return data;
  } catch { /* reported below */ }
  throw new ProviderError('Upstream returned an invalid response', { retryable: true });
}

async function readResponse(res, guard, body, ctx) {
  let raw = '';
  for await (const part of readText(res, guard, Infinity)) raw += part;
  const data = parseJson(raw);
  const choice = Array.isArray(data.choices) ? data.choices[0] : undefined;
  if (!isObject(choice?.message)) {
    throw new ProviderError('Upstream returned an invalid response', { retryable: true });
  }
  const message = pick(choice.message, MESSAGE_FIELDS);
  const usage = isObject(data.usage) ? data.usage : undefined;
  const response = {
    ...envelope(data, 'chat.completion', body, ctx),
    choices: [{ index: 0, message, finish_reason: choice.finish_reason ?? null }],
    usage,
  };
  return { response, usage, text: outputText(message) };
}

// Usage is returned, not forwarded: the caller reports normalized usage to the buyer.
async function readStream(res, guard, body, ctx, onChunk, signal) {
  const push = createSseParser();
  let text = '';
  let usage;
  let emitted = false;
  let finished = false;

  // Returns true once the stream is complete.
  const handle = async (event) => {
    if (event.trim() === '[DONE]') return true;
    const data = parseJson(event);
    if (isObject(data.usage)) usage = data.usage;
    const choice = Array.isArray(data.choices) ? data.choices[0] : undefined;
    if (!isObject(choice)) return false;
    const delta = pick(isObject(choice.delta) ? choice.delta : {}, MESSAGE_FIELDS);
    const finish_reason = choice.finish_reason ?? null;
    guard.signal.throwIfAborted();
    emitted = true;
    await onChunk({
      ...envelope(data, 'chat.completion.chunk', body, ctx),
      choices: [{ index: 0, delta, finish_reason }],
    });
    text += outputText(delta);
    if (finish_reason && !finished) {
      finished = true;
      guard.limitRest(TRAILING_MS);
    }
    return false;
  };

  const readAll = async () => {
    for await (const part of readText(res, guard)) {
      for (const event of push(part)) if (await handle(event)) return;
    }
    for (const event of push('\n\n')) if (await handle(event)) return; // missing final blank line
    if (!finished) throw new ProviderError('Upstream stream ended early', { retryable: true });
  };

  try {
    await readAll();
    if (!emitted) throw new ProviderError('Upstream returned an empty stream', { retryable: true });
  } catch (err) {
    // The answer is already complete, so a late reset, stall or bad event does not matter.
    if (finished && err instanceof ProviderError && !signal?.aborted) return { usage, text };
    if (err instanceof ProviderError) {
      err.text = text;
      if (emitted) err.retryable = false; // the buyer already has part of this answer
    }
    throw err;
  }
  return { usage, text };
}

export async function chat({ offer, apiKey, body, signal, ctx, onChunk }) {
  const { allowPrivateUpstreams = false, upstreamTimeoutMs = 60_000 } = ctx.config;
  const url = endpoint(offer.base_url);
  const guard = createGuard(signal, upstreamTimeoutMs);
  try {
    // Enforces HTTPS (except with allowPrivateUpstreams, for local development) and a public address.
    // Checked on every call because DNS can change. Residual risk: fetch resolves the name again, so a
    // host that rebinds between check and connect can still reach a private address. HTTPS certificate
    // checks limit this; closing it fully needs a pinned-address connection or an egress firewall.
    await guard.step(
      () => assertSafeUrl(url, { allowPrivate: allowPrivateUpstreams, lookup: ctx.lookup }),
      'Upstream URL is not allowed',
    );
    // Without streaming, headers usually arrive only when generation ends, so just the whole-call budget applies.
    const res = await guard.step(() => ctx.fetch(url, {
      method: 'POST',
      redirect: 'manual', // following one would send the seller's key to an unchecked host
      signal: guard.signal,
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        accept: onChunk ? 'text/event-stream' : 'application/json',
      },
      body: buildRequest(offer, body, Boolean(onChunk)),
    }), 'Upstream connection failed', onChunk ? upstreamTimeoutMs : Infinity);

    if (res.status !== 200) {
      res.body?.cancel().catch(() => {});
      throw new ProviderError(`Upstream returned status ${res.status}`, {
        retryable: !BUYER_FAULT.has(res.status),
        status: BUYER_FAULT.has(res.status) ? res.status : 502,
      });
    }
    return onChunk
      ? await readStream(res, guard, body, ctx, onChunk, signal)
      : await readResponse(res, guard, body, ctx);
  } finally {
    guard.close();
  }
}
