import { expect, test } from 'bun:test';
import { buildChain } from './fixtures/build-chain';
import { isEntryIntact } from './index';

test.each([
  buildChain().opening,
  buildChain().closing,
  { ...buildChain().opening, deviceAtMs: 99 },
])('it accepts the recorded entry and any valid evidence time (%#)', (entry) => {
  expect(isEntryIntact(entry)).toBe(true);
});

test.each([
  ['id', { id: buildChain().closing.id }],
  ['avatar', { avatarID: 'avatar2' }],
  ['history', { historyID: 'history2' }],
  ['previous entry', { previousID: buildChain().closing.id }],
  ['version', { version: 8 }],
  ['kind', { kind: 'other' }],
  ['role', { role: 'other' }],
  ['body', { body: null }],
  [
    'fact ID',
    {
      facts: [
        { ...buildChain().opening.facts[0], id: 'revealed-node:0_1' },
        buildChain().opening.facts[1],
      ],
    },
  ],
  [
    'fact hash',
    {
      facts: [
        { ...buildChain().opening.facts[0], hash: buildChain().closing.id },
        buildChain().opening.facts[1],
      ],
    },
  ],
  ['fact order', { facts: [buildChain().opening.facts[1], buildChain().opening.facts[0]] }],
  ['result', { result: buildChain().closing.result }],
  ['claimed time', { playedMs: 1 }],
  ['core', { stated: { ...buildChain().opening.stated, core: buildChain().closing.stated.core } }],
  [
    'put value',
    {
      stated: {
        ...buildChain().opening.stated,
        puts: [
          { ...buildChain().opening.stated.puts[0], value: null },
          buildChain().opening.stated.puts[1],
        ],
      },
    },
  ],
  [
    'put key',
    {
      stated: {
        ...buildChain().opening.stated,
        puts: [
          { ...buildChain().opening.stated.puts[0], key: 'a' },
          buildChain().opening.stated.puts[1],
        ],
      },
    },
  ],
  [
    'put order',
    {
      stated: {
        ...buildChain().opening.stated,
        puts: [buildChain().opening.stated.puts[1], buildChain().opening.stated.puts[0]],
      },
    },
  ],
  ['pay', { stated: { ...buildChain().opening.stated, pay: buildChain().closing.stated.pay } }],
  ['extra field', { extra: 0 }],
  ['missing evidence', { deviceAtMs: undefined }],
  ['invalid evidence', { deviceAtMs: 1.5 }],
  ['invalid fact list', { facts: null }],
  ['invalid state', { stated: null }],
  ['invalid body', { body: NaN }],
  ['duplicate fact', { facts: [buildChain().opening.facts[0], buildChain().opening.facts[0]] }],
] as const)('it refuses a change to %s', (_, change) => {
  expect(Reflect.apply(isEntryIntact, undefined, [{ ...buildChain().opening, ...change }])).toBe(
    false,
  );
});
