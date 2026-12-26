// Guards outbound requests to seller-supplied URLs.
//
// Call assertSafeUrl() immediately before EVERY upstream request, not only when an offer is saved, and fetch with
// redirect: 'manual' so that a redirect cannot bypass the check.
//
// Residual risk (DNS rebinding): fetch() resolves the hostname again after this check, so a hostile DNS server can
// answer with a public address here and a private one moments later. Re-checking before each call narrows the window
// but does not close it. HTTPS certificate checks limit the damage. Closing it fully needs a connection pinned to the
// checked address, or an egress firewall that blocks private ranges; use one before exposing this publicly.
import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { AppError } from './core.js';

const blocked4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['127.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16],
  ['100.64.0.0', 10], // carrier-grade NAT, includes Alibaba metadata 100.100.100.200
  ['169.254.0.0', 16], // link-local, includes cloud metadata 169.254.169.254
  ['168.63.129.16', 32], // Azure platform endpoint, on a public address
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4], // multicast, reserved, broadcast
]) blocked4.addSubnet(net, bits, 'ipv4');

// Only global unicast is allowed. That alone excludes ::, ::1, fc00::/7, fe80::/10, ff00::/8,
// IPv4-mapped ::ffff:0:0/96 and NAT64 64:ff9b::/96.
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
for (const [net, bits] of [
  ['2001::', 23], // protocol assignments, includes Teredo (embeds IPv4)
  ['2001:db8::', 32], ['3fff::', 20], // documentation
  ['2002::', 16], // 6to4 (embeds IPv4)
]) blocked6.addSubnet(net, bits, 'ipv6');

/** True only for addresses that are publicly routable. Anything unparseable is not public. */
export function isPublicAddress(address) {
  if (typeof address !== 'string' || address.includes('%')) return false;
  const family = isIP(address);
  if (family === 4) return !blocked4.check(address, 'ipv4');
  if (family === 6) return global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6');
  return false;
}

const LOCAL_NAME = /(^|\.)(localhost|local|internal)$/;
const unsafe = (message) => new AppError(400, 'unsafe_url', message);

/**
 * Resolves to the parsed URL, or throws AppError 400 `unsafe_url` / `unresolvable_host`.
 * allowPrivate (local development only) skips the address check and also permits plain http.
 * lookup has the shape of dns.promises.lookup: (hostname, { all: true }) => [{ address }].
 */
export async function assertSafeUrl(url, { allowPrivate = false, lookup = dnsLookup } = {}) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw unsafe('URL is not valid');
  }
  if (parsed.protocol !== 'https:' && !(allowPrivate && parsed.protocol === 'http:')) throw unsafe('URL must use https');
  if (parsed.username || parsed.password) throw unsafe('URL must not contain credentials');
  if (allowPrivate) return parsed;

  // The URL parser has already normalised forms such as 0x7f.1 and 2130706433 to dotted IPv4.
  const host = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (LOCAL_NAME.test(host)) throw unsafe('URL host is not publicly reachable');

  let addresses;
  if (isIP(host)) {
    addresses = [{ address: host }];
  } else {
    try {
      addresses = await lookup(host, { all: true });
    } catch {
      addresses = [];
    }
    if (!addresses?.length) throw new AppError(400, 'unresolvable_host', 'URL host could not be resolved');
  }
  // Every address must be public: the connection may use any of them.
  if (!addresses.every(({ address }) => isPublicAddress(address))) throw unsafe('URL host is not publicly reachable');
  return parsed;
}
