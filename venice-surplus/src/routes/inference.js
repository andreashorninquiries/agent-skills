import { AppError } from '../lib/core.js';

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
};

function listModels({ ctx }) {
  const data = ctx.services.catalog.list().map((m) => ({
    id: m.id, object: 'model', created: 0, owned_by: 'spare',
    name: m.name, context_tokens: m.context_tokens, max_output_tokens: m.max_output_tokens,
  }));
  return { body: { object: 'list', data } };
}

async function chatCompletions(req) {
  const { ctx, user, key, body, res, signal } = req;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'invalid_request', 'body must be a JSON object');
  }
  if (body.stream != null && typeof body.stream !== 'boolean') {
    throw new AppError(400, 'invalid_request', 'stream must be a boolean');
  }
  if (body.stream) return streamCompletion(req);

  const { response, meta } = await ctx.services.inference.run({ user, key, body, signal });
  res.setHeader('x-spare-request-id', meta.request_id);
  res.setHeader('x-spare-cost-uusd', String(meta.cost_uusd));
  return { body: response };
}

// Returns a function that waits until the buyer has read what was written. A buyer who keeps us waiting
// for longer than limitMs in total is disconnected, because the seller's slot stays taken meanwhile.
function createDrain(res, limitMs) {
  let left = limitMs;
  return () => new Promise((resolve) => {
    const startedAt = performance.now();
    const timer = setTimeout(() => res.destroy(), Math.max(left, 1));
    const done = () => {
      clearTimeout(timer);
      left -= performance.now() - startedAt;
      res.off('drain', done).off('close', done);
      resolve();
    };
    res.on('drain', done).on('close', done);
  });
}

async function streamCompletion({ ctx, user, key, body, res, signal }) {
  const drained = createDrain(res, 5 * (ctx.config?.upstreamTimeoutMs ?? 60_000));
  // Returns a promise when the buyer reads slower than we write, so the provider stops reading too.
  const send = (data) => {
    if (res.destroyed || res.writableEnded) return undefined; // buyer left; signal stops the upstream call
    if (!res.headersSent) res.writeHead(200, SSE_HEADERS);
    return res.write(`data: ${data}\n\n`) ? undefined : drained();
  };
  try {
    const meta = await ctx.services.inference.run({ user, key, body, signal, onChunk: (chunk) => send(JSON.stringify(chunk)) });
    // An interrupted stream has already sent its error event and must not look complete.
    if (meta?.status !== 'partial') send('[DONE]');
  } catch (err) {
    // Nothing sent yet: let the request handler answer with a normal JSON error and status.
    if (!res.headersSent) throw err;
    // Too late for a status code. No [DONE], so clients can tell the reply is incomplete.
    const known = err instanceof AppError;
    send(JSON.stringify({ error: {
      code: known ? err.code : 'stream_interrupted',
      message: known ? err.message : 'The stream was interrupted',
      type: 'api_error',
    } }));
  }
  if (!res.destroyed) res.end();
}

export const routes = [
  { method: 'GET', path: '/v1/models', auth: false, handler: listModels },
  { method: 'POST', path: '/v1/chat/completions', auth: true, handler: chatCompletions },
  { method: 'GET', path: '/api/requests', auth: true,
    handler: ({ ctx, user }) => ({ body: { data: ctx.services.inference.listForBuyer(user.id) } }) },
];
