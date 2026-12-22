import { expect, test } from 'bun:test';
import { createMockActivityData } from '@vers/contract-activity/test-utils';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { readActivityStart } from './read-activity-start';
import { readQueuedCheckpoints } from './read-queued-checkpoints';
import { removeConfirmedCheckpoints } from './remove-confirmed-checkpoints';
import { writeActivityStart } from './write-activity-start';
import { writeQueuedCheckpoint } from './write-queued-checkpoint';

test('it deletes queued checkpoints at or below the confirmed head', async () => {
  const activityID = 'remove-confirmed-checkpoints-trims';

  await writeQueuedCheckpoint(activityID, createMockCheckpointBatchEntry({ version: 1 }));
  await writeQueuedCheckpoint(activityID, createMockCheckpointBatchEntry({ version: 2 }));
  await writeQueuedCheckpoint(activityID, createMockCheckpointBatchEntry({ version: 3 }));
  await removeConfirmedCheckpoints(activityID, 2);

  const stored = await readQueuedCheckpoints(activityID);

  expect(stored.map((entry) => entry.version)).toStrictEqual([3]);
});

test('it deletes nothing when the confirmed head is zero', async () => {
  const activityID = 'remove-confirmed-checkpoints-zero-head';

  await writeQueuedCheckpoint(activityID, createMockCheckpointBatchEntry({ version: 1 }));
  await removeConfirmedCheckpoints(activityID, 0);

  const stored = await readQueuedCheckpoints(activityID);

  expect(stored.map((entry) => entry.version)).toStrictEqual([1]);
});

test('it leaves other activities queues untouched', async () => {
  const otherActivityID = 'remove-confirmed-checkpoints-other';

  await writeQueuedCheckpoint(otherActivityID, createMockCheckpointBatchEntry({ version: 1 }));

  const activityID = 'remove-confirmed-checkpoints-scoped';

  await writeQueuedCheckpoint(activityID, createMockCheckpointBatchEntry({ version: 1 }));
  await removeConfirmedCheckpoints(activityID, 1);

  const otherStored = await readQueuedCheckpoints(otherActivityID);

  expect(otherStored.map((entry) => entry.version)).toStrictEqual([1]);
});

test('it deletes a waiting start once the server holds a checkpoint of it', async () => {
  const start = createMockActivityData({ id: 'act_confirmed_start' });

  await writeActivityStart(start);
  await writeQueuedCheckpoint(start.id, createMockCheckpointBatchEntry({ version: 1 }));
  await removeConfirmedCheckpoints(start.id, 1);

  const waiting = await readActivityStart(start.id);

  expect(waiting).toBeUndefined();
});

test('it keeps a waiting start that the server holds no checkpoint of', async () => {
  const start = createMockActivityData({ id: 'act_unconfirmed_start' });

  await writeActivityStart(start);
  await removeConfirmedCheckpoints(start.id, 0);

  const waiting = await readActivityStart(start.id);

  expect(waiting).toStrictEqual(start);
});
