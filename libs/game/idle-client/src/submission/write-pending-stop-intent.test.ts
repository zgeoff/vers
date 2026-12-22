import { expect, test } from 'bun:test';
import { readPendingStopIntents } from './read-pending-stop-intents';
import { writePendingStopIntent } from './write-pending-stop-intent';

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
