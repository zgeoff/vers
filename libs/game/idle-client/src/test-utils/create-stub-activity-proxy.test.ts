import { expect, test } from 'bun:test';
import { createViewer } from '@vers/mock-services';
import * as db from '@vers/mock-services/db';
import { network } from '../mocks/network';
import { createActivityServiceClient } from '../submission/create-activity-service-client';
import { createStubActivityProxy } from './create-stub-activity-proxy';

test('it answers the proxy path as the given user', async () => {
  const viewer = await createViewer();
  const activity = await db.activityCollection.create({ avatarID: viewer.avatar.id });

  network.use(createStubActivityProxy(viewer.user.id));

  const client = createActivityServiceClient({
    onExchangeFailed: () => {},
    onSessionSuperseded: () => {},
  });

  await expect(client.getCurrentActivity({ avatarID: viewer.avatar.id })).resolves.toMatchObject({
    id: activity.id,
  });
});

test("it hides another user's avatar from the given user", async () => {
  const viewer = await createViewer();
  const other = await createViewer();

  await db.activityCollection.create({ avatarID: other.avatar.id });

  network.use(createStubActivityProxy(viewer.user.id));

  const client = createActivityServiceClient({
    onExchangeFailed: () => {},
    onSessionSuperseded: () => {},
  });

  await expect(client.getCurrentActivity({ avatarID: other.avatar.id })).resolves.toBeNull();
});
