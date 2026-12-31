import { expect, test } from 'bun:test';
import { isOwnRequest } from './is-own-request';

test.each([
  ['a visit', { host: '127.0.0.1:43170' }, true],
  [
    'a visit from a link on another site',
    { host: '127.0.0.1:43170', 'sec-fetch-site': 'cross-site' },
    true,
  ],
  ['a visit under another name for this computer', { host: 'evil.example:43170' }, false],
])('it answers %s with %p as %p', (_name, headers, isOwn) => {
  const request = new Request('http://127.0.0.1:43170/', { headers });

  expect(isOwnRequest(request, '127.0.0.1:43170')).toBe(isOwn);
});

test.each([
  ['the page', { host: '127.0.0.1:43170', 'sec-fetch-site': 'same-origin' }, true],
  ['another site', { host: '127.0.0.1:43170', 'sec-fetch-site': 'cross-site' }, false],
  [
    'another port on this computer',
    { host: '127.0.0.1:43170', 'sec-fetch-site': 'same-site' },
    false,
  ],
  ['a program that does not say', { host: '127.0.0.1:43170' }, false],
  [
    'another name for this computer',
    { host: 'evil.example:43170', 'sec-fetch-site': 'same-origin' },
    false,
  ],
])('it answers a call from %s with %p as %p', (_name, headers, isOwn) => {
  const request = new Request('http://127.0.0.1:43170/rpc/draft/list', {
    method: 'POST',
    headers,
  });

  expect(isOwnRequest(request, '127.0.0.1:43170')).toBe(isOwn);
});

test('it refuses a post to the page itself', () => {
  const request = new Request('http://127.0.0.1:43170/', {
    method: 'POST',
    headers: { host: '127.0.0.1:43170' },
  });

  expect(isOwnRequest(request, '127.0.0.1:43170')).toBe(false);
});
