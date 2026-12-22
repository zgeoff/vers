import { expect, test } from 'bun:test';
import { ActivityFailureAction } from '@vers/idle-core';
import { PENDING_STOP_INTENT_KEY, PREFERENCES_STORE_NAME } from './constants';
import { readFailureActionCache } from './read-failure-action-cache';
import { readPendingStopIntents } from './read-pending-stop-intents';
import { resolveCheckpointQueueDB } from './resolve-checkpoint-queue-db';
import { writeFailureActionCache } from './write-failure-action-cache';
import { writePendingStopIntent } from './write-pending-stop-intent';

test('it returns nothing when no stop is held', async () => {
  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([]);
});

test('it returns the held intent', async () => {
  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([{ activityID: 'activity_1', avatarID: 'avatar_1' }]);
});

test('it coexists with the failure-action cache in the shared preferences store', async () => {
  await writeFailureActionCache({
    avatarID: 'avatar_1',
    dirty: false,
    failureAction: ActivityFailureAction.Retry,
  });

  await writePendingStopIntent({ activityID: 'activity_1', avatarID: 'avatar_1' });

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([
    {
      activityID: 'activity_1',
      avatarID: 'avatar_1',
    },
  ]);

  const cached = await readFailureActionCache();

  expect(cached).toStrictEqual({
    avatarID: 'avatar_1',
    dirty: false,
    failureAction: ActivityFailureAction.Retry,
  });
});

test('it returns the one stop an older build left', async () => {
  const db = await resolveCheckpointQueueDB();

  await db.put(
    PREFERENCES_STORE_NAME,
    { activityID: 'activity_1', avatarID: 'avatar_1' },
    PENDING_STOP_INTENT_KEY,
  );

  const intents = await readPendingStopIntents();

  expect(intents).toStrictEqual([{ activityID: 'activity_1', avatarID: 'avatar_1' }]);
});
