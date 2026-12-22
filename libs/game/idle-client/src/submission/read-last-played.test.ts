import { expect, test } from 'bun:test';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { readLastPlayed } from './read-last-played';
import { removeConfirmedCheckpoints } from './remove-confirmed-checkpoints';
import { writeMintedActivityStart } from './write-minted-activity-start';
import { writeQueuedCheckpoint } from './write-queued-checkpoint';

test('it reads nothing on a device that never played', async () => {
  await expect(readLastPlayed()).resolves.toBeUndefined();
});

test('it reads the last checkpoint played, after that checkpoint was delivered', async () => {
  const entry = createMockCheckpointBatchEntry({ version: 4 });

  await writeQueuedCheckpoint('act_played', entry, undefined, 12_000);
  await removeConfirmedCheckpoints('act_played', 4);

  await expect(readLastPlayed()).resolves.toStrictEqual({
    activityID: 'act_played',
    playedAtMs: 12_000,
    version: 4,
  });
});

test('it reads a start that has played nothing yet', async () => {
  const start = createMockActivityData({ createdAt: new Date(7000), id: 'act_minted' });

  await writeMintedActivityStart(start);

  await expect(readLastPlayed()).resolves.toStrictEqual({
    activityID: 'act_minted',
    playedAtMs: 7000,
    version: 0,
  });
});
