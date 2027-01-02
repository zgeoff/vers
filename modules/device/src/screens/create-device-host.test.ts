import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { createHostScenario } from '../test-utils/create-host-scenario';
import { createOneGameHost } from '../test-utils/create-one-game-host';
import { waitForDoing, waitForItem } from '../test-utils/wait-for-item';
import type { DeviceHost } from './create-device-host';

function setupTest() {
  const controller = new AbortController();

  return {
    ...createHostScenario(),
    run: (host: DeviceHost) => {
      const running = host.run(controller.signal);

      onTestFinished(async () => {
        controller.abort();

        await running;
      });
    },
    start: {
      avatarID: 'a',
      run: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
      leavesStageID: null,
    } as const,
  };
}

test('it tells a page nothing until it knows whether anyone is signed in', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();

  // the page watches while the device still starts
  const first = page.calls.watch({ avatarID: 'a' }).next();

  ctx.run(host);

  const item = await first;

  expect(item.value).toStrictEqual({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });
});

test('it tells each page that the app is too old once a screen has heard so', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const first = host.openPage().calls;
  const items = host.openPage().calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await items.next();

  first.askToUpdate();

  const told = await items.next();

  expect(told.value).toStrictEqual({
    kind: 'status',
    status: {
      mustSignIn: false,
      mustUpdate: true,
      isOffline: false,
      playsUntilMs: null,
      doing: { kind: 'idle' },
    },
  });
});

test('it answers a tap from before the device had started once it plays', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const asked = host.openPage().calls.startStage(ctx.start);

  ctx.run(host);

  const answer = await asked;

  expect(answer).toStrictEqual({ kind: 'written' });
});

test('it shows a page its stage and the hits of the fight that it plays', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  ctx.run(host);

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
        { by: 'group-0-enemy-0', to: 'avatar-0', effect: null, lostMilli: 10_000 },
        { by: 'avatar-0', to: 'group-0-enemy-0', effect: null, lostMilli: 15_000 },
      ],
    },
  });
});

test('it tells a page that watches no avatar of the status alone', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  const watching = new AbortController();

  const hearing = Array.fromAsync(page.calls.watch({ avatarID: null }, watching.signal));

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.startStage(ctx.start);

  ctx.advance(5000 + 2600);

  await waitForItem(items, (item) => item.kind === 'frame' && item.hits.length > 0);
  await waitForItem(items, (item) => item.kind === 'changed');

  watching.abort();

  const heard = await hearing;

  const kinds = new Set(heard.map((item) => item.kind));

  expect(kinds).toStrictEqual(new Set(['status']));
});

test('it tells a page of a change to an avatar that it does not watch, and shows it no fight', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'b' });

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.startStage(ctx.start);

  ctx.advance(5000 + 2600);

  const heard = await waitForItem(items, (item) => item.kind !== 'status');

  expect(heard).toStrictEqual({ kind: 'changed' });
});

test('it shows the killing blow once the end of the fight is saved, and then the change', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.startStage(ctx.start);

  // this fight ends 2.5 seconds after its 5 seconds of cost
  ctx.advance(5000 + 2600);

  const last = await waitForItem(items, (item) => item.kind === 'frame' && item.hits.length > 0);
  const avatar = await page.calls.readAvatar({ avatarID: 'a' });
  const next = await waitForItem(items, (item) => item.kind !== 'status');

  expect({ last, openStage: avatar?.play.openStage, next }).toStrictEqual({
    last: {
      kind: 'frame',
      stageID: '0_0:0:0',
      activityID: 'map-fight',
      frame: expect.objectContaining({ atMs: 2501 }),
      end: 'won',
      cause: null,
      closeID: avatar?.play.tipEntryID ?? null,
      hits: [
        { by: 'group-1-enemy-0', to: 'avatar-0', effect: null, lostMilli: 10_000 },
        { by: 'avatar-0', to: 'group-1-enemy-0', effect: null, lostMilli: 15_000 },
      ],
    },
    openStage: null,
    next: { kind: 'changed' },
  });
});

