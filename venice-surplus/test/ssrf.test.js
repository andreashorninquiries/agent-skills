import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeUrl, isPublicAddress } from '../src/lib/ssrf.js';

const resolvesTo = (...ips) => async () => ips.map((address) => ({ address }));
const noLookup = async () => assert.fail('lookup must not be called');
const rejects = (url, opts, code = 'unsafe_url') =>
  assert.rejects(assertSafeUrl(url, opts), (err) => err.status === 400 && err.code === code, `should reject ${url}`);

test('accepts public hosts and literals and returns the parsed URL', async () => {
  const url = await assertSafeUrl('https://api.example.com/v1', { lookup: resolvesTo('8.8.8.8', '2606:4700::1111') });
  assert.equal(url.href, 'https://api.example.com/v1');
  await assertSafeUrl('https://1.1.1.1/', { lookup: noLookup });
  await assertSafeUrl('https://[2606:4700::1111]:8443/', { lookup: noLookup });
});

test('rejects invalid URLs, other schemes and credentials', async () => {
  for (const url of ['', 'nope', null, undefined, 'http://example.com', 'file:///etc/passwd', 'ftp://example.com',
    'https://user@example.com', 'https://user:pw@example.com', 'https://:pw@example.com']) {
    await rejects(url, { lookup: resolvesTo('8.8.8.8') });
  }
});

test('rejects non-public literals in every spelling, without DNS', async () => {
  for (const host of ['127.0.0.1', '127.1', '2130706433', '0x7f000001', '0177.0.0.1', '127.0.0.1.', '0.0.0.0',
    '10.1.2.3', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.100.100.200', '168.63.129.16',
    '224.0.0.1', '255.255.255.255', '[::]', '[::1]', '[fd00:ec2::254]', '[fe80::1]', '[ff02::1]',
    '[::ffff:127.0.0.1]', '[::ffff:a9fe:a9fe]', '[::127.0.0.1]', '[64:ff9b::7f00:1]', '[2002:7f00:1::]', '[2001::1]']) {
    await rejects(`https://${host}/`, { lookup: noLookup });
  }
});

test('rejects local names without DNS', async () => {
  for (const host of ['localhost', 'LOCALHOST.', 'a.localhost', 'printer.local', 'metadata.google.internal']) {
    await rejects(`https://${host}/`, { lookup: noLookup });
  }
});

test('rejects a host when any resolved address is not public', async () => {
  await rejects('https://evil.example/', { lookup: resolvesTo('10.0.0.1') });
  await rejects('https://evil.example/', { lookup: resolvesTo('8.8.8.8', '::1') });
  await rejects('https://evil.example/', { lookup: resolvesTo('::ffff:10.0.0.1') });
});

test('resolves again on every call', async () => {
  const answers = ['8.8.8.8', '127.0.0.1'];
  const lookup = async () => [{ address: answers.shift() }];
  await assertSafeUrl('https://rebind.example/', { lookup });
  await rejects('https://rebind.example/', { lookup });
});

test('reports resolution failure separately and without detail', async () => {
  await rejects('https://gone.example/', { lookup: resolvesTo() }, 'unresolvable_host');
  await rejects('https://gone.example/', { lookup: async () => { throw new Error('ENOTFOUND'); } }, 'unresolvable_host');
});

test('allowPrivate permits local http but not credentials or other schemes', async () => {
  const opts = { allowPrivate: true, lookup: noLookup };
  await assertSafeUrl('http://127.0.0.1:9000/v1', opts);
  await assertSafeUrl('https://localhost/', opts);
  await rejects('http://u:p@127.0.0.1/', opts);
  await rejects('file:///etc/passwd', opts);
});

test('isPublicAddress honours range edges and fails closed', () => {
  for (const ip of ['172.15.255.255', '172.32.0.0', '100.63.255.255', '100.128.0.0', '11.0.0.0', '223.255.255.255',
    '2001:4860:4860::8888']) assert.equal(isPublicAddress(ip), true, ip);
  for (const ip of ['172.16.0.0', '100.127.255.255', '198.19.255.255', '2001:db8::1', '3fff::1',
    '2606:4700::1%eth0', 'garbage', '', undefined]) assert.equal(isPublicAddress(ip), false, String(ip));
});
