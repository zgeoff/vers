import { expect, test } from 'bun:test';
import { buildChain } from './fixtures/build-chain';
import { buildEntry } from './index';

test('it orders facts and puts without changing the draft', () => {
  const opening = buildChain().opening;
  const facts = Object.freeze([opening.facts[1], opening.facts[0]]);
  const puts = Object.freeze([opening.stated.puts[1], opening.stated.puts[0]]);
  const draft = { ...opening, facts, stated: { ...opening.stated, puts } };

  expect(buildEntry(draft)).toStrictEqual(opening);
});

test('it links the closing entry to the opening entry and keeps the last step in the body', () => {
  const { id: _id, result: _result, ...draft } = buildChain().closing;

  expect(buildEntry(draft)).toStrictEqual(buildChain().closing);
});

test('it keeps the entry ID independent of when the device recorded play', () => {
  const opening = buildChain().opening;

  expect(buildEntry({ ...opening, deviceAtMs: 0 })).toStrictEqual({ ...opening, deviceAtMs: 0 });
});

test('it rejects duplicate fact IDs even when the hashes differ', () => {
  const opening = buildChain().opening;

  expect(() =>
    buildEntry({
      ...opening,
      facts: [...opening.facts, { ...opening.facts[0], hash: opening.facts[1].hash }],
    }),
  ).toThrow();
});

test('it rejects duplicate puts even when the second key has a different field order', () => {
  const opening = buildChain().opening;
  const puts = [...opening.stated.puts, { key: { id: '0_0', kind: 'node' }, value: null }];

  expect(() => buildEntry({ ...opening, stated: { ...opening.stated, puts } })).toThrow();
});

test('it accepts exactly 32 KiB of canonical UTF-8 including stated', () => {
  const opening = buildChain().opening;
  const draft = { ...opening, body: '🌍'.repeat(8004) };

  expect(buildEntry(draft)).toStrictEqual({
    ...draft,
    id: expect.stringMatching(/^[a-f0-9]{64}$/u),
  });
});

test('it rejects a single byte over 32 KiB', () => {
  const opening = buildChain().opening;

  expect(() => buildEntry({ ...opening, body: `${'🌍'.repeat(8004)}a` })).toThrow();
});

test.each([-1, 0.1, Number.MAX_SAFE_INTEGER + 1])(
  'it refuses invalid played time (%p)',
  (playedMs) => {
    const opening = buildChain().opening;

    expect(() => buildEntry({ ...opening, playedMs })).toThrow();
  },
);
