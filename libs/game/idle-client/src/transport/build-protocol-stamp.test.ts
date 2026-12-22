import { expect, test } from 'bun:test';
import { buildProtocolStamp } from './build-protocol-stamp';

test('it derives one 64-hex stamp from the wire contract', () => {
  expect(buildProtocolStamp()).toMatch(/^[0-9a-f]{64}$/u);
});

test('it derives the stamp of the current wire contract', () => {
  expect(buildProtocolStamp()).toMatchInlineSnapshot(
    `"f230cbefd221eed513475092628106535bff8cd32285f83b64b9155b3043cc12"`,
  );
});

test('it derives the same stamp on every call', () => {
  expect(buildProtocolStamp()).toBe(buildProtocolStamp());
});
