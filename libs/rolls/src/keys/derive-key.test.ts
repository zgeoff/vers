import { expect, test } from 'bun:test';
import { bytesToHex } from '@noble/hashes/utils.js';
import { deriveCraftKey, deriveNodeKey, deriveStageKey } from '../index';
import { deriveLootKey } from './derive-loot-key';

test('#deriveLootKey reproduces the intermediate avatar key', () => {
  const key = deriveLootKey(new Uint8Array(32).fill(1), 'avatar1');

  expect(bytesToHex(key)).toBe('d98f8b8f9c4c786d4a630b34d7ec080326c80880eba83a3899d6b1460932c514');
});

test('#deriveNodeKey derives from the root directly', () => {
  const key = deriveNodeKey(new Uint8Array(32).fill(1), 'avatar1', '0_0');

  expect(bytesToHex(key)).toBe('a9c7af0d7cacbbdffe5132e9ec142905e78fe830837f8610abf020dd3341429d');
});

test('#deriveStageKey names the closing entry under the avatar key', () => {
  const key = deriveStageKey(new Uint8Array(32).fill(1), 'avatar1', 'a'.repeat(64));

  expect(bytesToHex(key)).toBe('971bc4cfd811f0f2ffa41c3297743cd98e5c8e9ce1fae8405bf257f298a82d43');
});

test('#deriveCraftKey names the burnt sword under the crafter’s key', () => {
  const key = deriveCraftKey(
    new Uint8Array(32).fill(1),
    'avatar1',
    `${'a'.repeat(64)}:0:rusty-sword`,
  );

  expect(bytesToHex(key)).toBe('887917aafab90e6f0a92fb2208ac47144f0196f9de3207efd908be5416ba4830');
});

test.each(['', 'a|b', 'a:b', 'c/d', '\uD800'])(
  '#deriveNodeKey rejects an invalid avatar ID (%p)',
  (avatarID) => {
    expect(() => deriveNodeKey(new Uint8Array(32), avatarID, '0_0')).toThrow();
  },
);

test('#deriveStageKey rejects an invalid closing entry ID', () => {
  expect(() => deriveStageKey(new Uint8Array(32), 'avatar1', 'abc')).toThrow();
});

test('#deriveCraftKey rejects a noncanonical dropped item ID', () => {
  expect(() =>
    deriveCraftKey(new Uint8Array(32), 'avatar1', `${'a'.repeat(64)}:01:sword`),
  ).toThrow();
});

test('#deriveStageKey rejects a short root', () => {
  expect(() => deriveStageKey(new Uint8Array(31), 'avatar1', 'a'.repeat(64))).toThrow();
});
