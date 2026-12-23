import { expect, test } from 'bun:test';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { readLastPlayed } from './read-last-played';
import { removeLastPlayed } from './remove-last-played';
import { writeQueuedCheckpoint } from './write-queued-checkpoint';

test('it removes the record of the fight it names', async () => {
  await writeQueuedCheckpoint('act_played', createMockCheckpointBatchEntry(), undefined, 9000);
  await removeLastPlayed('act_played');

  await expect(readLastPlayed()).resolves.toBeUndefined();
});

test('it keeps the record of another fight', async () => {
  const entry = createMockCheckpointBatchEntry({ version: 2 });

  await writeQueuedCheckpoint('act_played', entry, undefined, 9000);
  await removeLastPlayed('act_other');

  await expect(readLastPlayed()).resolves.toStrictEqual({
    activityID: 'act_played',
    playedAtMs: 9000,
    version: 2,
  });
});
