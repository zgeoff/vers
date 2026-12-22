import { expect, test } from 'bun:test';
import { createMockCheckpointBatchEntry } from '../test-utils/factories/create-mock-checkpoint-batch-entry';
import { buildLastPlayed } from './build-last-played';

test('it names no ending for a checkpoint in the middle of a fight', () => {
  const entry = createMockCheckpointBatchEntry({ payload: { type: 'progress' }, version: 3 });

  expect(buildLastPlayed('act_played', entry, 9000)).toStrictEqual({
    activityID: 'act_played',
    playedAtMs: 9000,
    version: 3,
  });
});

test.each(['completed', 'failed'])('it names the ending of a %s fight', (type) => {
  const entry = createMockCheckpointBatchEntry({ payload: { type }, version: 5 });
  const lastPlayed: unknown = buildLastPlayed('act_played', entry, 9000);

  expect(lastPlayed).toStrictEqual({
    activityID: 'act_played',
    endedAs: type,
    playedAtMs: 9000,
    version: 5,
  });
});
