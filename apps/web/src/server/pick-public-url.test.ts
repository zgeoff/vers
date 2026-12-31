import { expect, test } from 'bun:test';
import { pickPublicURL } from './pick-public-url';

test('it returns the configured address', () => {
  const url = pickPublicURL({ NODE_ENV: 'production', PUBLIC_URL: 'https://example.test' });

  expect(url).toBe('https://example.test');
});

test('it falls back to the local address in development', () => {
  expect(pickPublicURL({ NODE_ENV: 'development' })).toBe('http://localhost:3000');
});

test('it refuses to start in production without an address', () => {
  expect(() => pickPublicURL({ NODE_ENV: 'production' })).toThrowWithMessage(Error, /PUBLIC_URL/u);
});
