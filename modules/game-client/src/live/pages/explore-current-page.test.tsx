import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs, DeviceLink } from '@vers/device-contract';
import { usePlayStore } from '../../device/state/use-play-store';
import { setSelectedNode } from '../../map';
import { createMockWorldMapNode } from '../../map/test-utils';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

test('it starts a run on the node and takes the player to the fight, and a step back shows what it gives', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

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
    expect(game.visited).toStrictEqual(['/explore', '/explore/current', '/activity']);
  });

  act(game.goBack);

  await game.findByLabelText('Auto-retry on failure');

  expect(game.getByRole('heading', { name: 'Rewards' })).toBeInTheDocument();
  expect(game.readPath()).toBe('/explore/current');
  expect(startStage).toHaveBeenCalledTimes(1);
});

test('it tells of each node that the player opens, and of one whose run goes on already', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(game.readPath()).toBe('/activity');
  });

  expect(game.events).toStrictEqual([
    { name: 'session_started', properties: {} },
    { name: 'node_explored', properties: { nodeID: '0_0' } },
  ]);
});

test('it tells of an opened node once, and of no fight, when the device refuses the start', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'refused', reason: 'no-time-left' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  const retry = await game.findByTestId('start-activity-retry');

  await userEvent.click(retry);

  await waitFor(() => {
    expect(startStage).toHaveBeenCalledTimes(2);
  });

  await game.findByTestId('start-activity-retry');

  expect(game.events).toStrictEqual([
    { name: 'session_started', properties: {} },
    { name: 'node_explored', properties: { nodeID: '0_0' } },
  ]);
});

test('it starts a run again on the node that the player just left', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.writeSave(buildMockAvatar());

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(startStage).toHaveBeenCalledTimes(1);
  });
});

test('it starts nothing on a step back to where the player asked for a fight', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));
  await game.findByRole('link', { name: 'Clear the waves' });

  startStage.mockClear();
  game.goBack();

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore', '/explore']);
  });

  expect(startStage).not.toHaveBeenCalled();
});

test('it starts the fight that was asked for during a catch-up once play has caught up', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  await game.findByText(/^Catching up/u);
  await userEvent.click(start);

  const callsDuring = startStage.mock.calls.length;

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });

  await waitFor(() => {
    expect(startStage.mock.calls.map(([call]) => call.run)).toStrictEqual([
      { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
    ]);
  });

  expect(callsDuring).toBe(0);
});

test('it starts nothing on another node that the player picks while a start waits for a catch-up', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  await game.findByText(/^Catching up/u);
  await userEvent.click(start);

  act(() => {
    setSelectedNode(createMockWorldMapNode({ id: '1_0' }));
  });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore', '/explore']);
  });

  expect(startStage).not.toHaveBeenCalled();
});

test('it starts nothing on a step back after the player left a start that waited for a catch-up', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  await game.findByText(/^Catching up/u);
  await userEvent.click(start);
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));
  await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });

  game.goBack();

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore', '/explore']);
  });

  expect(startStage).not.toHaveBeenCalled();
});

test('it starts nothing while the screen that the player left still shows', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  await game.findByText(/^Catching up/u);
  await userEvent.click(start);

  // a browser that draws the change between two screens shows the old one until it has begun
  const supports = spyOn(CSS, 'supports').mockReturnValue(true);

  onTestFinished(() => {
    supports.mockRestore();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  Object.assign(document, {
    startViewTransition: () => ({ ready: Promise.resolve(), finished: Promise.resolve() }),
  });

  await userEvent.click(game.getByRole('link', { name: 'Codex' }));

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });

  await waitFor(() => {
    expect(usePlayStore.getState().status?.doing.kind).toBe('idle');
  });

  expect(startStage).not.toHaveBeenCalled();
  expect(game.visited).toStrictEqual(['/explore', '/explore/current', '/codex']);
});

test('it never takes a player who has gone to another screen to the fight', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 1, atMs: 1, toMs: 10_800_000 },
    },
  });

  await game.findByText(/^Catching up/u);
  await userEvent.click(start);

  // a browser that draws the change between two screens shows the old one until it has begun
  const supports = spyOn(CSS, 'supports').mockReturnValue(true);

  onTestFinished(() => {
    supports.mockRestore();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  Object.assign(document, {
    startViewTransition: () => ({ ready: Promise.resolve(), finished: Promise.resolve() }),
  });

  await userEvent.click(game.getByRole('link', { name: 'Codex' }));

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'playing' },
    },
  });

  // the old screen draws the run that goes on
  await game.findByTestId('world-map-node-codex');

  expect(game.visited).toStrictEqual(['/explore', '/explore/current', '/codex']);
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

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  const retry = await game.findByLabelText('Auto-retry on failure');

  await userEvent.click(retry);

  expect(game.getByTestId('world-map-node-codex')).toBeInTheDocument();
  expect(game.readPath()).toBe('/explore/current');
  expect(setAfterDefeat.mock.calls).toStrictEqual([[{ afterDefeat: 'retry' }]]);
});

test('it starts the kind that the player picks over the other kind on the same node', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore/current' });

  await game.findByRole('heading', { name: 'Engagement' });
  await userEvent.click(game.getByRole('link', { name: 'Explore' }));

  const start = await game.findByRole('link', { name: 'Hold out' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(startStage.mock.calls).toStrictEqual([
      [
        {
          avatarID: 'sage',
          run: { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
          leavesStageID: '0_0:0:0',
        },
      ],
    ]);
  });
});

