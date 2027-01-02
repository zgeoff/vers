import { expect, mock, test } from 'bun:test';
import { act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import { usePlayStore } from '../../device/state/use-play-store';
import { setSelectedNode } from '../../map';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { createStubDevice } from '../../test-utils/create-stub-device';
import { openGame } from '../../test-utils/open-game';

// 71
test('it shows a fight that only this device knows of', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send(buildMockFrame());

  const enemy = await game.findByText('Grey wolf');

  expect(enemy).toBeInTheDocument();
  expect(game.getByText('Clear the waves')).toBeInTheDocument();
  expect(game.getByText('0 of 2 waves cleared · 4 enemies left')).toBeInTheDocument();
  expect(game.getByText('SWING')).toBeInTheDocument();
  expect(game.getByText('+5 XP')).toBeInTheDocument();
});

// a reload forgets which node the player had picked
test('it shows the run of the fight on a step back after the page has loaded again', async () => {
  const avatar = buildMockFightingAvatar({
    openStage: null,
    plan: {
      number: 1,
      afterDefeat: 'stop',
      atBreak: 'go-on',
      // beyond the part of the map that a new page draws
      repeats: { kind: 'start', activityID: 'map-fight', nodeID: '25_0' },
    },
  });

  const stub = createStubDevice(avatar);
  const game = openGame({ device: stub.device, path: '/explore/current' });

  setSelectedNode(null);

  act(() => {
    game.open('/activity');
  });

  await game.findByRole('heading', { name: 'Engagement' });

  await waitFor(() => {
    expect(usePlayStore.getState().engagedNodeID).toBe('25_0');
  });

  act(game.goBack);

  const retry = await game.findByLabelText('Auto-retry on failure');

  expect(retry).toBeInTheDocument();
  expect(game.readPath()).toBe('/explore/current');
});

test('it says between two fights that the next one starts, and what the last one gave', async () => {
  const rewards = mock(() =>
    Promise.resolve({
      kind: 'answered',
      value: {
        kind: 'page',
        nextCursor: null,
        rewards: [
          { entryID: 'close', xp: 15, items: [], counts: [{ name: 'gold', amount: 7 }] },
          { entryID: 'earlier', xp: 5, items: [], counts: [{ name: 'gold', amount: 3 }] },
        ],
      },
    } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { server: { readRewards: rewards } });
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  const close = buildMockClose({ absenceID: null, state: 'stored', xp: 15 });
  const waiting = buildMockFightingAvatar({ openStage: null, tipEntryID: 'close' });

  stub.writeSave({ ...waiting, summary: { ...waiting.summary, closes: [close] } });
  stub.send(buildMockFrame({ end: 'won', closeID: 'close' }));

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

  const panel = await game.findByRole('region', { name: 'Last fight' });

  const last = within(panel);

  const wait = await game.findByText(/The next fight is about to start/u);

  await last.findByText('+15 XP');

  const check = await last.findByText(/being checked/u);

  const callsBefore = rewards.mock.calls.length;

  // the next fight goes on while the last one is paid
  stub.writeSave(
    buildMockFightingAvatar({
      tipEntryID: 'next',
      core: {
        shape: 2,
        xp: 0,
        playedMs: 0,
        openStage: { id: '0_0:1:0', activityID: 'map-fight' },
      },
      openStage: {
        entryID: 'next',
        stageID: '0_0:1:0',
        version: {
          number: 1,
          fileHash: 'a'.repeat(64),
          contentVersion: '1',
          lowestAppNumber: 1,
          goodForMs: 1000,
        },
      },
    }),
  );

  stub.send(buildMockFrame({ stageID: '0_0:1:0' }));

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

  const gold = await last.findByText('7 × gold');

  await waitFor(() => {
    expect(wait).toHaveTextContent('0 of 2 waves cleared · 4 enemies left');
  });

  expect(callsBefore).toBe(0);
  expect(gold).toBeInTheDocument();
  expect(check).not.toBeInTheDocument();
  expect(last.getByText('+15 XP')).toBeInTheDocument();
  expect(last.queryByText('3 × gold')).toBeNull();
});

test('it waits between stages, and goes on with the same run once the player says so', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(
    buildMockFightingAvatar({
      openStage: null,
      core: {
        shape: 2,
        xp: 0,
        playedMs: 0,
        openStage: null,
        runBreak: { activityID: 'map-holdout', nodeID: '0_0', nextStage: 1 },
      },
      plan: { number: 1, afterDefeat: 'stop', atBreak: 'wait', repeats: null },
    }),
    { startStage },
  );

  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Stage 1 of 3 won' });
  await userEvent.click(game.getByRole('button', { name: 'Go on' }));

  expect(startStage.mock.calls).toStrictEqual([
    [{ avatarID: 'sage', run: { kind: 'next' }, leavesStageID: null }],
  ]);

  expect(game.getByRole('link', { name: 'Change gear' })).toBeVisible();
});