test('it reads the avatar, its level, its build and its map from the save alone', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const calls = createOneGameHost(ctx.ports).openPage().calls;

  const listed = await calls.listAvatars();
  const avatar = await calls.readAvatar({ avatarID: 'a' });
  const map = await calls.readMap({ avatarID: 'a' });

  const gear = avatar?.gear;

  expect({ listed, build: avatar?.build, gear, sent: avatar?.sent, map }).toStrictEqual({
    listed: [{ avatarID: 'a', name: 'Sage', way: 'trade', level: 1 }],
    gear: { worn: {}, skillID: null, ready: [] },
    build: {
      level: 1,
      lines: [
        { stat: 'fight/life', amount: 200_000 },
        { stat: 'fight/damage', amount: 1000 },
      ],
      skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
    },
    sent: {
      lastStoredID: null,
      settledID: 'paid',
      marks: ['wolf-hunt'],
      newsAtMs: 1_000_000,
      endedBy: null,
      planNumber: 0,
    },
    map: [
      { nodeID: '0_0', node: expect.any(Object), isCleared: false, canStart: true },
      { nodeID: '3_3', node: expect.any(Object), isCleared: false, canStart: false },
    ],
  });
});

test('it reads what each item adds that can go on with no connection, and not one that is only asked for', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const store = ctx.ports.store;
  const point = { avatarID: 'a', historyID: 'h' };

  await store.writeRight(point, { kind: 'ask', itemID: 'sword' });

  const [asked] = await store.readRights('a');

  invariant(asked);

  await store.writeRight(point, {
    kind: 'answer',
    fact: {
      kind: 'wear',
      id: 'sword',
      class: 'sword',
      lines: [{ stat: 'fight/damage', amount: 2000 }],
      rightID: asked.rightID,
    },
  });

  await store.writeRight(point, { kind: 'ask', itemID: 'vest' });

  const avatar = await createOneGameHost(ctx.ports).openPage().calls.readAvatar({ avatarID: 'a' });

  expect(avatar?.gear).toStrictEqual({
    worn: {},
    skillID: null,
    ready: [{ itemID: 'sword', class: 'sword', lines: [{ stat: 'fight/damage', amount: 2000 }] }],
  });
});

test('it reads the titles of the content, and what the avatar can start', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const calls = createOneGameHost(ctx.ports).openPage().calls;

  const content = await calls.readContent({ avatarID: 'a' });
  const saved = await ctx.ports.store.readContent('one');

  invariant(saved);

  expect(content).toStrictEqual({
    contentVersion: '1',
    activities: [{ activityID: 'map-fight', title: 'Clear the waves', stages: 1 }],
    titles: [
      { kind: 'enemy', name: 'wolf', title: 'Wolf' },
      { kind: 'rarity', name: 'common', title: 'Common' },
      { kind: 'rarity', name: 'magic', title: 'Magic' },
      { kind: 'rarity', name: 'rare', title: 'Rare' },
      { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
      { kind: 'base', name: 'leather-vest', title: 'Leather vest' },
      ...saved.items.affixes.map((affix) => ({
        kind: 'affix' as const,
        name: affix.name,
        title: affix.title,
      })),
      { kind: 'counted', name: 'wolf-claw', title: 'Wolf claw' },
    ],
    stats: saved.stats.map((stat) => ({ stat: stat.name, title: stat.title, unit: stat.unit })),
    effects: saved.effects.map((effect) => ({
      effectID: effect.id,
      title: effect.title,
      kind: effect.kind,
    })),
    skills: [
      {
        skillID: 'weapon',
        title: 'Swing',
        leastMilli: 14_000,
        mostMilli: 14_000,
        attackMs: 1250,
      },
      {
        skillID: 'heavy-swing',
        title: 'Heavy swing',
        leastMilli: 30_000,
        mostMilli: 30_000,
        attackMs: 2500,
      },
    ],
    slots: [
      { slot: 'weapon', title: 'Weapon', takes: ['sword'] },
      { slot: 'body-armour', title: 'Body armour', takes: ['body-armour'] },
    ],
  });
});

