import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';
import { setActiveAvatar } from '../state/set-active-avatar';
import { usePlayStore } from '../state/use-play-store';

test('it tells of one session, whichever avatars the page plays', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/codex' });

  await waitFor(() => {
    expect(game.events).toHaveLength(1);
  });

  setActiveAvatar('rowan');

  await waitFor(() => {
    expect(usePlayStore.getState().choice).toBe('chosen');
  });

  expect(game.events).toStrictEqual([{ name: 'session_started', properties: {} }]);
});

test('it watches the device before the player has an avatar, and names none', async () => {
  const stub = createStubDevice(buildMockAvatar(), { listAvatars: () => Promise.resolve([]) });
  const watch = mock(stub.device.watch);

  openGame({ device: { ...stub.device, watch }, path: '/codex', avatarID: null });

  await waitFor(() => {
    expect(usePlayStore.getState().status).not.toBeNull();
  });

  expect(watch.mock.calls.map(([input]) => input)).toStrictEqual([{ avatarID: null }]);
});

test('it tells of no session while another tab plays', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'other-tab-plays' }),
  });

  const game = openGame({ device: stub.device, path: '/codex' });

  await waitFor(() => {
    expect(usePlayStore.getState().choice).toBe('other-tab-plays');
  });

  expect(game.events).toStrictEqual([]);
});

test('it tells of each fight that the device says was started or won', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/codex' });

  await waitFor(() => {
    expect(game.events).toHaveLength(1);
  });

  stub.send({ kind: 'fight-started', openID: 'open-1', nodeID: '0_0' });
  stub.send(buildMockFrame({ end: 'won', closeID: 'close-1' }));
  stub.send({ kind: 'fight-won', openID: 'open-1' });

  await waitFor(() => {
    expect(game.events).toStrictEqual([
      { name: 'session_started', properties: {} },
      { name: 'activity_started', properties: { activityID: 'open-1', nodeID: '0_0' } },
      { name: 'activity_completed', properties: { activityID: 'open-1' } },
    ]);
  });
});