test('it lets the player stop waiting between stages while a run waits', async () => {
  const setAtBreak = mock((_: DeviceInputs['setAtBreak']) =>
    Promise.resolve({ kind: 'saved' } as const),
  );

  const stub = createStubDevice(
    buildMockFightingAvatar({
      openStage: null,
      core: {
        shape: 2,
        xp: 0,
        playedMs: 0,
        openStage: null,
        runBreak: { activityID: 'map-holdout', nodeID: '0_0', nextStage: 1 },
      },
      plan: { number: 1, afterDefeat: 'stop', atBreak: 'wait', repeats: null },
    }),
    { setAtBreak },
  );

  const game = openGame({ device: stub.device, path: '/activity' });

  const field = await game.findByLabelText('Wait for me between stages');

  expect(field).toBeChecked();

  await userEvent.click(field);

  expect(setAtBreak.mock.calls).toStrictEqual([[{ atBreak: 'go-on' }]]);
});

test('it goes back to the map once the player ends a run that waits', async () => {
  const waiting = {
    openStage: null,
    core: {
      shape: 2,
      xp: 0,
      playedMs: 0,
      openStage: null,
      runBreak: { activityID: 'map-holdout', nodeID: '0_0', nextStage: 2 },
    },
    plan: { number: 1, afterDefeat: 'stop', atBreak: 'wait', repeats: null },
  } as const;

  const endRun = mock((_: DeviceInputs['endRun']) => {
    stub.writeSave(buildMockAvatar({ play: { tipEntryID: 'end-run' } }));

    return Promise.resolve({ kind: 'written' } as const);
  });

  const stub = createStubDevice(buildMockFightingAvatar(waiting), { endRun });
  const game = openGame({ device: stub.device, path: '/activity' });

  const button = await game.findByRole('button', { name: 'End run' });

  await userEvent.click(button);

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore']);
  });

  expect(endRun.mock.calls).toStrictEqual([[{ avatarID: 'sage' }]]);
});

test('it says why a run that waits cannot go on', async () => {
  const stub = createStubDevice(
    buildMockFightingAvatar({
      openStage: null,
      core: {
        shape: 2,
        xp: 0,
        playedMs: 0,
        openStage: null,
        runBreak: { activityID: 'map-holdout', nodeID: '0_0', nextStage: 1 },
      },
      plan: { number: 1, afterDefeat: 'stop', atBreak: 'wait', repeats: null },
    }),
    { startStage: () => Promise.resolve({ kind: 'refused', reason: 'no-time-left' }) },
  );

  const game = openGame({ device: stub.device, path: '/activity' });

  const button = await game.findByRole('button', { name: 'Go on' });

  await userEvent.click(button);

  const alert = await game.findByRole('alert');

  expect(alert).toHaveTextContent('Progress is paused — reconnect to continue.');
});