test("it reads an open fight's titles and skills, and what the newest version starts next", async () => {
  const ctx = setupTest();

  await ctx.seed();

  const store = {
    ...ctx.ports.store,
    readAvatar: async (avatarID: string) => {
      const avatar = await ctx.ports.store.readAvatar(avatarID);

      const [newest] = avatar?.sent.news?.versions ?? [];

      invariant(avatar && newest);

      const version = { ...newest, number: 6, contentVersion: 'older' };

      return { ...avatar, play: { ...avatar.play, openStage: { entryID: 'open', version } } };
    },
    readContent: async (contentVersion: string) => {
      const content = await ctx.ports.store.readContent('one');

      invariant(content);

      return contentVersion === 'older'
        ? {
            ...content,
            contentVersion: '0',
            activities: [],
            encounter: { ...content.encounter, archetypes: [] },
            stats: [{ name: 'fight/damage', title: 'old damage', unit: 'points' } as const],
            effects: [{ id: 'bleeding', title: 'Old bleeding', kind: 'debuff' } as const],
            items: {
              rarities: [],
              bases: [],
              affixes: [],
              crafts: [
                {
                  name: 'smith/hone',
                  title: 'Hone',
                  fits: ['sword'],
                  price: [{ name: 'old-claw', amount: 1 }],
                  change: { kind: 'add', affixes: ['keen'] } as const,
                },
              ],
            },
            counted: [{ name: 'old-claw', title: 'Old claw', trades: true, most: 10 }],
            gear: {
              ...content.gear,
              slots: [],
              skills: [
                { id: 'old-swing', title: 'Old swing', leastMilli: 1, mostMilli: 1, attackMs: 1 },
              ] as const,
            },
          }
        : content;
    },
  };

  const calls = createOneGameHost({ ...ctx.ports, store }).openPage().calls;

  const content = await calls.readContent({ avatarID: 'a' });
  const avatar = await calls.readAvatar({ avatarID: 'a' });
  const newest = await ctx.ports.store.readContent('one');

  invariant(newest);

  expect({ content, build: avatar?.build }).toStrictEqual({
    content: {
      contentVersion: '0',
      activities: [{ activityID: 'map-fight', title: 'Clear the waves', stages: 1 }],
      titles: [
        { kind: 'craft', name: 'smith/hone', title: 'Hone' },
        { kind: 'counted', name: 'old-claw', title: 'Old claw' },
        { kind: 'enemy', name: 'wolf', title: 'Wolf' },
        { kind: 'rarity', name: 'common', title: 'Common' },
        { kind: 'rarity', name: 'magic', title: 'Magic' },
        { kind: 'rarity', name: 'rare', title: 'Rare' },
        { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
        { kind: 'base', name: 'leather-vest', title: 'Leather vest' },
        ...newest.items.affixes.map((affix) => ({
          kind: 'affix' as const,
          name: affix.name,
          title: affix.title,
        })),
        { kind: 'counted', name: 'wolf-claw', title: 'Wolf claw' },
      ],
      stats: [
        { stat: 'fight/damage', title: 'old damage', unit: 'points' },
        ...newest.stats
          .filter((stat) => stat.name !== 'fight/damage')
          .map((stat) => ({ stat: stat.name, title: stat.title, unit: stat.unit })),
      ],
      effects: [{ effectID: 'bleeding', title: 'Old bleeding', kind: 'debuff' }],
      skills: [
        { skillID: 'old-swing', title: 'Old swing', leastMilli: 1, mostMilli: 1, attackMs: 1 },
      ],
      slots: [],
    },
    build: {
      level: 1,
      lines: [
        { stat: 'fight/life', amount: 200_000 },
        { stat: 'fight/damage', amount: 1000 },
      ],
      skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
    },
  });
});

test('it reads no content while no rules file is saved', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const rulesFiles = {
    ...ctx.ports.rulesFiles,
    load: () => Promise.resolve({ kind: 'not-here' } as const),
  };

  const calls = createOneGameHost({ ...ctx.ports, rulesFiles }).openPage().calls;

  const content = await calls.readContent({ avatarID: 'a' });

  expect(content).toBeNull();
});

test('it lists an avatar with no level while no rules file is saved', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const rulesFiles = {
    ...ctx.ports.rulesFiles,
    load: () => Promise.resolve({ kind: 'not-here' } as const),
  };

  const calls = createOneGameHost({ ...ctx.ports, rulesFiles }).openPage().calls;

  const listed = await calls.listAvatars();
  const map = await calls.readMap({ avatarID: 'a' });

  expect({ listed, map }).toStrictEqual({
    listed: [{ avatarID: 'a', name: 'Sage', way: 'trade', level: null }],
    map: [],
  });
});

test('it counts the levels that each time away gained, until the player has seen it', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const calls = host.openPage().calls;

  ctx.run(host);

  await waitForDoing(calls.watch({ avatarID: 'a' }), 'idle');

  await calls.startStage(ctx.start);
  await calls.setVisible({ visible: true });
  await calls.setVisible({ visible: false });

  // it begins at level 1, and ten wins at 45 XP each make level 3
  ctx.advance(150_000);

  await waitFor(async () => {
    const played = await calls.readAvatar({ avatarID: 'a' });

    expect(played?.summary.closes.length).toBeGreaterThan(9);
  });

  const away = await calls.readAvatar({ avatarID: 'a' });

  invariant(away?.summary.absence);

  await calls.acknowledgeCloses({
    avatarID: 'a',
    historyID: 'h',
    displayedIDs: away.summary.closes.map((close) => close.entryID),
  });

  const seen = await calls.readAvatar({ avatarID: 'a' });

  expect({ away: away.summary.levelUps, seen: seen?.summary.levelUps }).toStrictEqual({
    away: [{ absenceID: away.summary.absence.id, count: 2 }],
    seen: [],
  });
});

