// Shared browser helpers: API client, session key, money formatting and DOM building.

const KEY_ITEM = 'spare_api_key';
const MICRO = 1_000_000;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Fired after sign-in, sign-out and every successful write, so the header balance can refresh.
const announceChange = () => globalThis.dispatchEvent?.(new Event('spare:changed'));

// The key lives in sessionStorage: it is gone when the tab closes.
export const getKey = () => sessionStorage.getItem(KEY_ITEM);
export function setKey(key) {
  if (key) sessionStorage.setItem(KEY_ITEM, key);
  else sessionStorage.removeItem(KEY_ITEM);
  announceChange();
}

export async function api(method, path, body) {
  const headers = {};
  const key = getKey();
  if (key) headers.authorization = `Bearer ${key}`;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let res;
  let text;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    text = await res.text();
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the server. Check that it is running, then try again.');
  }

  let data = null;
  try {
    if (text) data = JSON.parse(text);
  } catch {
    throw new ApiError(res.status, 'bad_response', `The server sent an unreadable response (${res.status}).`);
  }
  if (!res.ok) {
    const { code = 'request_failed', message = `Request failed (${res.status}).` } = data?.error ?? {};
    throw new ApiError(res.status, code, message);
  }
  if (method !== 'GET') announceChange();
  return data;
}

// Exact to the micro-dollar: 2 decimals, or up to 6 when the amount needs them.
export function usd(uusd) {
  if (!Number.isFinite(uusd)) return '–';
  const n = Math.abs(Math.round(uusd));
  const dollars = Math.floor(n / MICRO).toLocaleString('en-US');
  const cents = String(n % MICRO).padStart(6, '0').replace(/0{1,4}$/, '');
  return `${uusd < 0 && n ? '-' : ''}$${dollars}.${cents}`;
}

// Dollar text to integer micro-USD, without floating point. Commas must be thousands separators,
// so a decimal comma such as 0,250 is refused.
export function parseUsd(text) {
  const match = /^\$?(\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,6}))?$/.exec(String(text).trim());
  const uusd = match ? Number(match[1].replaceAll(',', '')) * MICRO + Number((match[2] ?? '').padEnd(6, '0')) : NaN;
  if (!Number.isSafeInteger(uusd)) throw new Error('Enter a dollar amount such as 25 or 0.50.');
  return uusd;
}

// Set as properties, after children exist, so that <select value> works.
const PROPERTIES = new Set(['value', 'checked', 'selected', 'indeterminate']);

// Builds an element. Strings always become text nodes, never HTML.
// attrs: class, dataset, style (object, applied through CSSOM so the CSP allows it), onClick-style listeners, attributes.
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  const properties = [];
  for (const [name, value] of Object.entries(attrs ?? {})) {
    if (/^on/i.test(name)) {
      if (typeof value === 'function') el.addEventListener(name.slice(2).toLowerCase(), value);
      else if (value) throw new TypeError(`${name} must be a function`);
    } else if (value === null || value === undefined) continue;
    else if (PROPERTIES.has(name)) properties.push([name, value]);
    else if (name === 'dataset') Object.assign(el.dataset, value);
    else if (name === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (name === 'className') el.setAttribute('class', value);
    else if (name === 'htmlFor') el.setAttribute('for', value);
    else if (name.startsWith('aria-')) el.setAttribute(name, String(value));
    else if (value !== false) el.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  for (const [name, value] of properties) el[name] = value;
  return el;
}
