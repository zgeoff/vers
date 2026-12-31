import { expect, onTestFinished, test } from 'bun:test';
import { createHostScenario } from '../test-utils/create-host-scenario';
import { waitForDoing, waitForItem } from '../test-utils/wait-for-item';
import { createDeviceHost } from './create-device-host';

function setupTest() {
  const controller = new AbortController();

  onTestFinished(() => {
    controller.abort();
  });

  return {
    ...createHostScenario(),
    signal: controller.signal,
    start: {
      avatarID: 'a',
      run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
      leavesStageID: null,
    } as const,
  };
}

test('it shows a page its stage and the hits of the fight that it plays', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  host.run(ctx.signal);

  await waitForDoing(items, 'idle');

  const answer = await page.calls.startStage(ctx.start);

  ctx.advance(5000 + 1250);

  const shown = await waitForItem(items, (item) => item.kind === 'frame' && item.hits.length > 0);

  expect({ answer, shown }).toMatchObject({
    answer: { kind: 'written' },
    shown: {
      kind: 'frame',
      stageID: '0_0:0:0',
      hits: [
        { by: 'group-0-enemy-0', to: 'avatar-0', lostMilli: 10_000 },
        { by: 'avatar-0', to: 'group-0-enemy-0', lostMilli: 15_000 },
      ],
    },
  });
});

test('it shows the killing blow of a fight that ends', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  host.run(ctx.signal);

  await waitForDoing(items, 'idle');

  await page.calls.startStage(ctx.start);

  // this fight ends 2.5 seconds after its 5 seconds of cost
  ctx.advance(5000 + 2600);

  const last = await waitForItem(items, (item) => item.kind === 'frame' && item.hits.length > 0);

  expect(last).toMatchObject({ stageID: '0_0:0:0', frame: { atMs: 2501 } });
});

test('it reads the avatar, its level, its build and its map from the save alone', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const calls = createDeviceHost(ctx.ports).openPage().calls;

  const listed = await calls.listAvatars();
  const avatar = await calls.readAvatar({ avatarID: 'a' });
  const map = await calls.readMap({ avatarID: 'a' });

  expect({ listed, build: avatar?.build, sent: avatar?.sent, map }).toStrictEqual({
    listed: [{ avatarID: 'a', name: 'Sage', way: 'trade', level: 1 }],
    build: {
      level: 1,
      lines: [{ stat: 'fight/life', amount: 200_000 }],
      skills: [{ id: 'weapon', damageMilli: 15_000, attackMs: 1250 }],
    },
    sent: { lastStoredID: null, newsAtMs: 1_000_000, endedBy: null, planNumber: 0 },
    map: [
      { nodeID: '0_0', node: expect.any(Object), isCleared: false, canStart: true },
      { nodeID: '3_3', node: expect.any(Object), isCleared: false, canStart: false },
    ],
  });
});

test('it lists an avatar with no level while no rules file is saved', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const rulesFiles = {
    ...ctx.ports.rulesFiles,
    load: () => Promise.resolve({ kind: 'not-here' } as const),
  };

  const calls = createDeviceHost({ ...ctx.ports, rulesFiles }).openPage().calls;

  const listed = await calls.listAvatars();
  const map = await calls.readMap({ avatarID: 'a' });

  expect({ listed, map }).toStrictEqual({
    listed: [{ avatarID: 'a', name: 'Sage', way: 'trade', level: null }],
    map: [],
  });
});

test("it shows nothing of another account's save", async () => {
  const ctx = setupTest();

  await ctx.seed();

  ctx.signInAs('other');

  const calls = createDeviceHost(ctx.ports).openPage().calls;

  const listed = await calls.listAvatars();
  const avatar = await calls.readAvatar({ avatarID: 'a' });
  const map = await calls.readMap({ avatarID: 'a' });
  const unsent = await calls.readUnsent();

  expect({ listed, avatar, map, unsent }).toStrictEqual({
    listed: [],
    avatar: null,
    map: [],
    unsent: { fights: 0, playedMs: 0 },
  });
});

