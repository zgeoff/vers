import { expect, test } from 'bun:test';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { buildFightRoll, buildRollStream, createRNG } from '../index';
import { buildCraftRoll } from './build-craft-roll';
import { buildDropRoll } from './build-drop-roll';
import { buildFightSeed } from './build-fight-seed';
import { buildNodeRoll } from './build-node-roll';
import { pickSeed } from './pick-seed';

test('#buildNodeRoll separates the seed from the big-endian contents roll', () => {
  const key = hexToBytes('a9c7af0d7cacbbdffe5132e9ec142905e78fe830837f8610abf020dd3341429d');

  expect(buildNodeRoll(key, 0, 0, 42)).toStrictEqual({
    seed: '5b40da921ee6a23a8edbed5f5039c6dd',
    contentsRoll: 361_955_488,
  });
});

test('#buildNodeRoll preserves signed coordinates and distinguishes their order', () => {
  const key = Uint8Array.from({ length: 32 }, (_, index) => index);

  expect(buildNodeRoll(key, -15, 123, 500)).toStrictEqual({
    seed: 'd9e20aece9782f78f6c3d451bae33e23',
    contentsRoll: 915_688_833,
  });
});

test('#pickSeed takes the second half when the first is all zero', () => {
  const digest = new Uint8Array(32).fill(1, 16);

  expect(pickSeed(digest)).toBe('01'.repeat(16));
});

test('#buildFightSeed names the first start and stage from zero', () => {
  expect(
    buildFightSeed('000102030405060708090a0b0c0d0e0f', {
      avatarID: 'avatar1',
      nodeID: '0_0',
      startNumber: 0,
      stageNumber: 0,
    }),
  ).toBe('6a4f12f57f350326fb569913988c2cfe');
});

test('#buildFightRoll starts the first enemy’s bleeding sequence', () => {
  expect(
    buildFightRoll('6a4f12f57f350326fb569913988c2cfe', {
      sourceID: 'group-0-enemy-0',
      skillID: 'weapon',
      effectID: 'bleeding',
      targetID: 'avatar-0',
      rollName: 'open',
    }),
  ).toBe('9999348599abc9b2ef958abe0d5e8597');
});

test.each([
  ['wolf-claw', 'acdfebceb25a4e39d950e614d90c5ce6fe867a3bb08624d20ea053063197a36d', [18, 23, 29]],
  ['rusty-sword', '5157b1965a4bc5cfb153868fc1fef97f845142cd30a35dcd8ab0823573b1a35a', [32, 17, 14]],
] as const)('#buildDropRoll reproduces the full digest and draws for %s', (name, digest, draws) => {
  const key = hexToBytes('971bc4cfd811f0f2ffa41c3297743cd98e5c8e9ce1fae8405bf257f298a82d43');
  const roll = buildDropRoll(key, 0, name);
  const stream = buildRollStream(roll);

  expect({
    digest: bytesToHex(roll),
    draws: Array.from({ length: 3 }, () => stream.rollRange(0, 99)),
  }).toStrictEqual({ digest, draws: [...draws] });
});

test('#buildFightRoll starts the recorded sequence through the public RNG', () => {
  const state = buildFightRoll('6a4f12f57f350326fb569913988c2cfe', {
    sourceID: 'group-0-enemy-0',
    skillID: 'weapon',
    effectID: 'bleeding',
    targetID: 'avatar-0',
    rollName: 'open',
  });

  const rng = createRNG(state);
  const draws = Array.from({ length: 3 }, () => rng.getInt(0, 999_999));

  expect({ draws, state: rng.getState() }).toStrictEqual({
    draws: [987_081, 689_603, 204_823],
    state: 'a37693742316cd3002013af540d57b19',
  });
});

test('#buildFightRoll rejects a delimiter in the source', () => {
  expect(() =>
    buildFightRoll('01'.repeat(16), {
      sourceID: 'avatar|1',
      skillID: 'none',
      effectID: 'effect',
      targetID: 'avatar-2',
      rollName: 'open',
    }),
  ).toThrow();
});

test('#buildFightSeed rejects a fractional start number', () => {
  expect(() =>
    buildFightSeed('01'.repeat(16), {
      avatarID: 'a',
      nodeID: '0_0',
      startNumber: 0.5,
      stageNumber: 0,
    }),
  ).toThrow();
});

test('#buildFightSeed rejects an uppercase node seed', () => {
  expect(() =>
    buildFightSeed('AB'.repeat(16), {
      avatarID: 'a',
      nodeID: '0_0',
      startNumber: 1,
      stageNumber: 0,
    }),
  ).toThrow();
});

test('#buildNodeRoll rejects a fractional map seed', () => {
  expect(() => buildNodeRoll(new Uint8Array(32), 0, 0, 0.5)).toThrow();
});

test('#buildCraftRoll rejects a short key', () => {
  expect(() => buildCraftRoll(new Uint8Array(16), 'crafting/sharpen')).toThrow();
});

test('#buildCraftRoll reproduces the full digest and draws for sharpening', () => {
  const key = hexToBytes('887917aafab90e6f0a92fb2208ac47144f0196f9de3207efd908be5416ba4830');
  const roll = buildCraftRoll(key, 'crafting/sharpen');
  const stream = buildRollStream(roll);

  expect({
    digest: bytesToHex(roll),
    draws: Array.from({ length: 3 }, () => stream.rollRange(0, 99)),
  }).toStrictEqual({
    digest: 'a21e05629d36decd552e05c4e3e66e276ff771c721ee6affd2cc074ec0383974',
    draws: [66, 54, 74],
  });
});

test.each(['name|other', '', '😄'])('#buildDropRoll refuses ambiguous names (%p)', (name) => {
  expect(() => buildDropRoll(new Uint8Array(32), 0, name)).toThrow();
});

test.each([-1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  '#buildDropRoll refuses invalid drop numbers (%p)',
  (number) => {
    expect(() => buildDropRoll(new Uint8Array(32), number, 'sword')).toThrow();
  },
);
