import { expect, onTestFinished, test } from 'bun:test';
import { createMemoryPlayStore } from '@vers/device';
import { rejectStartSave } from './reject-start-save';

async function setupTest() {
  const store = createMemoryPlayStore();

  const identity = {
    accountID: 'owner',
    historyID: 'h',
    historyAfterID: null,
    mapSeed: 1,
    way: 'trade',
  } as const;

  const play = {
    core: null,
    lastLinkID: null,
    tipEntryID: null,
    openStage: null,
    playedUntilMs: 10,
    plan: null,
  };

  await store.writeSignIn({
    accountID: 'owner',
    signInNumber: 1,
    nowMs: 10,
    timeLeftMs: null,
    bases: ['a', 'b'].map((avatarID) => ({
      identity: { ...identity, avatarID, historyID: avatarID, name: avatarID },
      play,
      sent: { lastStoredID: null, planNumber: 0, newsAtMs: 10, news: null, endedBy: null },
      steps: [],
      records: [],
      notices: [],
    })),
    kept: [],
    notices: [],
  });

  const writeStart = (avatarID: string) =>
    store.writeLinks(
      { avatarID, historyID: avatarID, lastLinkID: null },
      {
        nowMs: 10,
        puts: [{ key: { kind: 'node', id: '0_0' }, value: { starts: 1 } }],
        play: {
          ...play,
          lastLinkID: 'start',
          tipEntryID: 'start',
          openStage: {
            entryID: 'start',
            version: {
              number: 1,
              contentVersion: 'one',
              fileHash: 'file',
              lowestAppNumber: 1,
              goodForMs: 1000,
            },
          },
        },
        links: [
          {
            kind: 'entry',
            entry: {
              id: 'start',
              avatarID,
              historyID: avatarID,
              previousID: '',
              version: 1,
              kind: 'start-stage',
              role: 'opens',
              body: null,
              facts: [],
              playedMs: 0,
              result: 'ok',
              deviceAtMs: 10,
              stated: { core: null, puts: [], pay: { figures: [] } },
            },
          },
        ],
      },
    );

  const readAll = async () => {
    const key = { kind: 'node', id: '0_0' } as const;

    const records = await store.readRecords('a', [key]);

    return {
      account: await store.readAccount('owner'),
      avatars: await store.readAvatars('owner'),
      links: await store.readUnsent('a'),
      record: records.read(key),
    };
  };

  return { writeStart, readAll };
}

test('it fails the save of a start once and keeps none of it', async () => {
  const ctx = await setupTest();
  const before = await ctx.readAll();

  let attempts = 0;

  const fault = rejectStartSave('a', () => {
    attempts += 1;
  });

  onTestFinished(() => {
    fault.mockRestore();
  });

  const result = await ctx.writeStart('a');
  const after = await ctx.readAll();

  expect({ result, attempts, after }).toStrictEqual({
    result: { kind: 'cannot-save' },
    attempts: 1,
    after: before,
  });
});

test('it saves the same start on the next try', async () => {
  const ctx = await setupTest();

  const fault = rejectStartSave('a', () => {});

  onTestFinished(() => {
    fault.mockRestore();
  });

  await ctx.writeStart('a');

  const retried = await ctx.writeStart('a');

  expect(retried).toStrictEqual({ kind: 'saved' });
});

test("it leaves another avatar's start alone", async () => {
  const ctx = await setupTest();

  const fault = rejectStartSave('a', () => {});

  onTestFinished(() => {
    fault.mockRestore();
  });

  const result = await ctx.writeStart('b');

  expect(result).toStrictEqual({ kind: 'saved' });
});
