import { expect, mock, test } from 'bun:test';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import { setStartAsked } from '../../device/state/set-start-asked';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it starts a run on the node and takes the player to the fight, with no step back to the start', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  setStartAsked(true);

  await waitFor(() => {
    expect(startStage.mock.calls).toStrictEqual([
      [
        {
          avatarID: 'sage',
          run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
          leavesStageID: null,
        },
      ],
    ]);
  });

  stub.writeSave(buildMockFightingAvatar());

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/activity']);
  });
});

test('it starts a run again on the node that the player just left, and nothing on a step back to it', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.writeSave(buildMockAvatar());

  const start = await game.findByRole('link', { name: 'Click to start' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(startStage).toHaveBeenCalledTimes(1);
  });

  await userEvent.click(game.getByRole('link', { name: 'Explore' }));
  await game.findByRole('link', { name: 'Click to start' });

  game.goBack();

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore', '/explore']);
  });

  expect(startStage).toHaveBeenCalledTimes(1);
});

test('it starts nothing on a step back after the player left a start that waited for a catch-up', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.writeSave(buildMockAvatar());

  const start = await game.findByRole('link', { name: 'Click to start' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  const close = await game.findByRole('button', { name: 'Close' });

  await userEvent.click(close);

  await waitFor(() => {
    expect(game.queryByRole('dialog')).toBeNull();
  });

  await userEvent.click(start);
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));
  await game.findByRole('link', { name: 'Click to start' });

  stub.send({
    kind: 'status',
    status: { mustSignIn: false, mustUpdate: false, doing: { kind: 'idle' } },
  });

  game.goBack();

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore', '/explore']);
  });

  expect(startStage).not.toHaveBeenCalled();
});

test('it takes the player to a fight that goes on there already, and starts nothing', async () => {
  const startStage = mock(() => Promise.resolve({ kind: 'written' } as const));
  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await waitFor(() => {
    expect(game.readPath()).toBe('/activity');
  });

  expect(startStage).not.toHaveBeenCalled();
});

test('it shows the run to a player who comes back to its node, and keeps their choice after a defeat', async () => {
  const setAfterDefeat = mock((_: DeviceInputs['setAfterDefeat']) =>
    Promise.resolve({ kind: 'saved' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { setAfterDefeat });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));

  const start = await game.findByRole('link', { name: 'Click to start' });

  await userEvent.click(start);

  const retry = await game.findByLabelText('Auto-retry on failure');

  await userEvent.click(retry);

  expect(game.getByTestId('world-map-node-codex')).toBeInTheDocument();
  expect(game.readPath()).toBe('/explore/current');
  expect(setAfterDefeat.mock.calls).toStrictEqual([[{ afterDefeat: 'retry' }]]);
});

test('it says why a run cannot start, and tries again', async () => {
  const startStage = mock(() =>
    Promise.resolve({ kind: 'refused', reason: 'no-time-left' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  setStartAsked(true);

  const button = await game.findByTestId('start-activity-retry');

  await userEvent.click(button);

  const reason = await game.findByText('Progress is paused — reconnect to continue.');

  expect(reason).toBeInTheDocument();
  expect(startStage).toHaveBeenCalledTimes(2);
});

// 58
test('it says that a game too old for the newest rules has to update', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    startStage: () => Promise.resolve({ kind: 'refused', reason: 'update-needed' }),
  });

  const game = openGame({ device: stub.device, path: '/explore/current' });

  setStartAsked(true);

  const reason = await game.findByText(
    'This game needs newer rules. Connect, then reload to update it.',
  );

  expect(reason).toBeInTheDocument();
});

// 63
test('it says that another tab plays', async () => {
  const stub = createStubDevice(buildMockAvatar(), {
    chooseAvatar: () => Promise.resolve({ kind: 'refused', reason: 'other-tab-plays' }),
  });

  const game = openGame({ device: stub.device, path: '/explore/current' });

  const reason = await game.findByText('The game plays in another tab.');

  expect(reason).toBeInTheDocument();
});

// 70
test('it shows how the run ended while the player looked at its node', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));

  const start = await game.findByRole('link', { name: 'Click to start' });

  await userEvent.click(start);
  await game.findByLabelText('Auto-retry on failure');

  stub.send(buildMockFrame({ end: 'defeated', closeID: 'close' }));
  stub.writeSave(buildMockAvatar({ play: { tipEntryID: 'close' } }));

  const outcome = await game.findByRole('heading', { name: 'Your avatar fell' });

  expect(outcome).toBeInTheDocument();
});

test('it starts over a fight that came from the server, which only the core names', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const avatar = buildMockAvatar({
    play: {
      openStage: {
        entryID: 'open',
        version: {
          number: 1,
          fileHash: 'a'.repeat(64),
          contentVersion: '1',
          lowestAppNumber: 1,
          goodForMs: 1000,
        },
      },
      core: { shape: 2, xp: 0, playedMs: 0, openStage: { id: '1_0:0:0' } },
    },
  });

  const stub = createStubDevice(avatar, { startStage });

  openGame({ device: stub.device, path: '/explore/current' });
  setStartAsked(true);

  await waitFor(() => {
    expect(startStage.mock.calls).toStrictEqual([
      [
        {
          avatarID: 'sage',
          run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
          leavesStageID: '1_0:0:0',
        },
      ],
    ]);
  });
});

// 63
test('it starts nothing for the avatar that plays in another tab on the node that this tab had open', async () => {
  const startStage = mock(() => Promise.resolve({ kind: 'written' } as const));

  const playing = buildMockFightingAvatar({
    plan: {
      number: 1,
      afterDefeat: 'stop',
      repeats: { kind: 'start', activityID: 'map-fight', nodeID: '1_0' },
    },
  });

  const stub = createStubDevice(playing, {
    startStage,
    chooseAvatar: mock<DeviceLink['chooseAvatar']>(() =>
      Promise.resolve({ kind: 'chosen' }),
    ).mockResolvedValueOnce({ kind: 'refused', reason: 'another-avatar-is-playing' }),
  });

  const game = openGame({ device: stub.device, path: '/explore/current', avatarID: 'rowan' });

  await waitFor(() => {
    expect(game.chosen).toStrictEqual(['rowan', 'sage']);
  });

  await game.findByText(/This device: saved/u);

  expect(game.readPath()).toBe('/explore');
  expect(startStage).not.toHaveBeenCalled();
});