test('it leaves the fight and goes back to the map when the player ends the run', async () => {
  const leaveStage = mock((_: DeviceInputs['leaveStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { leaveStage });
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send(buildMockFrame());

  const button = await game.findByRole('button', { name: 'END RUN' });

  await userEvent.click(button);

  await waitFor(() => {
    expect(leaveStage.mock.calls).toStrictEqual([[{ avatarID: 'sage', stageID: '0_0:0:0' }]]);
  });

  // a step back never opens the page of a run that is over
  expect(game.visited).toStrictEqual(['/explore']);
});

test('it says what a run ended during a catch-up costs, and ends it once the player says so', async () => {
  const leaveStage = mock((_: DeviceInputs['leaveStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { leaveStage });
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  // with no frame, because the device draws no fight of a catch-up
  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 3_600_000, toMs: 10_800_000 },
    },
  });

  const button = await game.findByRole('button', { name: 'END RUN' });

  await userEvent.click(button);

  const cost = await game.findByText(/the rest of the 2 h left won’t be played/u);

  const callsBefore = leaveStage.mock.calls.length;

  await userEvent.click(game.getByRole('button', { name: 'End run' }));

  await waitFor(() => {
    expect(leaveStage.mock.calls).toStrictEqual([[{ avatarID: 'sage', stageID: '0_0:0:0' }]]);
  });

  expect(callsBefore).toBe(0);
  expect(cost).not.toBeInTheDocument();
});

test('it takes the question back once the catch-up that it was about is over', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'catching-up', fromMs: 0, atMs: 3_600_000, toMs: 10_800_000 },
    },
  });

  const button = await game.findByRole('button', { name: 'END RUN' });

  await userEvent.click(button);

  const question = await game.findByRole('heading', { name: 'End this run?' });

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

  await waitFor(() => {
    expect(question).not.toBeInTheDocument();
  });

  expect(game.readPath()).toBe('/activity');
});

test('it goes to the map when nothing plays, with no step back to the fight', async () => {
  const stub = createStubDevice(buildMockAvatar());
  const game = openGame({ device: stub.device, path: '/activity' });

  await waitFor(() => {
    expect(game.visited).toStrictEqual(['/explore']);
  });
});

// 69, 70
test('it says that a lost fight waits to be sent, and offers it again', async () => {
  const startStage = mock((_: DeviceInputs['startStage']) =>
    Promise.resolve({ kind: 'written' } as const),
  );

  const stub = createStubDevice(buildMockFightingAvatar(), { startStage });
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send(buildMockFrame({ activityID: 'map-holdout', end: 'defeated', closeID: 'close' }));

  await game.findByText('Grey wolf');

  stub.writeSave(
    buildMockAvatar({
      play: { tipEntryID: 'close' },
      summary: {
        closes: [
          {
            entryID: 'close',
            historyID: 'history',
            position: 2,
            absenceID: null,
            xp: 5,
            kills: 1,
            seen: true,
            state: 'unsent',
          },
        ],
      },
    }),
  );

  const button = await game.findByRole('button', { name: 'Retry' });

  await userEvent.click(button);

  expect(game.getByRole('heading', { name: 'Your avatar fell' })).toBeInTheDocument();
  expect(game.getByText(/waits to be sent/u)).toBeInTheDocument();
  expect(game.queryByRole('status')).not.toBeInTheDocument();

  expect(startStage.mock.calls).toStrictEqual([
    [
      {
        avatarID: 'sage',
        run: { kind: 'start', activityID: 'map-holdout', nodeID: '0_0' },
        leavesStageID: null,
      },
    ],
  ]);
});

test('it holds back another try of a lost fight while play catches up', async () => {
  const stub = createStubDevice(buildMockFightingAvatar());
  const game = openGame({ device: stub.device, path: '/activity' });

  await game.findByRole('heading', { name: 'Engagement' });

  stub.send(buildMockFrame({ end: 'defeated', closeID: 'close' }));

  await game.findByText('Grey wolf');

  stub.writeSave(buildMockAvatar({ play: { tipEntryID: 'close' } }));

  const button = await game.findByRole('button', { name: 'Retry' });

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

  await waitFor(() => {
    expect(button).toBeDisabled();
  });
});
