import { expect, test } from 'bun:test';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { readLastPlayed } from './read-last-played';
import { readPendingStopIntents } from './read-pending-stop-intents';
import { writePendingStopIntent } from './write-pending-stop-intent';
import { writeQueuedCheckpoint } from './write-queued-checkpoint';

test('it holds each stop once, oldest first', async () => {
  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });
  await writePendingStopIntent({ activityID: 'activity_2', avatarID: 'avatar_1' });
  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    { activityID: 'activity_1', avatarID: 'avatar_1' },
    { activityID: 'activity_2', avatarID: 'avatar_1' },
  ]);
});

test('it forgets that the stopped fight was the last one played', async () => {
  const ending = createMockCheckpointBatchEntry({ payload: { type: 'completed' } });

  await writeQueuedCheckpoint('activity_1', ending, undefined, 9000);
  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  await expect(readLastPlayed()).resolves.toBeUndefined();
});

test('it remembers the last play of a fight other than the stopped one', async () => {
  const entry = createMockCheckpointBatchEntry({ payload: { type: 'progress' }, version: 2 });

  await writeQueuedCheckpoint('activity_2', entry, undefined, 9000);
  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  await expect(readLastPlayed()).resolves.toStrictEqual({
    activityID: 'activity_2',
    playedAtMs: 9000,
    version: 2,
  });
});
