import { expect, test } from 'bun:test';
import { parseHostTarget } from './parse-host-target';

test('it marks the local web server as a loopback target', () => {
  expect(parseHostTarget('--origin', 'http://localhost:4000')).toStrictEqual({
    host: 'localhost:4000',
    isLoopback: true,
    protocol: 'http:',
  });
});

test('it marks a numeric loopback address as a loopback target', () => {
  expect(parseHostTarget('--origin', 'http://127.0.0.1:32999')).toStrictEqual({
    host: '127.0.0.1:32999',
    isLoopback: true,
    protocol: 'http:',
  });
});

test('it marks a public web origin as a non-loopback target', () => {
  expect(parseHostTarget('--origin', 'https://preview.example.dev')).toStrictEqual({
    host: 'preview.example.dev',
    isLoopback: false,
    protocol: 'https:',
  });
});

test('it names the input it rejects when the value is not a URL', () => {
  expect(() => parseHostTarget('--origin', 'not a url')).toThrowWithMessage(
    Error,
    /--origin is not a valid URL/u,
  );
});