test('it takes the player to the other kind on the same node once its fight is open', async () => {
  const startStage = mock<DeviceLink['startStage']>(() => Promise.resolve({ kind: 'written' }));
  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });

  startStage.mockImplementation(() => {
    stub.writeSave(
      buildMockFightingAvatar({
        core: {
          shape: 2,
          xp: 0,
          playedMs: 0,
          openStage: { id: '0_0:1:0', activityID: 'map-holdout' },
        },
      }),
    );

    return Promise.resolve({ kind: 'written' });
  });

  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Hold out' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(game.readPath()).toBe('/activity');
  });
});

test('it leaves alone a run that another tab has started since, and offers another try', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'refused', reason: 'another-fight-is-open' } as const),
  );

  const readAvatar = mock<DeviceLink['readAvatar']>(() =>
    Promise.resolve(buildMockFightingAvatar()),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { readAvatar, startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Hold out' });

  readAvatar.mockImplementation(() =>
    Promise.resolve(
      buildMockFightingAvatar({
        core: {
          shape: 2,
          xp: 0,
          playedMs: 0,
          openStage: { id: '1_0:1:0', activityID: 'map-fight' },
        },
      }),
    ),
  );

  await userEvent.click(start);
  await game.findByTestId('start-activity-retry');

  expect(startStage).toHaveBeenCalledTimes(1);
});

test('it starts over the next fight of a repeat that moves on twice around the tap', async () => {
  const between = buildMockFightingAvatar({ openStage: null });

  const next = buildMockFightingAvatar({
    core: {
      shape: 2,
      xp: 0,
      playedMs: 0,
      openStage: { id: '0_0:1:0', activityID: 'map-fight' },
    },
  });

  const readAvatar = mock<DeviceLink['readAvatar']>(() =>
    Promise.resolve(buildMockFightingAvatar()),
  );

  const startStage = mock<DeviceLink['startStage']>(() => Promise.resolve({ kind: 'written' }));

  startStage.mockImplementationOnce(() => {
    readAvatar.mockImplementation(() => Promise.resolve(between));

    return Promise.resolve({ kind: 'refused', reason: 'another-fight-is-open' });
  });

  startStage.mockImplementationOnce(() => {
    readAvatar.mockImplementation(() => Promise.resolve(next));

    return Promise.resolve({ kind: 'refused', reason: 'another-fight-is-open' });
  });

  const stub = createStubDevice(buildMockFightingAvatar(), { readAvatar, startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Hold out' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(startStage.mock.calls.map(([call]) => call)).toStrictEqual([
      {
        avatarID: 'sage',
        run: { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
        leavesStageID: '0_0:0:0',
      },
      {
        avatarID: 'sage',
        run: { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
        leavesStageID: null,
      },
      {
        avatarID: 'sage',
        run: { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
        leavesStageID: '0_0:1:0',
      },
    ]);
  });
});

test('it stays to show why it could not start the other kind on a node whose run goes on', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'refused', reason: 'no-time-left' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Hold out' });

  await userEvent.click(start);

  const reason = await game.findByText('Progress is paused — reconnect to continue.');

  expect(reason).toBeVisible();
  expect(game.readPath()).toBe('/explore/current');
});

test('it starts the run on a retry once the rules that were missing can be fetched', async () => {
  const askForNews = mock(() => Promise.resolve());

  const startStage = mock<DeviceLink['startStage']>(() =>
    Promise.resolve({ kind: 'refused', reason: 'needs-connection' }),
  );

  const stub = createStubDevice(buildMockAvatar(), { askForNews, startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  const retry = await game.findByTestId('start-activity-retry');

  askForNews.mockImplementation(() => {
    startStage.mockImplementation(() => Promise.resolve({ kind: 'written' }));

    return Promise.resolve();
  });

  await userEvent.click(retry);

  await waitFor(() => {
    expect(retry).not.toBeInTheDocument();
  });

  await expect(startStage.mock.results.at(-1)?.value).resolves.toStrictEqual({ kind: 'written' });
});

test('it starts nothing once the player has left a start that waited for the news', async () => {
  const news = Promise.withResolvers<void>();
  const askForNews = mock(() => news.promise);

  const startStage = mock<DeviceLink['startStage']>(() =>
    Promise.resolve({ kind: 'refused', reason: 'needs-connection' }),
  );

  const stub = createStubDevice(buildMockAvatar(), { askForNews, startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

  await waitFor(() => {
    expect(askForNews).toHaveBeenCalledTimes(1);
  });

  await userEvent.click(game.getByRole('link', { name: 'Codex' }));

  await act(async () => {
    news.resolve();

    await news.promise;
  });

  await game.findByRole('heading', { name: 'Codex' });

  expect(startStage).toHaveBeenCalledTimes(1);
});

test('it says why a run cannot start, and tries again', async () => {
  const startStage = mock(() =>
    Promise.resolve({ kind: 'refused', reason: 'no-time-left' } as const),
  );

  const stub = createStubDevice(buildMockAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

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

  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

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

  const start = await game.findByRole('link', { name: 'Clear the waves' });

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
      core: { shape: 2, xp: 0, playedMs: 0, openStage: { id: '1_0:0:0', activityID: 'map-fight' } },
    },
  });

  const stub = createStubDevice(avatar, { startStage });
  const game = openGame({ device: stub.device, path: '/explore' });

  const start = await game.findByRole('link', { name: 'Clear the waves' });

  await userEvent.click(start);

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
      atBreak: 'go-on',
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
