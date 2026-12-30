import { expect, test } from 'bun:test';
import { entrySchema } from './entry-schema';

function setupTest() {
  const hash = '0'.repeat(64);

  const entry = {
    id: hash,
    avatarID: 'ada',
    historyID: 'history',
    previousID: 'history',
    version: 1,
    kind: 'open-stage',
    role: 'opens' as const,
    body: { nodeID: '0_0' },
    facts: [{ id: 'revealed-node:0_0', hash }],
    playedMs: 7_200_001,
    result: hash,
    stated: { core: { xp: 0 }, pay: null, puts: [{ key: { id: '0_0' }, value: null }] },
    deviceAtMs: 1,
  };

  return { entry, hash };
}

test('it accepts an entry longer than any stage, because the game answers for its time', () => {
  const ctx = setupTest();

  expect(entrySchema.parse(ctx.entry)).toStrictEqual(ctx.entry);
});

test('it refuses a field that the entry has no place for', () => {
  const ctx = setupTest();
  const result = entrySchema.safeParse({ ...ctx.entry, paid: true });

  expect(result.error?.issues).toMatchObject([{ code: 'unrecognized_keys', keys: ['paid'] }]);
});

test('it refuses an ID that is not a hash', () => {
  const ctx = setupTest();
  const result = entrySchema.safeParse({ ...ctx.entry, id: ctx.hash.slice(1) });

  expect(result.error?.issues).toMatchObject([{ code: 'invalid_format', path: ['id'] }]);
});