test('it shows the new name that the game took for an avatar', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const calls = host.openPage().calls;

  ctx.run(host);

  await waitForDoing(calls.watch({ avatarID: 'a' }), 'idle');

  const answer = await calls.writeName('a', 'Rowan');
  const listed = await calls.listAvatars();

  expect({ answer, names: listed.map((avatar) => avatar.name) }).toStrictEqual({
    answer: { kind: 'saved' },
    names: ['Rowan'],
  });
});

test("it shows nothing of another account's save", async () => {
  const ctx = setupTest();

  await ctx.seed();

  ctx.signInAs('other');

  const calls = createOneGameHost(ctx.ports).openPage().calls;

  const listed = await calls.listAvatars();
  const avatar = await calls.readAvatar({ avatarID: 'a' });
  const map = await calls.readMap({ avatarID: 'a' });
  const unsent = await calls.readUnsent();

  expect({ listed, avatar, map, unsent }).toStrictEqual({
    listed: [],
    avatar: null,
    map: [],
    unsent: { accountID: 'other', fights: 0, playedMs: 0 },
  });
});

test('it starts an absence only when the last page hides, and ends it when one is back', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const first = host.openPage();
  const second = host.openPage();

  ctx.run(host);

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

  expect({
    withOne: withOne?.cutoffMs,
    withNone: withNone?.cutoffMs,
    back: back?.cutoffMs,
  }).toStrictEqual({ withOne: 1_000_000, withNone: null, back: 1_060_000 });
});

test('it counts a page whose port closed as hidden, and ends its watch', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const other = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.setVisible({ visible: true });

  page.close();

  const rest = await Array.fromAsync(items);

  // it waits for the mark that the close began
  await other.calls.setVisible({ visible: false });

  const absence = await ctx.readAbsence();

  expect({ rest, cutoffMs: absence?.cutoffMs }).toStrictEqual({ rest: [], cutoffMs: null });
});

test('it tells a page of a fight that the player started, and of its win once that is saved', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.startStage(ctx.start);

  const started = await waitForItem(items, (item) => item.kind === 'fight-started');
  const avatar = await page.calls.readAvatar({ avatarID: 'a' });

  ctx.advance(5000 + 2600);

  const won = await waitForItem(items, (item) => item.kind === 'fight-won');
  const after = await page.calls.readAvatar({ avatarID: 'a' });

  const openID = avatar?.play.openStage?.entryID;

  invariant(openID !== undefined);

  expect({ started, won, openAfter: after?.play.openStage }).toStrictEqual({
    started: { kind: 'fight-started', openID, nodeID: '0_0' },
    won: { kind: 'fight-won', openID },
    openAfter: null,
  });
});

test('it tells no second page of a fight, and of no start when a run repeats', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });
  const others = host.openPage().calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'idle');
  await waitForDoing(others, 'idle');

  await page.calls.startStage(ctx.start);

  ctx.advance(5000 + 2600);

  await waitForItem(items, (item) => item.kind === 'fight-won');

  ctx.advance(6000);

  const told: Array<string> = [];
  const seen: Array<string> = [];

  // a page gets what it is told in order, so the next fight's frame comes after all of the first
  await waitForItem(items, (item) => {
    told.push(item.kind);

    return item.kind === 'frame' && item.stageID === '0_0:1:0';
  });

  await waitForItem(others, (item) => {
    seen.push(item.kind);

    return item.kind === 'frame' && item.stageID === '0_0:1:0';
  });

  expect([...told, ...seen].filter((kind) => kind.startsWith('fight'))).toStrictEqual([]);
});

test('it tells a hidden page of a won fight when no other page shows', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'idle');

  await page.calls.setVisible({ visible: false });
  await page.calls.startStage(ctx.start);

  ctx.advance(5000 + 2600);

  const won = await waitForItem(items, (item) => item.kind === 'fight-won');

  expect(won).toStrictEqual({ kind: 'fight-won', openID: expect.any(String) });
});