test('it starts an absence only when the last page hides, and ends it when one is back', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const first = host.openPage();
  const second = host.openPage();

  host.run(ctx.signal);

  await waitForDoing(first.calls.watch({ avatarID: 'a' }), 'idle');

  await first.calls.setVisible({ visible: true });
  await second.calls.setVisible({ visible: true });
  await first.calls.setVisible({ visible: false });

  const withOne = await ctx.readAbsence();

  await second.calls.setVisible({ visible: false });

  const withNone = await ctx.readAbsence();

  ctx.advance(60_000);

  await first.calls.setVisible({ visible: true });

  const back = await ctx.readAbsence();

  expect({ withOne, withNone, back }).toMatchObject({
    withOne: { cutoffMs: 1_000_000 },
    withNone: { cutoffMs: null },
    back: { cutoffMs: 1_060_000 },
  });
});

test('it counts a page whose port closed as hidden, and ends its watch', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const page = host.openPage();
  const other = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  host.run(ctx.signal);

  await waitForDoing(items, 'idle');

  await page.calls.setVisible({ visible: true });

  page.close();

  const rest = await Array.fromAsync(items);

  // it waits for the mark that the close began
  await other.calls.setVisible({ visible: false });

  const absence = await ctx.readAbsence();

  expect({ rest, cutoffMs: absence?.cutoffMs }).toStrictEqual({ rest: [], cutoffMs: null });
});

test('it sends a hidden page no frame, and plays on', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });
  const others = host.openPage().calls.watch({ avatarID: 'a' });

  host.run(ctx.signal);

  await waitForDoing(items, 'idle');

  await page.calls.setVisible({ visible: false });
  await page.calls.startStage(ctx.start);

  ctx.advance(6000);

  await waitForItem(others, (item) => item.kind === 'frame' && item.frame.atMs > 0);

  // the fight's end comes to both, and a frame would come before it
  ctx.advance(60_000);

  const next = await waitForItem(items, (item) => item.kind !== 'status');

  expect(next.kind).toBe('changed');
});

test('it plays again after a sign-in, with no restart of the program', async () => {
  const ctx = setupTest();

  ctx.signInAs(null);

  const host = createDeviceHost(ctx.ports);
  const calls = host.openPage().calls;

  host.run(ctx.signal);

  const before = await calls.signIn();
  const signedOut = await calls.startStage(ctx.start);

  ctx.signInAs('owner');

  const after = await calls.signIn();
  const signedIn = await calls.startStage(ctx.start);

  expect({ before, signedOut, after, signedIn }).toStrictEqual({
    before: { kind: 'stopped', reason: 'signed-out' },
    signedOut: { kind: 'refused', reason: 'signed-out' },
    after: { kind: 'signed-in' },
    signedIn: { kind: 'refused', reason: 'no-avatar-chosen' },
  });
});

test('it leaves the play of an account that another one replaced', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createDeviceHost(ctx.ports);
  const calls = host.openPage().calls;

  host.run(ctx.signal);

  await waitForDoing(calls.watch({ avatarID: 'a' }), 'idle');

  ctx.signInAs('other');

  const joined = await calls.signIn();
  const answer = await calls.startStage(ctx.start);

  expect({ joined, answer }).toStrictEqual({
    joined: { kind: 'signed-in' },
    answer: { kind: 'refused', reason: 'no-avatar-chosen' },
  });
});

test('it reads the save and refuses each tap while another tab plays', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const freed = Promise.withResolvers<void>();

  const writer = {
    runAsWriter: async (_signal: AbortSignal, run: () => Promise<void>, onWait: () => void) => {
      onWait();

      await freed.promise;
      await run();
    },
  };

  const host = createDeviceHost({ ...ctx.ports, writer });
  const calls = host.openPage().calls;
  const items = calls.watch({ avatarID: 'a' });

  host.run(ctx.signal);

  await waitForDoing(items, 'other-tab-plays');

  const listed = await calls.listAvatars();
  const refused = await calls.startStage(ctx.start);
  const chosen = await calls.chooseAvatar({ avatarID: 'a' });
  const joined = await calls.signIn();

  freed.resolve();

  await waitForDoing(items, 'idle');

  const written = await calls.startStage(ctx.start);

  expect({ listed: listed.length, refused, chosen, joined, written }).toStrictEqual({
    listed: 1,
    refused: { kind: 'refused', reason: 'other-tab-plays' },
    chosen: { kind: 'refused', reason: 'other-tab-plays' },
    joined: { kind: 'stopped', reason: 'other-tab-plays' },
    written: { kind: 'written' },
  });
});
