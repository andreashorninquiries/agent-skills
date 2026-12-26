import { readFile, realpath } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from './core.js';

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};
const HEADERS = {
  'content-security-policy': "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
const USER_LIMIT_FACTOR = 5; // all keys of one user together, relative to the limit of one key
const ERROR_TYPES = { 401: 'authentication_error', 402: 'billing_error', 429: 'rate_limit_error' };

const notFound = () => new AppError(404, 'not_found', 'Not found');

function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    throw new AppError(400, 'invalid_path', 'Malformed URL encoding');
  }
}

// Segments are split before decoding, so an encoded slash stays inside its parameter.
function matchPath(pattern, segments) {
  if (pattern.length !== segments.length) return null;
  const params = {};
  for (let i = 0; i < pattern.length; i++) {
    if (!pattern[i].startsWith(':')) {
      if (pattern[i] !== segments[i]) return null;
    } else if (!segments[i]) return null;
    else params[pattern[i].slice(1)] = segments[i];
  }
  return params;
}

async function readJson(req, limit) {
  const tooLarge = () => new AppError(413, 'body_too_large', `Request body exceeds ${limit} bytes`);
  if (Number(req.headers['content-length']) > limit) throw tooLarge();
  const chunks = [];
  let size = 0;
  // Keep the socket alive on early exit, otherwise the 413 could not be delivered.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) break;
    chunks.push(chunk);
  }
  if (size > limit) {
    req.resume(); // discard the rest (server.requestTimeout bounds it) so the connection stays usable
    throw tooLarge();
  }
  if (!size) return {};
  let body;
  try {
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new AppError(400, 'invalid_json', 'Request body is not valid JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'invalid_json', 'Request body must be a JSON object');
  }
  return body;
}

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('cache-control', 'no-store');
  if (body === undefined) return res.end();
  const text = JSON.stringify(body);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('content-length', Buffer.byteLength(text));
  res.end(text);
}

async function sendStatic(root, path, req, res) {
  const parts = decode(path === '/' ? '/index.html' : path).split('/').slice(1);
  if (parts.some((p) => !p || p.startsWith('.') || /[\\\0]/.test(p))) throw notFound();
  let data;
  try {
    // realpath on both sides also rejects symlinks that lead out of the public directory.
    const base = await realpath(root);
    const file = await realpath(join(base, ...parts));
    if (!file.startsWith(base + sep)) throw notFound();
    data = await readFile(file);
  } catch (err) {
    if (['ENOENT', 'ENOTDIR', 'EISDIR', 'ENAMETOOLONG', 'ELOOP'].includes(err.code)) throw notFound();
    throw err;
  }
  res.setHeader('content-type', TYPES[extname(parts.at(-1)).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('content-length', data.length);
  res.setHeader('cache-control', 'no-cache');
  res.end(req.method === 'HEAD' ? undefined : data);
}

// Fixed one-minute windows. All counters are dropped when the window changes, which bounds memory.
function createLimiter(clock, limit) {
  const counts = new Map();
  let current;
  return (id, res, factor = 1) => {
    const now = clock();
    const window = Math.floor(now / 60_000);
    if (window !== current) { counts.clear(); current = window; }
    const count = (counts.get(id) ?? 0) + 1;
    counts.set(id, count);
    if (count > limit * factor) {
      res.setHeader('retry-after', Math.ceil(((window + 1) * 60_000 - now) / 1000));
      throw new AppError(429, 'rate_limited', 'Too many requests, slow down');
    }
  };
}

export function createRequestHandler(ctx, routes, { publicDir = PUBLIC_DIR } = {}) {
  const { config, clock } = ctx;
  const table = routes.map((route) => ({ ...route, pattern: route.path.split('/') }));
  const limit = createLimiter(clock, config.rateLimitPerMin);

  function findRoute(method, path) {
    const segments = path.split('/');
    const allowed = [];
    for (const route of table) {
      const raw = matchPath(route.pattern, segments);
      if (!raw) continue;
      if (route.method === method) {
        const params = Object.fromEntries(Object.entries(raw).map(([name, value]) => [name, decode(value)]));
        return { route, params };
      }
      allowed.push(route.method);
    }
    return { allowed };
  }

  // Signed-in calls count per key, and per user because anyone can create more keys. Public calls and failed logins count per socket address.
  // X-Forwarded-For is ignored because clients can forge it.
  function authorize(route, req, res) {
    const ip = `ip:${req.socket.remoteAddress}`;
    if (!route.auth) {
      limit(ip, res);
      return {};
    }
    const token = /^Bearer +(\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    let identity;
    try {
      identity = ctx.services.accounts.authenticate(token);
    } catch (err) {
      limit(ip, res);
      throw err;
    }
    limit(`key:${identity.key.id}`, res);
    limit(`user:${identity.user.id}`, res, USER_LIMIT_FACTOR);
    // A limited key may only spend: managing keys, payouts or offers would let it escape its limit.
    if (route.fullKey && identity.key.spend_limit_uusd != null) {
      throw new AppError(403, 'key_has_spend_limit', 'An API key with a spend limit cannot do this. Use a key without one');
    }
    return identity;
  }

  async function dispatch(req, res) {
    const [, path, search = ''] = /^([^?]*)(?:\?(.*))?$/s.exec(req.url);
    if (!path.startsWith('/')) throw new AppError(400, 'invalid_path', 'Invalid request path');

    const { route, params, allowed } = findRoute(req.method, path);
    if (!route) {
      const isStatic = !/^\/(api|v1)(\/|$)/.test(path);
      if (isStatic && !allowed.length && ['GET', 'HEAD'].includes(req.method)) return sendStatic(publicDir, path, req, res);
      if (!isStatic && !allowed.length) throw notFound();
      res.setHeader('allow', (allowed.length ? allowed : ['GET', 'HEAD']).join(', '));
      throw new AppError(405, 'method_not_allowed', 'Method not allowed');
    }

    const aborter = new AbortController();
    res.on('close', () => { if (!res.writableFinished) aborter.abort(); });

    const { user, key } = authorize(route, req, res);
    const body = req.method === 'GET' ? undefined : await readJson(req, config.maxBodyBytes);
    const query = Object.fromEntries(new URLSearchParams(search));
    const result = await route.handler({ params, query, body, user, key, req, res, signal: aborter.signal, ctx });
    if (result) sendJson(res, result.status ?? 200, result.body);
    else if (!res.headersSent) throw new Error('Route handler sent no response');
  }

  function sendError(err, req, res) {
    const known = err instanceof AppError;
    // Path only: query strings and bodies may hold private data.
    if (!known && !res.destroyed) console.error(`${req.method} ${req.url.split('?')[0]} failed:`, err);
    // Too late for an error body: cut the connection so the client sees a truncated response.
    if (res.headersSent) return res.writableEnded || res.destroy();
    const status = known ? err.status : 500;
    const type = ERROR_TYPES[status] ?? (status >= 500 ? 'api_error' : 'invalid_request_error');
    const code = known ? err.code : 'internal_error';
    sendJson(res, status, { error: { code, message: known ? err.message : 'Internal server error', type } });
  }

  // Never rejects, so it can be passed straight to http.createServer.
  return async (req, res) => {
    for (const [name, value] of Object.entries(HEADERS)) res.setHeader(name, value);
    try {
      await dispatch(req, res);
    } catch (err) {
      sendError(err, req, res);
    }
  };
}