test('it sends a hidden page no frame, and plays on', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const page = host.openPage();
  const items = page.calls.watch({ avatarID: 'a' });
  const others = host.openPage().calls.watch({ avatarID: 'a' });

  ctx.run(host);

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

  const host = createOneGameHost(ctx.ports);
  const calls = host.openPage().calls;

  ctx.run(host);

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

test('it takes the account once when both tabs tell of one sign-in', async () => {
  const ctx = setupTest();
  let takes = 0;

  ctx.signInAs(null);

  const host = createOneGameHost({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      takeDevice: (input) => {
        takes += 1;

        return ctx.ports.game.takeDevice(input);
      },
    },
  });

  const first = host.openPage().calls;
  const second = host.openPage().calls;

  ctx.run(host);

  await first.signIn();

  ctx.signInAs('owner');

  const answers = await Promise.all([first.signIn(), second.signIn()]);

  expect({ answers, takes }).toStrictEqual({
    answers: [{ kind: 'signed-in' }, { kind: 'signed-in' }],
    takes: 1,
  });
});

test('it takes the account once when a player signs in with nothing saved', async () => {
  const ctx = setupTest();
  let takes = 0;

  ctx.signInAs(null);

  const host = createOneGameHost({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      takeDevice: (input) => {
        takes += 1;

        return takes === 1
          ? ctx.ports.game.takeDevice(input)
          : Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const calls = host.openPage().calls;

  ctx.run(host);

  await calls.signIn();

  ctx.signInAs('owner');

  const answer = await calls.signIn();

  expect({ answer, takes }).toStrictEqual({ answer: { kind: 'signed-in' }, takes: 1 });
});

test("it signs nobody out for a yes that was about another account's play", async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const calls = host.openPage().calls;

  ctx.run(host);

  await waitForDoing(calls.watch({ avatarID: 'a' }), 'idle');

  const answer = await calls.signOut({ accountID: 'other', unsentFights: 5 });
  const listed = await calls.listAvatars();

  expect({ answer, listed: listed.length }).toStrictEqual({
    answer: { kind: 'signed-in-since' },
    listed: 1,
  });
});

test('it says that it cannot save while the disk is full, and plays once there is room', async () => {
  const ctx = setupTest();
  const faults: Array<string> = [];
  let isFull = true;

  await ctx.seed();

  const host = createOneGameHost({
    ...ctx.ports,
    faults: {
      recordFault: (fault) => {
        faults.push(fault.kind);
      },
    },
    store: ctx.openStore(() => isFull),
  });

  const calls = host.openPage().calls;
  const items = calls.watch({ avatarID: 'a' });

  ctx.run(host);

  const stopped = await waitForDoing(items, 'stopped');
  const refused = await calls.startStage(ctx.start);

  isFull = false;

  await waitForDoing(items, 'idle');

  const written = await calls.startStage(ctx.start);

  expect({ stopped, refused, written, faults }).toStrictEqual({
    stopped: {
      kind: 'status',
      status: {
        mustSignIn: false,
        mustUpdate: false,
        isOffline: false,
        playsUntilMs: null,
        doing: { kind: 'stopped', reason: 'cannot-save' },
      },
    },
    refused: { kind: 'stopped', reason: 'cannot-save' },
    written: { kind: 'written' },

    // one for opening the save, however often it tries, and one for the tap
    faults: ['cannot-save', 'cannot-save'],
  });
});

test('it starts the absence of a page that hid while another tab played', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const freed = Promise.withResolvers<void>();

  const writer = {
    runIfFree: () => Promise.resolve(false),
    runAsWriter: async (_signal: AbortSignal, run: () => Promise<void>, onWait: () => void) => {
      onWait();

      await freed.promise;
      await run();
    },
  };

  const host = createOneGameHost({ ...ctx.ports, writer });
  const calls = host.openPage().calls;
  const items = calls.watch({ avatarID: 'a' });

  ctx.run(host);

  await waitForDoing(items, 'other-tab-plays');

  await calls.setVisible({ visible: true });
  await calls.setVisible({ visible: false });

  const ignored = await calls.setAfterDefeat({ afterDefeat: 'retry' });

  freed.resolve();

  await waitForDoing(items, 'idle');

  await calls.setVisible({ visible: false });

  const absence = await ctx.readAbsence();

  expect({ ignored, cutoffMs: absence?.cutoffMs }).toStrictEqual({
    ignored: { kind: 'moved' },
    cutoffMs: null,
  });
});

test('it leaves the play of an account that another one replaced', async () => {
  const ctx = setupTest();

  await ctx.seed();

  const host = createOneGameHost(ctx.ports);
  const calls = host.openPage().calls;

  ctx.run(host);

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
    runIfFree: () => Promise.resolve(false),
    runAsWriter: async (_signal: AbortSignal, run: () => Promise<void>, onWait: () => void) => {
      onWait();

      await freed.promise;
      await run();
    },
  };

  const host = createOneGameHost({ ...ctx.ports, writer });
  const calls = host.openPage().calls;
  const items = calls.watch({ avatarID: 'a' });

  ctx.run(host);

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
