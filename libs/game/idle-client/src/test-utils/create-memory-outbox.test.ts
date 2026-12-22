import { expect, test } from 'bun:test';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import { createMemoryOutbox } from './create-memory-outbox';
import { createMockCheckpointBatchEntry } from './factories/create-mock-checkpoint-batch-entry';

test.each([
  ['memory', createMemoryOutbox],
  ['IndexedDB', createIndexedDBOutbox],
])('it reads the checkpoints of the %s outbox by version after a rewrite', async (_, create) => {
  const outbox = create();
  const first = createMockCheckpointBatchEntry({ version: 1 });
  const second = createMockCheckpointBatchEntry({ version: 2 });

  await outbox.writeQueuedCheckpoint('act_1', first);
  await outbox.writeQueuedCheckpoint('act_1', second);
  await outbox.writeQueuedCheckpoint('act_1', first);

  await expect(outbox.readQueuedCheckpoints('act_1')).resolves.toStrictEqual([
    { ...first, activityID: 'act_1' },
    { ...second, activityID: 'act_1' },
  ]);
});

test.each([
  ['memory', createMemoryOutbox],
  ['IndexedDB', createIndexedDBOutbox],
])('it reads the fights of the %s outbox in code-point order', async (_, create) => {
  const outbox = create();

  await outbox.writeQueuedCheckpoint('act_a', createMockCheckpointBatchEntry());
  await outbox.writeQueuedCheckpoint('act_B', createMockCheckpointBatchEntry());

  const queued = await outbox.readAllQueuedCheckpoints();

  expect(queued.map((row) => row.activityID)).toStrictEqual(['act_B', 'act_a']);
});
