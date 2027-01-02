import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { APP_NUMBER } from '@vers/game-contract/constants';
import * as rules from '@vers/rules';
import { buildContent, withStages } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { createMemoryPlayStore } from './index';
import * as storeWriter from './store/create-writer';
import { createOneGameDevice } from './test-utils/create-one-game-device';
import type { OneGamePorts } from './test-utils/types';
import type { PlayPoint, PlayStore } from './types';

function setupTest() {
  const store = createMemoryPlayStore();
  const ready = Promise.withResolvers<void>();

  const controller = new AbortController();

  let time = 10;
  let wake: (() => void) | undefined;
  const unavailable = { kind: 'no-answer' } as const;
  const offline = () => Promise.resolve(unavailable);

  const ports: OneGamePorts = {
    store,
    rulesFiles: {
      prepare: () => Promise.resolve({ kind: 'ready' }),
      load: () => Promise.resolve({ kind: 'loaded', rules }),
    },
    faults: {
      recordFault: () => {
        throw new Error('unexpected fault');
      },
    },
    session: {
      readSession: () =>
        Promise.resolve({ accountID: 'owner', deviceID: 'local', isCurrent: () => true }),
    },
    clock: { now: () => time, schedule: () => () => {}, sleep: () => Promise.resolve() },
    screens: {
      publishChange: () => {},
      publishFrame: () => {},
      publishFight: () => {},
      publishStatus: () => {},
    },
    wakes: {
      subscribe: (onWake) => {
        wake = onWake;

        ready.resolve();

        return () => {
          wake = undefined;
        };
      },
    },
    writer: { runAsWriter: (_signal, run) => run(), runIfFree: () => Promise.resolve(false) },
    game: {
      createSignInNumber: () => Promise.resolve({ kind: 'answered', value: { signInNumber: 1 } }),
      takeDevice: () =>
        Promise.resolve({
          kind: 'answered',
          value: { kind: 'taken', timeLeftMs: null, restoredToMs: null },
        }),
      openAvatar: offline,
      readRecords: offline,
      revealNodes: offline,
      readContent: offline,
      readRulesFile: offline,
      readRewards: offline,
      readGoods: offline,
      readNames: offline,
      prepareGear: offline,
      returnGear: offline,
      createAvatar: offline,
      listAvatars: offline,
      renameAvatar: offline,
      deleteAvatar: offline,
      leaveDevice: offline,
      deliver: offline,
    },
  };

  const device = createOneGameDevice(ports);

  const start = async () => {
    const done = device.run(controller.signal);

    await ready.promise;

    return { done };
  };

  const writePlay = async (
    goodForMs = 1_000_000,
    selected = true,
    timeLeftMs: number | null = null,
  ) => {
    const version = {
      number: 7,
      contentVersion: 'one',
      fileHash: 'file',
      lowestAppNumber: 1,
      goodForMs,
    };

    const identity = {
      accountID: 'owner',
      avatarID: 'a',
      name: 'one',
      historyID: 'h',
      historyAfterID: null,
      way: 'trade',
      mapSeed: 1,
    } as const;

    await store.writeSignIn({
      accountID: 'owner',
      signInNumber: 1,
      nowMs: time,
      timeLeftMs,
      bases: [
        {
          identity,
          play: {
            core: null,
            tipEntryID: null,
            lastLinkID: null,
            playedUntilMs: time,
            openStage: null,
            plan: null,
          },
          sent: {
            lastStoredID: null,
            newsAtMs: time,
            endedBy: null,
            planNumber: 0,
            news: {
              settledID: null,
              isHeld: false,
              askAgainMs: null,
              marks: [],
              versions: [version],
              timeLeftMs: null,
            },
          },
          records: [],
          steps: [],
          notices: [],
        },
      ],
      kept: [],
      notices: [],
    });

    await store.writeContent('one', buildContent());

    await store.writeFacts('a', [
      {
        kind: 'revealed-node',
        id: '0_0',
        seed: '000102030405060708090a0b0c0d0e0f',
        contentsRoll: 7,
      },
    ]);

    if (selected) {
      await store.writePlaying('owner', 'a');
    }
  };

  const replaceBase = async (writer: PlayStore, from: PlayPoint, historyID: string) => {
    const saved = await writer.readAvatar('a');

    if (!saved) {
      throw new Error('Missing avatar');
    }

    const stage = saved.play.openStage;

    const result = await writer.writeBase(from, {
      identity: { ...saved.identity, historyID },
      play: { ...saved.play, openStage: stage && { ...stage, entryID: 'replacement' } },
      sent: saved.sent,
      notices: [],
      records: [],
      steps: [],
      nowMs: time,
      timeLeftMs: null,
    });

    if (result.kind !== 'saved') {
      throw new Error('Replacement failed');
    }
  };

  const setupMovedTap = async () => {
    await writePlay();

    let epoch = 1;

    const session = spyOn(ports.session, 'readSession').mockImplementation(() => {
      const original = epoch;

      return Promise.resolve({
        accountID: 'owner',
        deviceID: 'local',
        isCurrent: () => epoch === original,
      });
    });

    const bind = storeWriter.createWriter;
    const attached = Promise.withResolvers<PlayStore>();

    const hook = spyOn(storeWriter, 'createWriter').mockImplementation((root, id, guard) => {
      const writer = bind(root, id, guard);

      attached.resolve(writer);

      return writer;
    });

    const running = await start();

    hook.mockRestore();

    const writer = await attached.promise;

    return {
      writer,
      advanceSession: () => {
        epoch += 2;
      },
      stop: async () => {
        session.mockRestore();
        controller.abort();

        await running.done;
      },
    };
  };

  // the avatar's play, as an open run of stages shows it
  const readRun = async () => {
    const saved = await store.readAvatar('a');

    const key = { kind: 'node', id: '0_0' } as const;

    const records = await store.readRecords('a', [key]);

    invariant(saved && saved.play.core !== null);

    const core = rules.readCore(saved.play.core);
    const node = records.read(key);

    invariant(typeof node === 'object' && node !== null && 'isCleared' in node);

    return {
      stageID: core.openStage?.id ?? null,
      nextStage: core.runBreak?.nextStage ?? null,
      closes: saved.summary.closes.length,
      repeats: saved.play.plan?.repeats ?? null,
      isCleared: node['isCleared'],
    };
  };

  // starts the device on a run of three stages, with one, two and three wolves in each wave
  const startStaged = async (choice: 'go-on' | 'wait') => {
    await writePlay();

    await store.writeContent('one', withStages(buildContent(), [1, 2, 3]));

    const running = await start();

    onTestFinished(async () => {
      controller.abort();

      await running.done;
    });

    await device.setAtBreak(choice);
  };

  return {
    readRun,
    startStaged,
    setupMovedTap,
    replaceBase,
    tap: {
      avatarID: 'a',
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    } as const,
    ready: ready.promise,
    device,
    store,
    ports,
    controller,
    start,
    writePlay,
    elapse: (elapsedMs: number) => {
      time += elapsedMs;
    },
    advance: (elapsedMs: number) => {
      time += elapsedMs;
      wake?.();
    },
  };
}

test('it says that the app is too old on an outdated delivery and retains the unsent start', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const update = Promise.withResolvers<void>();

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishStatus: (status) => {
        if (status.mustUpdate) {
          update.resolve();
        }
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: (input) => {
        if (input.links.length > 0) {
          return Promise.resolve({ kind: 'app-outdated' });
        }

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await ctx.ready;

    const start = await device.startStage(ctx.tap);

    expect(start.kind).toBe('written');

    await device.askForNews();

    await update.promise;

    const saved = await ctx.store.readAvatar('a');

    expect(saved?.play.lastLinkID).toBeString();
    expect(saved?.sent.lastStoredID).toBeNull();
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test.each(['revealNodes', 'readContent'] as const)(
  'it says that the app is too old when the game answers %s so',
  async (call) => {
    const ctx = setupTest();

    await ctx.writePlay();

    const saved = await ctx.store.readAvatar('a');

    const news = saved?.sent.news;
    const version = news?.versions[0];

    invariant(news && version, 'the saved play has a version');

    const update = Promise.withResolvers<string>();

    const device = createOneGameDevice({
      ...ctx.ports,
      screens: {
        ...ctx.ports.screens,
        publishStatus: (status) => {
          if (status.mustUpdate) {
            update.resolve('asked');
          }
        },
      },
      game: {
        ...ctx.ports.game,
        readRecords: () =>
          Promise.resolve({ kind: 'answered', value: { kind: 'page', records: [], nextID: null } }),
        deliver: () =>
          Promise.resolve({
            kind: 'answered',
            value: {
              lastStoredID: null,
              planNumber: 0,
              news: { ...news, versions: [{ ...version, number: 8, contentVersion: 'two' }] },
              outcome: { kind: 'landed' },
            },
          }),
        [call]: () => Promise.resolve({ kind: 'app-outdated' }),
      },
    });

    const done = device.run(ctx.controller.signal);

    const asked = await update.promise;

    ctx.controller.abort();

    await done;

    expect(asked).toBe('asked');
  },
);

test('it refuses a start once all advertised versions have expired, and the server may still take play', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  ctx.advance(1_000_001);

  const running = await ctx.start();

  try {
    const result = await ctx.device.startStage(ctx.tap);

    expect(result).toStrictEqual({ kind: 'refused', reason: 'update-needed' });

    expect(ctx.device.readStatus()).toStrictEqual({
      mustSignIn: false,
      mustUpdate: false,
      isOffline: true,
      playsUntilMs: null,
      doing: { kind: 'stopped', reason: 'update-needed' },
    });
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it prepares the newest compatible version received during delivery', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const saved = await ctx.store.readAvatar('a');

  const news = saved?.sent.news;
  const version = news?.versions[0];

  invariant(news && version, 'the saved play has a version');

  const prepared: Array<number> = [];
  const changed = Promise.withResolvers<void>();

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishChange: () => {
        changed.resolve();
      },
    },
    rulesFiles: {
      ...ctx.ports.rulesFiles,
      prepare: (row) => {
        prepared.push(row.number);

        return Promise.resolve({ kind: 'ready' });
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: {
              ...news,
              versions: [
                { ...version, number: 9, lowestAppNumber: APP_NUMBER + 1 },
                { ...version, number: 8, contentVersion: 'two' },
                version,
              ],
            },
            outcome: { kind: 'landed' },
          },
        }),
      readContent: () => Promise.resolve({ kind: 'answered', value: buildContent() }),
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await changed.promise;

    expect(prepared).toStrictEqual([8]);

    await device.startStage(ctx.tap);

    const started = await ctx.store.readAvatar('a');

    expect(started?.play.openStage?.version.number).toBe(8);
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it stops the first run before resuming on the retained store', async () => {
  const ctx = setupTest();

  const running = await ctx.start();

  try {
    const account = await ctx.store.readAccount('owner');

    expect(account?.signInNumber).toBe(1);
  } finally {
    ctx.controller.abort();

    await running.done;
  }

  const controller = new AbortController();

  const started = Promise.withResolvers<void>();

  const second = createOneGameDevice({
    ...ctx.ports,
    wakes: {
      subscribe: () => {
        started.resolve();

        return () => {};
      },
    },
  });

  const done = second.run(controller.signal);

  await started.promise;

  controller.abort();

  await done;

  expect(second.readStatus().doing.kind).toBe('signed-out');
});

test('it saves an opening under the loaded rules and closes offline without issuing payment', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    const answer = await ctx.device.startStage({
      avatarID: 'a',
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    });

    expect(answer).toStrictEqual({ kind: 'written' });

    const open = await ctx.store.readAvatar('a');

    expect(open?.play.openStage?.version.number).toBe(7);

    ctx.advance(6000);

    const leave = await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });

    expect(leave).toStrictEqual({ kind: 'written' });

    const saved = await ctx.store.readAvatar('a');

    expect(saved?.summary.closes.map((close) => close.state)).toStrictEqual(['unsent']);
    expect(saved?.play.plan?.repeats).toBeNull();
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it keeps a stored close through a restart until the complete reward scan matches', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    await ctx.device.startStage({
      avatarID: 'a',
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    });

    ctx.advance(6000);

    await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });
  } finally {
    ctx.controller.abort();

    await running.done;
  }

  const saved = await ctx.store.readAvatar('a');

  const close = saved?.summary.closes[0];
  const news = saved?.sent.news;

  invariant(close && news, 'the time offline closed a stage');

  const cursors: Array<string | null> = [];
  const published = Promise.withResolvers<void>();

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishChange: () => {
        published.resolve();
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: saved.play.lastLinkID,
            planNumber: 0,
            news: { ...news, settledID: close.entryID },
            outcome: { kind: 'landed' },
          },
        }),
      readRewards: (input) => {
        expect(input.avatarID).toBe('a');

        cursors.push(input.cursor);

        return Promise.resolve({
          kind: 'answered',
          value:
            cursors.length === 2
              ? { kind: 'restart' }
              : {
                  kind: 'page',
                  rewards: [{ entryID: close.entryID, xp: 7, items: [], counts: [] }],
                  nextCursor: input.cursor === null ? 'next' : null,
                },
        });
      },
    },
  });

  const controller = new AbortController();

  const done = device.run(controller.signal);

  try {
    await published.promise;

    expect(cursors).toStrictEqual([null, 'next']);

    const pending = await ctx.store.readAvatar('a');

    expect(pending?.summary.closes[0]?.state).toBe('stored');

    await device.askForNews();

    expect(cursors).toStrictEqual([null, 'next', null, 'next']);

    const paid = await ctx.store.readAvatar('a');

    expect(paid?.summary.closes).toStrictEqual([]);
  } finally {
    controller.abort();

    await done;
  }
});

test('it closes a finished fight once and ends its repeat when the player leaves after it', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    const answer = await ctx.device.startStage({
      avatarID: 'a',
      run: { kind: 'start', nodeID: '0_0', activityID: 'map-fight' },
      leavesStageID: null,
    });

    expect(answer).toStrictEqual({ kind: 'written' });

    const open = await ctx.store.readAvatar('a');

    expect(open?.play.openStage?.version.number).toBe(7);

    ctx.advance(8000);

    const flush = await ctx.device.sendAll();

    expect(flush).toStrictEqual({ kind: 'no-answer' });

    const closed = await ctx.store.readAvatar('a');

    expect(closed?.play.openStage).toBeNull();

    const leave = await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });

    expect(leave).toStrictEqual({ kind: 'written' });

    const saved = await ctx.store.readAvatar('a');

    expect(saved?.summary.closes.map((close) => close.state)).toStrictEqual(['unsent']);
    expect(saved?.play.plan?.repeats).toBeNull();
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

// 63
test('it goes on with its repeat when a page leaves a run on another node', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  await ctx.device.startStage(ctx.tap);

  ctx.advance(8000);

  await ctx.device.sendAll();

  const leave = await ctx.device.leaveStage({ avatarID: 'a', stageID: '1_0:0:0' });
  const saved = await ctx.store.readAvatar('a');

  expect({ leave, repeats: saved?.play.plan?.repeats?.nodeID }).toStrictEqual({
    leave: { kind: 'refused', reason: 'another-fight-is-open' },
    repeats: '0_0',
  });
});

test('it refuses a start of an activity that the content no longer has', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const content = buildContent();

  await ctx.store.writeContent('one', {
    ...content,
    activities: content.activities.filter((activity) => activity.id !== 'map-fight'),
  });

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  const answer = await ctx.device.startStage(ctx.tap);

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'unknown-activity' });
});

test('it keeps its repeat while the newest content, which may have the activity, is not here', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const seeded = await ctx.store.readAvatar('a');

  const news = seeded?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  const content = buildContent();

  await ctx.store.writeContent('two', {
    ...content,
    activities: content.activities.filter((activity) => activity.id !== 'map-fight'),
  });

  let versions = [version];

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions },
            outcome: { kind: 'landed' },
          },
        }),
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await ctx.ready;

  await device.startStage(ctx.tap);

  ctx.elapse(8000);

  versions = [
    { ...version, number: 9, contentVersion: 'three' },
    { ...version, number: 8, contentVersion: 'two' },
  ];

  await device.sendAll();

  ctx.elapse(8000);

  await device.sendAll();

  const saved = await ctx.store.readAvatar('a');

  expect(saved?.play.plan?.repeats).toStrictEqual(ctx.tap.run);
});

test('it ends its repeat when the newest content no longer has the activity', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const seeded = await ctx.store.readAvatar('a');

  const news = seeded?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  const content = buildContent();

  await ctx.store.writeContent('two', {
    ...content,
    activities: content.activities.filter((activity) => activity.id !== 'map-fight'),
  });

  let live = version;

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions: [live] },
            outcome: { kind: 'landed' },
          },
        }),
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await ctx.ready;

  await device.startStage(ctx.tap);

  // the fight has ended by then, and the next one hasn't begun
  ctx.elapse(8000);

  live = { ...version, number: 8, contentVersion: 'two' };

  await device.sendAll();

  ctx.elapse(8000);

  await device.sendAll();

  const saved = await ctx.store.readAvatar('a');

  expect({
    doing: device.readStatus().doing,
    closes: saved?.summary.closes.map((close) => close.state),
    repeats: saved?.play.plan?.repeats,
  }).toStrictEqual({ doing: { kind: 'idle' }, closes: ['unsent'], repeats: null });
});

// its stages take 7.5, 10 and 12.5 seconds, each with 5 seconds before its fight
test('it goes on through each stage of a run by itself, and clears the node with the last', async () => {
  const ctx = setupTest();

  await ctx.startStaged('go-on');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(20_000);

  await ctx.device.sendAll();

  const during = await ctx.readRun();

  ctx.elapse(12_000);

  await ctx.device.sendAll();

  const after = await ctx.readRun();

  expect({ during, after }).toStrictEqual({
    during: {
      stageID: null,
      nextStage: 2,
      closes: 2,
      repeats: ctx.tap.run,
      isCleared: false,
    },
    after: { stageID: null, nextStage: null, closes: 3, repeats: ctx.tap.run, isCleared: true },
  });
});

test('it waits at a break for as long as the player is away, and goes on from the tap', async () => {
  const ctx = setupTest();

  await ctx.startStaged('wait');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(600_000);

  await ctx.device.sendAll();

  const waiting = await ctx.readRun();

  const doing = ctx.device.readStatus().doing;

  const answer = await ctx.device.startStage({
    avatarID: 'a',
    run: { kind: 'next' },
    leavesStageID: null,
  });

  const going = await ctx.readRun();
  const saved = await ctx.store.readAvatar('a');

  const run = ctx.tap.run;

  expect({ waiting, doing, answer, going, fromMs: saved?.play.playedUntilMs }).toStrictEqual({
    waiting: { stageID: null, nextStage: 1, closes: 1, repeats: run, isCleared: false },
    doing: { kind: 'idle' },
    answer: { kind: 'written' },
    going: { stageID: '0_0:0:1', nextStage: null, closes: 1, repeats: run, isCleared: false },
    fromMs: 600_010 + 5000,
  });
});

test('it goes on from now, and not from the break, when the player stops waiting', async () => {
  const ctx = setupTest();

  await ctx.startStaged('wait');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(600_000);

  await ctx.device.sendAll();
  await ctx.device.setAtBreak('go-on');

  ctx.elapse(6000);

  await ctx.device.sendAll();

  const run = await ctx.readRun();

  expect(run).toStrictEqual({
    stageID: '0_0:0:1',
    nextStage: null,
    closes: 1,
    repeats: ctx.tap.run,
    isCleared: false,
  });
});

test('it ends a run at a break for the player, and keeps the stage that was won', async () => {
  const ctx = setupTest();

  await ctx.startStaged('wait');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(8000);

  await ctx.device.sendAll();

  const answer = await ctx.device.endRun({ avatarID: 'a' });
  const again = await ctx.device.endRun({ avatarID: 'a' });
  const run = await ctx.readRun();

  expect({ answer, again, run }).toStrictEqual({
    answer: { kind: 'written' },
    again: { kind: 'refused', reason: 'run-at-break' },
    run: { stageID: null, nextStage: null, closes: 1, repeats: null, isCleared: false },
  });
});

test.each([
  ['in its second stage', 14_000, '0_0:0:1', 2],
  ['at its break', 8000, '0_0:0:0', 1],
] as const)('it ends a run that the player leaves %s', async (_, elapsedMs, stageID, closes) => {
  const ctx = setupTest();

  await ctx.startStaged('go-on');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(elapsedMs);

  await ctx.device.sendAll();

  const answer = await ctx.device.leaveStage({ avatarID: 'a', stageID });

  ctx.elapse(60_000);

  await ctx.device.sendAll();

  const run = await ctx.readRun();

  expect({ answer, run }).toStrictEqual({
    answer: { kind: 'written' },
    run: { stageID: null, nextStage: null, closes, repeats: null, isCleared: false },
  });
});

test.each([
  ['wait', { kind: 'refused', reason: 'run-at-break' }, null, 1],
  ['go-on', { kind: 'written' }, '0_0:1:0', null],
] as const)(
  'it answers a new start at a break, in a run that is to %s, with %j',
  async (choice, expected, stageID, nextStage) => {
    const ctx = setupTest();

    await ctx.startStaged(choice);
    await ctx.device.startStage(ctx.tap);

    ctx.elapse(8000);

    await ctx.device.sendAll();

    const answer = await ctx.device.startStage(ctx.tap);
    const run = await ctx.readRun();

    expect({ answer, run }).toStrictEqual({
      answer: expected,
      run: { stageID, nextStage, closes: 1, repeats: ctx.tap.run, isCleared: false },
    });
  },
);

test('it ends a run on rules that the game still takes, when the fight before it closes on older ones', async () => {
  const ctx = setupTest();
  const content = withStages(buildContent(), [1, 2, 3]);

  await ctx.writePlay();
  await ctx.store.writeContent('one', content);
  await ctx.store.writeContent('two', content);

  const seeded = await ctx.store.readAvatar('a');

  const news = seeded?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions: [{ ...version, number: 8, contentVersion: 'two' }] },
            outcome: { kind: 'landed' },
          },
        }),
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await ctx.ready;

  await device.startStage(ctx.tap);
  await device.sendAll();

  ctx.elapse(8000);

  const answer = await device.startStage({ ...ctx.tap, leavesStageID: '0_0:0:0' });
  const links = await ctx.store.readUnsent('a');

  const entries = links.flatMap((link) =>
    link.kind === 'entry' ? [[link.entry.kind, link.entry.version]] : [],
  );

  expect(answer).toStrictEqual({ kind: 'written' });

  expect(entries).toStrictEqual([
    ['open-stage', 7],
    ['close-stage', 7],
    ['end-run', 8],
    ['open-stage', 8],
  ]);
});

test('it ends its run when the newest content no longer has the next stage', async () => {
  const ctx = setupTest();

  await ctx.writePlay();
  await ctx.store.writeContent('one', withStages(buildContent(), [1, 2, 3]));
  await ctx.store.writeContent('two', buildContent());

  const seeded = await ctx.store.readAvatar('a');

  const news = seeded?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  let live = version;

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions: [live] },
            outcome: { kind: 'landed' },
          },
        }),
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await ctx.ready;

  await device.startStage(ctx.tap);

  ctx.elapse(8000);

  live = { ...version, number: 8, contentVersion: 'two' };

  await device.sendAll();

  ctx.elapse(8000);

  await device.sendAll();

  const run = await ctx.readRun();

  expect(run).toStrictEqual({
    stageID: null,
    nextStage: null,
    closes: 1,
    repeats: null,
    isCleared: false,
  });
});

test('it tells the pages when the player changes what a defeat does', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  const change = spyOn(ctx.ports.screens, 'publishChange');

  await ctx.device.setAfterDefeat('retry');

  expect(change.mock.calls).toStrictEqual([['a']]);
});

test('it asks for the content of a new avatar again at once when the first call fails', async () => {
  const ctx = setupTest();

  const news = {
    settledID: null,
    isHeld: false,
    askAgainMs: null,
    marks: [],
    versions: [
      {
        number: 7,
        contentVersion: 'one',
        fileHash: 'file',
        lowestAppNumber: 1,
        goodForMs: 1_000_000,
      },
    ],
    timeLeftMs: null,
  };

  let asked = 0;

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      openAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'opened',
            name: 'one',
            way: 'trade',
            mapSeed: 1,
            historyID: 'h',
            historyAfterID: null,
            lastStoredID: null,
            tipEntryID: null,
            core: null,
            openStage: null,
            storedIDs: [],
            gear: [],
            plan: null,
            sinceLastLinkMs: null,
            news,
          },
        }),
      readRecords: () =>
        Promise.resolve({ kind: 'answered', value: { kind: 'page', records: [], nextID: null } }),
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: { lastStoredID: null, planNumber: 0, news, outcome: { kind: 'landed' } },
        }),
      readContent: () => {
        asked += 1;

        if (asked === 1) {
          return Promise.resolve({ kind: 'no-answer' });
        }

        return Promise.resolve({ kind: 'answered', value: buildContent() });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await waitFor(() => {
    expect(device.readStatus().doing.kind).toBe('idle');
  });

  await device.chooseAvatar('a');

  // no timer runs in this test, so nothing but the opening itself can ask again
  await waitFor(async () => {
    const saved = await ctx.store.readContent('one');

    expect(saved).toStrictEqual(buildContent());
  });
});

test('it asks for new content again within seconds when the call after a delivery fails', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const saved = await ctx.store.readAvatar('a');

  const news = saved?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  let asked = 0;

  const device = createOneGameDevice({
    ...ctx.ports,
    clock: {
      ...ctx.ports.clock,

      // a wait of a few seconds passes at once here, and a longer one never does
      schedule: (run, delayMs) => {
        const timer = delayMs <= 5000 ? setTimeout(run, 0) : undefined;

        return () => {
          clearTimeout(timer);
        };
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions: [{ ...version, number: 8, contentVersion: 'two' }] },
            outcome: { kind: 'landed' },
          },
        }),
      readContent: () => {
        asked += 1;

        if (asked === 1) {
          return Promise.resolve({ kind: 'no-answer' });
        }

        return Promise.resolve({ kind: 'answered', value: buildContent() });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await waitFor(async () => {
    const content = await ctx.store.readContent('two');

    expect(content).toStrictEqual(buildContent());
  });
});

test('it asks at once for the rules of an avatar that a game with no version yet opened', async () => {
  const ctx = setupTest();

  const news = {
    settledID: null,
    isHeld: false,
    askAgainMs: null,
    marks: [],
    versions: [
      {
        number: 7,
        contentVersion: 'one',
        fileHash: 'file',
        lowestAppNumber: 1,
        goodForMs: 1_000_000,
      },
    ],
    timeLeftMs: null,
  };

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      openAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'opened',
            name: 'one',
            way: 'trade',
            mapSeed: 1,
            historyID: 'h',
            historyAfterID: null,
            lastStoredID: null,
            tipEntryID: null,
            core: null,
            openStage: null,
            storedIDs: [],
            gear: [],
            plan: null,
            sinceLastLinkMs: null,
            news: { ...news, askAgainMs: 1000, versions: [] },
          },
        }),
      readRecords: () =>
        Promise.resolve({ kind: 'answered', value: { kind: 'page', records: [], nextID: null } }),
      deliver: () =>
        Promise.resolve({
          kind: 'answered',
          value: { lastStoredID: null, planNumber: 0, news, outcome: { kind: 'landed' } },
        }),
      readContent: () => Promise.resolve({ kind: 'answered', value: buildContent() }),
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    ctx.controller.abort();

    await done;
  });

  await waitFor(() => {
    expect(device.readStatus().doing.kind).toBe('idle');
  });

  await device.chooseAvatar('a');

  // no timer runs in this test, so nothing but the opening itself can ask again
  await waitFor(async () => {
    const saved = await ctx.store.readContent('one');

    expect(saved).toStrictEqual(buildContent());
  });
});

test('it asks again within seconds for an avatar that opened while another one sent', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const saved = await ctx.store.readAvatar('a');

  const news = saved?.sent.news;
  const version = news?.versions[0];

  invariant(news && version);

  const own = { ...news, versions: [{ ...version, number: 8, contentVersion: 'two' }] };
  const other = { ...news, versions: [{ ...version, number: 9, contentVersion: 'three' }] };
  const loading = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  let asked = 0;

  const device = createOneGameDevice({
    ...ctx.ports,
    clock: {
      ...ctx.ports.clock,

      // a wait of a few seconds passes at once here, and a longer one never does
      schedule: (run, delayMs) => {
        const timer = delayMs <= 5000 ? setTimeout(run, 0) : undefined;

        return () => {
          clearTimeout(timer);
        };
      },
    },
    game: {
      ...ctx.ports.game,
      openAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'opened',
            name: 'two',
            way: 'trade',
            mapSeed: 1,
            historyID: 'h2',
            historyAfterID: null,
            lastStoredID: null,
            tipEntryID: null,
            core: null,
            openStage: null,
            storedIDs: [],
            gear: [],
            plan: null,
            sinceLastLinkMs: null,
            news: other,
          },
        }),
      readRecords: () =>
        Promise.resolve({ kind: 'answered', value: { kind: 'page', records: [], nextID: null } }),
      deliver: (input) =>
        Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: null,
            planNumber: 0,
            news: input.avatarID === 'a' ? own : other,
            outcome: { kind: 'landed' },
          },
        }),
      readContent: async (input) => {
        if (input.contentVersion === 'two') {
          loading.resolve();

          await held.promise;
        } else {
          asked += 1;

          if (asked === 1) {
            return { kind: 'no-answer' };
          }
        }

        return { kind: 'answered', value: buildContent() };
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  onTestFinished(async () => {
    held.resolve();
    ctx.controller.abort();

    await done;
  });

  await loading.promise;

  await device.chooseAvatar('b');

  held.resolve();

  await waitFor(async () => {
    const content = await ctx.store.readContent('three');

    expect(content).toStrictEqual(buildContent());
  });
});

test('it asks around clears and caches only facts game returns', async () => {
  const ctx = setupTest();
  let settled = false;
  let attempts = 0;
  let requested: ReadonlyArray<string> = [];

  const fact = {
    kind: 'revealed-node',
    id: '4_0',
    seed: '000102030405060708090a0b0c0d0e0f',
    contentsRoll: 7,
  } as const;

  const version = {
    number: 7,
    contentVersion: 'one',
    fileHash: 'file',
    lowestAppNumber: 1,
    goodForMs: 1_000_000,
  };

  const device = createOneGameDevice({
    ...ctx.ports,
    game: {
      ...ctx.ports.game,
      readContent: () => Promise.resolve({ kind: 'answered', value: buildContent() }),
      openAvatar: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'opened',
            name: 'one',
            way: 'trade',
            mapSeed: 1,
            historyID: 'h',
            historyAfterID: null,
            lastStoredID: 'paid',
            tipEntryID: 'paid',
            core: null,
            openStage: null,
            storedIDs: [],
            gear: [],
            plan: null,
            sinceLastLinkMs: null,
            news: {
              settledID: null,
              isHeld: false,
              askAgainMs: null,
              marks: [],
              versions: [version],
              timeLeftMs: null,
            },
          },
        }),
      deliver: () => {
        settled = true;

        return Promise.resolve({
          kind: 'answered',
          value: {
            lastStoredID: 'paid',
            planNumber: 0,
            news: {
              settledID: 'paid',
              isHeld: false,
              askAgainMs: null,
              marks: [],
              versions: [version],
              timeLeftMs: null,
            },
            outcome: { kind: 'landed' },
          },
        });
      },
      readRecords: (input) =>
        Promise.resolve({
          kind: 'answered',
          value: {
            kind: 'page',
            records: [
              {
                key: { kind: 'node', id: settled && input.lastStoredID === 'paid' ? '4_0' : '2_0' },
                value: { shape: 7, starts: 1, isCleared: true },
              },
              {
                key: { kind: 'node', id: '0_2' },
                value: { shape: 7, starts: 1, isCleared: false },
              },
            ],
            nextID: null,
          },
        }),
      revealNodes: (input) => {
        requested = input.nodeIDs;

        if (settled) {
          attempts += 1;

          if (attempts === 1) {
            return Promise.resolve({ kind: 'no-answer' });
          }

          return Promise.resolve({ kind: 'answered', value: [{ ...fact, id: '6_0' }] });
        }

        return Promise.resolve({ kind: 'answered', value: [fact] });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await ctx.ready;

    await device.chooseAvatar('a');

    expect(requested).toContain('4_0');
    expect(requested).toContain('0_0');
    expect(requested).not.toContain('0_4');

    const origin = { kind: 'revealed-node', id: '0_0' } as const;

    const reader = await ctx.store.readFacts('a', [fact, origin]);

    expect(reader.read(fact)).toStrictEqual(fact);
    expect(reader.read(origin)).toBeUndefined();

    await device.askForNews();

    expect(requested).toContain('6_0');

    const next = { ...origin, id: '6_0' };

    const before = await ctx.store.readFacts('a', [next]);

    expect(before.read(next)).toBeUndefined();

    await device.askForNews();

    const after = await ctx.store.readFacts('a', [next]);

    expect(after.read(next)).toStrictEqual({
      ...fact,
      id: '6_0',
    });

    await device.askForNews();

    expect(attempts).toBe(2);
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it records absence and acknowledges only displayed IDs on the active writer', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  const point = { avatarID: 'a', historyID: 'h', lastLinkID: null };

  try {
    const hidden = await ctx.device.writeAbsence(point, 10);

    expect(hidden.kind).toBe('saved');

    await ctx.device.startStage(ctx.tap);

    ctx.elapse(6000);

    await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });

    const away = await ctx.store.readAvatar('a');

    const close = away?.summary.closes[0];

    invariant(close, 'leaving the stage closed it');

    expect(close.seen).toBeFalse();

    const latest = { ...point, lastLinkID: away.play.lastLinkID };

    await ctx.device.writeReturn(latest, 6010);
    await ctx.device.writeAbsence(latest, 6010);

    const foreign = await ctx.device.acknowledgeCloses({ ...point, historyID: 'old' }, [
      close.entryID,
    ]);

    expect(foreign.kind).toBe('moved');

    await ctx.device.acknowledgeCloses(point, [close.entryID]);

    const saved = await ctx.store.readAvatar('a');

    expect(saved?.summary.closes[0]).toMatchObject({ seen: true, state: 'unsent' });
  } finally {
    ctx.controller.abort();

    await running.done;
  }

  const stopped = await ctx.device.writeReturn(point, 6010);

  expect(stopped.kind).toBe('moved');
});

test('it waits for a delayed close and an outstanding delivery before confirming sendAll', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const saving = Promise.withResolvers<void>();
  const resume = Promise.withResolvers<void>();
  const waiting = Promise.withResolvers<void>();
  const reply = Promise.withResolvers<void>();
  let delay = false;
  const rewards = Promise.withResolvers<void>();
  const ids: Array<string> = [];

  const device = createOneGameDevice({
    ...ctx.ports,
    rulesFiles: {
      ...ctx.ports.rulesFiles,
      load: async () => {
        if (delay) {
          saving.resolve();

          await resume.promise;
        }

        return { kind: 'loaded', rules };
      },
    },
    game: {
      ...ctx.ports.game,
      readRewards: async () => {
        await rewards.promise;

        return { kind: 'no-answer' };
      },
      deliver: async (input) => {
        waiting.resolve();

        await reply.promise;

        const last = input.links.at(-1);
        let lastStoredID = input.afterID;

        if (last) {
          lastStoredID = last.kind === 'entry' ? last.entry.id : last.step.id;
        }

        if (lastStoredID !== null) {
          ids.push(lastStoredID);
        }

        return {
          kind: 'answered',
          value: {
            lastStoredID,
            planNumber: 0,
            outcome: { kind: 'landed' },
            news: {
              settledID: null,
              versions: [],
              marks: [],
              timeLeftMs: null,
              isHeld: false,
              askAgainMs: null,
            },
          },
        };
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await waiting.promise;

    await device.startStage(ctx.tap);

    ctx.elapse(6000);

    delay = true;

    const leaving = device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });

    await saving.promise;

    const flush = device.sendAll();

    resume.resolve();

    await leaving;

    const closed = await ctx.store.readAvatar('a');

    expect(closed?.summary.closes[0]?.state).toBe('unsent');

    reply.resolve();

    const result = await flush;

    expect(result.kind).toBe('sent');
    expect(ids.at(-1)).toBe(closed?.play.lastLinkID ?? undefined);
  } finally {
    rewards.resolve();
    resume.resolve();
    reply.resolve();
    ctx.controller.abort();

    await done;
  }
});

test('it refuses to open an unsaved avatar during a fight and shows catch-up progress', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const statuses: Array<string> = [];

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishStatus: (status) => {
        statuses.push(status.doing.kind);
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await ctx.ready;

    await device.startStage(ctx.tap);

    const refused = await device.chooseAvatar('b');

    expect(refused).toStrictEqual({ kind: 'refused', reason: 'another-avatar-is-playing' });

    ctx.advance(120_000);

    await device.askForNews();
    await device.setAfterDefeat('retry');

    expect(statuses).toContain('catching-up');
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it increases the retry interval after unanswered deliveries', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const first = Promise.withResolvers<() => void>();
  const second = Promise.withResolvers<number>();
  let delay = 0;

  const device = createOneGameDevice({
    ...ctx.ports,
    clock: {
      ...ctx.ports.clock,
      schedule: (fire, delayMs) => {
        if (delayMs > 100) {
          if (delay === 0) {
            delay = delayMs;

            first.resolve(fire);
          } else {
            second.resolve(delayMs);
          }
        }

        return () => {};
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    const retry = await first.promise;

    retry();

    const next = await second.promise;

    expect(next).toBeGreaterThan(delay);
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it sends the fights of a catch-up together once it ends', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const deliveries: Array<number> = [];

  const device = createOneGameDevice({
    ...ctx.ports,
    clock: {
      ...ctx.ports.clock,

      // play goes on, and no wait between two requests ends by itself
      schedule: (fire, delayMs) => {
        const timer = delayMs <= 100 ? setTimeout(fire, 0) : undefined;

        return () => {
          clearTimeout(timer);
        };
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: (input) => {
        deliveries.push(input.links.length);

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await ctx.ready;

    await device.startStage(ctx.tap);

    ctx.elapse(600_000);

    // at least a fight for each 10 seconds, with a link for its start and its end
    await waitFor(() => {
      expect(deliveries.at(-1)).toBeGreaterThan(120);
    });

    // the fights of the last minute, which is no catch-up, each go at once
    expect(deliveries.length).toBeLessThan(15);
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it starts over a missing pinned file only for the matching stage and charges from now', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const initial = await ctx.store.readAvatar('a');

  const news = initial?.sent.news;
  const pinned = news?.versions[0];

  invariant(news && pinned, 'the saved play has a version');

  let missing = false;

  const device = createOneGameDevice({
    ...ctx.ports,
    rulesFiles: {
      ...ctx.ports.rulesFiles,
      load: (number) => {
        if (missing && number === pinned.number) {
          return Promise.resolve({ kind: 'not-here' });
        }

        return Promise.resolve({ kind: 'loaded', rules });
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: () => {
        if (!missing) {
          return Promise.resolve({ kind: 'no-answer' });
        }

        return Promise.resolve({
          kind: 'answered',
          value: {
            outcome: { kind: 'landed' },
            lastStoredID: null,
            planNumber: 0,
            news: { ...news, versions: [{ ...pinned, number: 8 }] },
          },
        });
      },
    },
  });

  const done = device.run(ctx.controller.signal);

  try {
    await ctx.ready;

    await device.startStage(ctx.tap);

    missing = true;

    ctx.elapse(12_000);

    await device.askForNews();

    const stale = await device.startStage({ ...ctx.tap, leavesStageID: 'stale' });
    const result = await device.startStage({ ...ctx.tap, leavesStageID: '0_0:0:0' });
    const saved = await ctx.store.readAvatar('a');
    const links = await ctx.store.readUnsent('a');

    expect(stale).toStrictEqual({ kind: 'refused', reason: 'another-fight-is-open' });
    expect(result.kind).toBe('written');
    expect(saved?.play.playedUntilMs).toBe(17_010);
    expect(saved?.play.openStage?.version.number).toBe(8);
    expect(saved?.summary.closes).toBeEmpty();

    expect(links.map((link) => link.kind === 'entry' && link.entry.role)).toStrictEqual([
      'opens',
      'opens',
    ]);
  } finally {
    ctx.controller.abort();

    await done;
  }
});

test('it refuses the second simultaneous start and stale visibility writes', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    const starts = await Promise.all([
      ctx.device.startStage(ctx.tap),
      ctx.device.startStage(ctx.tap),
    ]);

    const point = { avatarID: 'a', historyID: 'h', lastLinkID: null };

    const stale = await ctx.device.writeAbsence(point, 10);
    const wrong = await ctx.device.writeReturn({ ...point, avatarID: 'b' }, 10);
    const links = await ctx.store.readUnsent('a');

    expect(starts).toStrictEqual([
      { kind: 'written' },
      { kind: 'refused', reason: 'another-fight-is-open' },
    ]);

    expect(stale.kind).toBe('moved');
    expect(wrong.kind).toBe('moved');
    expect(links).toHaveLength(1);
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it waits for each previous run to stop when two restarts are requested together', async () => {
  const ctx = setupTest();
  let writers = 0;
  let peak = 0;
  const second = Promise.withResolvers<void>();
  let runs = 0;

  const device = createOneGameDevice({
    ...ctx.ports,
    writer: {
      runIfFree: () => Promise.resolve(false),
      runAsWriter: async (_signal, run) => {
        writers++;
        peak = Math.max(peak, writers);

        if (++runs === 2) {
          second.resolve();
        }

        try {
          await run();
        } finally {
          writers--;
        }
      },
    },
  });

  const first = device.run(ctx.controller.signal);

  const next = new AbortController();
  const last = new AbortController();

  await ctx.ready;

  const again = device.run(next.signal);
  const final = device.run(last.signal);

  ctx.controller.abort();

  await second.promise;

  next.abort();
  last.abort();

  await Promise.all([first, again, final]);

  expect(peak).toBe(1);
});

test.each(['retry', 'stop'] as const)(
  'it reproduces eight hours of defeats with %s across delayed wakes and a cold restart',
  async (afterDefeat) => {
    const play = async (wakes: Array<number>, restart: boolean) => {
      const ctx = setupTest();

      await ctx.writePlay(86_400_000);

      const content = buildContent();

      await ctx.store.writeContent(
        'one',
        buildContent({
          ...content,
          activities: content.activities.map((activity) => ({
            ...activity,
            startCostMs: 1_800_000,
          })),
          encounter: {
            ...content.encounter,
            archetypes: content.encounter.archetypes.map((enemy) =>
              Object.assign(structuredClone(enemy), {
                baseLife: 1_000_000,
                skills: [
                  { id: 'weapon', leastMilli: 1_000_000, mostMilli: 1_000_000, attackMs: 1000 },
                ],
              }),
            ),
          },
        }),
      );

      const running = await ctx.start();

      try {
        await ctx.device.setAfterDefeat(afterDefeat);
        await ctx.device.startStage(ctx.tap);

        ctx.elapse(1_800_500);

        await ctx.device.sendAll();

        if (!restart) {
          for (const elapsedMs of wakes) {
            ctx.elapse(elapsedMs);

            await ctx.device.sendAll();
          }
        }
      } finally {
        ctx.controller.abort();

        await running.done;
      }

      if (restart) {
        ctx.elapse(26_999_500);

        const ready = Promise.withResolvers<void>();

        const device = createOneGameDevice({
          ...ctx.ports,
          wakes: {
            subscribe: () => {
              ready.resolve();

              return () => {};
            },
          },
        });

        const controller = new AbortController();

        const done = device.run(controller.signal);

        try {
          await ready.promise;

          await device.sendAll();
        } finally {
          controller.abort();

          await done;
        }
      }

      const saved = await ctx.store.readAvatar('a');
      const links = await ctx.store.readUnsent('a');

      const key = { kind: 'node', id: '0_0' } as const;

      const records = await ctx.store.readRecords('a', [key]);

      return {
        play: saved?.play,
        record: records.read(key),
        closes: saved?.summary.closes.length,
        links: links.map((link) =>
          link.kind === 'step'
            ? link
            : Object.assign(structuredClone(link.entry), { deviceAtMs: 0 }),
        ),
      };
    };

    const watched = await play(
      Array.from({ length: 15 }, (_, index) => (index === 0 ? 1_799_500 : 1_800_000)),
      false,
    );

    const minutes = Array.from({ length: 450 }, () => 60_000);

    minutes[0] = 59_500;

    minutes.splice(180, 60, 3_600_000);

    const away = await play(minutes, false);
    const reopened = await play([], true);

    const expected = afterDefeat === 'retry' ? 15 : 1;

    expect(watched.closes).toBe(expected);
    expect(away).toStrictEqual(watched);
    expect(reopened).toStrictEqual(watched);
  },
);

test('it says when play with no connection ends, and its last fight starts by then', async () => {
  const ctx = setupTest();

  await ctx.writePlay(200_000_000, true, 86_400_000);

  const content = buildContent();

  // nobody is hurt, so each fight lasts the 30 minutes that it can
  await ctx.store.writeContent(
    'one',
    buildContent({
      ...content,
      encounter: {
        ...content.encounter,
        archetypes: content.encounter.archetypes.map((enemy) =>
          Object.assign(structuredClone(enemy), {
            baseLife: 1_000_000,
            skills: [{ id: 'weapon', leastMilli: 0, mostMilli: 0, attackMs: 1_800_000 }],
          }),
        ),
      },
    }),
  );

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  await ctx.device.setAfterDefeat('retry');
  await ctx.device.startStage(ctx.tap);

  ctx.elapse(7_200_000);

  await ctx.device.sendAll();

  const told = ctx.device.readStatus().playsUntilMs ?? 0;

  // an open game plays as the time passes, and one opened a day later plays the latest day
  for (let hours = 2; hours < 25; hours++) {
    ctx.elapse(3_600_000);

    await ctx.device.sendAll();
  }

  const saved = await ctx.store.readAvatar('a');

  const endMs = saved?.play.playedUntilMs ?? 0;

  expect(ctx.device.readStatus().doing).toStrictEqual({ kind: 'stopped', reason: 'no-time-left' });

  // a start costs 5 seconds, so the last fight began that and 30 minutes before the end
  expect(told).toBeWithin(endMs - 1_805_000, endMs + 5001);
});

test('it still says how long play goes on between two fights of a repeat, and no more once the run ends', async () => {
  const ctx = setupTest();

  await ctx.writePlay(200_000_000, true, 86_400_000);

  const content = buildContent();

  // nobody is hurt, so each fight lasts the 30 minutes that it can
  await ctx.store.writeContent(
    'one',
    buildContent({
      ...content,
      encounter: {
        ...content.encounter,
        archetypes: content.encounter.archetypes.map((enemy) =>
          Object.assign(structuredClone(enemy), {
            baseLife: 1_000_000,
            skills: [{ id: 'weapon', leastMilli: 0, mostMilli: 0, attackMs: 1_800_000 }],
          }),
        ),
      },
    }),
  );

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  await ctx.device.setAfterDefeat('retry');
  await ctx.device.startStage(ctx.tap);

  // each start takes 5 seconds, so the fight has just ended and the next one hasn't begun
  ctx.elapse(1_807_000);

  await ctx.device.sendAll();

  const between = ctx.device.readStatus();

  await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });

  const after = ctx.device.readStatus();

  expect({ between, after }).toStrictEqual({
    between: {
      ...between,
      playsUntilMs: expect.any(Number),
      doing: { kind: 'idle' },
    },
    after: { ...after, playsUntilMs: null, doing: { kind: 'idle' } },
  });
});

test('it says why an open fight stands still when its rules are not on this device', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  onTestFinished(async () => {
    ctx.controller.abort();

    await running.done;
  });

  await ctx.device.startStage(ctx.tap);

  spyOn(ctx.ports.rulesFiles, 'load').mockResolvedValue({ kind: 'not-here' });

  ctx.elapse(6000);

  await ctx.device.sendAll();

  expect(ctx.device.readStatus().doing).toStrictEqual({
    kind: 'stopped',
    reason: 'needs-connection',
  });
});

test('it refuses both stage taps without a selection', async () => {
  const ctx = setupTest();

  await ctx.writePlay(undefined, false);

  const running = await ctx.start();

  try {
    const refusal = { kind: 'refused', reason: 'no-avatar-chosen' } as const;

    const start = await ctx.device.startStage(ctx.tap);
    const leave = await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });
    const links = await ctx.store.readUnsent('a');

    expect(start).toStrictEqual(refusal);
    expect(leave).toStrictEqual(refusal);
    expect(links).toBeEmpty();
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test.each([
  ['retry', 'start', 'retry', { count: 2, changes: 1, open: true, answer: { kind: 'written' } }],
  [
    'history',
    'start',
    'history',
    {
      count: 1,
      changes: 0,
      open: false,
      answer: { kind: 'refused', reason: 'waiting-for-server' },
    },
  ],
  [
    'start base',
    'start',
    'base',
    {
      count: 1,
      changes: 0,
      open: false,
      answer: { kind: 'refused', reason: 'waiting-for-server' },
    },
  ],
  [
    'leave base',
    'leave',
    'base',
    { count: 1, changes: 0, open: true, answer: { kind: 'refused', reason: 'waiting-for-server' } },
  ],
  [
    'session',
    'leave',
    'session',
    { count: 1, changes: 0, open: true, answer: { kind: 'refused', reason: 'signed-out' } },
  ],
] as const)('it binds a moved tap to the original %s', async (_, action, change, expected) => {
  const ctx = setupTest();

  const running = await ctx.setupMovedTap();

  const writer = running.writer;

  try {
    const start = () => ctx.device.startStage(ctx.tap);
    const prepare = { start: () => Promise.resolve(), leave: start };

    const tap = {
      start,
      leave: () => ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' }),
    };

    const move = {
      retry: () => Promise.resolve(),
      history: (from: PlayPoint) => ctx.replaceBase(writer, from, 'replacement'),
      base: (from: PlayPoint) => ctx.replaceBase(writer, from, from.historyID),
      session: () => {
        running.advanceSession();

        return Promise.resolve();
      },
    };

    await prepare[action]();

    const notify = spyOn(ctx.ports.screens, 'publishChange');

    const write = spyOn(writer, 'writeLinks').mockImplementationOnce(async (from) => {
      await move[change](from);

      return { kind: 'moved' } as const;
    });

    const result = await tap[action]();
    const saved = await writer.readAvatar('a');

    expect(result).toStrictEqual(expected.answer);
    expect(write).toHaveBeenCalledTimes(expected.count);
    expect(notify).toHaveBeenCalledTimes(expected.changes);
    expect(Boolean(saved?.play.openStage)).toBe(expected.open);
  } finally {
    await running.stop();
  }
});

test('it leaves a stage when later writes to the save keep coming between the tap and its links', async () => {
  const ctx = setupTest();

  const running = await ctx.setupMovedTap();

  const writer = running.writer;

  try {
    await ctx.device.startStage(ctx.tap);

    const writeOther = async (from: PlayPoint) => {
      ctx.elapse(2);

      await writer.writeAbsence(from, ctx.ports.clock.now());

      return { kind: 'moved' } as const;
    };

    spyOn(writer, 'writeLinks')
      .mockImplementationOnce(writeOther)
      .mockImplementationOnce(writeOther);

    const answer = await ctx.device.leaveStage({ avatarID: 'a', stageID: '0_0:0:0' });
    const saved = await writer.readAvatar('a');

    expect({ answer, open: saved?.play.openStage }).toStrictEqual({
      answer: { kind: 'written' },
      open: null,
    });
  } finally {
    await running.stop();
  }
});

test('it sends all play when a later write to the save comes while the play that is due saves', async () => {
  const ctx = setupTest();

  const running = await ctx.setupMovedTap();

  const writer = running.writer;

  spyOn(ctx.ports.game, 'deliver').mockImplementation((input) => {
    const last = input.links.at(-1);
    const lastID = last?.kind === 'entry' ? last.entry.id : last?.step.id;

    return Promise.resolve({
      kind: 'answered',
      value: {
        lastStoredID: lastID ?? input.afterID,
        planNumber: 0,
        outcome: { kind: 'landed' },
        news: {
          settledID: null,
          versions: [
            {
              number: 7,
              contentVersion: 'one',
              fileHash: 'file',
              lowestAppNumber: 1,
              goodForMs: 1_000_000,
            },
          ],
          marks: [],
          timeLeftMs: null,
          isHeld: false,
          askAgainMs: null,
        },
      },
    });
  });

  try {
    await ctx.device.startStage(ctx.tap);

    // the fight is over by then
    ctx.elapse(60_000);

    const write = spyOn(writer, 'writeLinks').mockImplementationOnce(async (from) => {
      ctx.elapse(2);

      await writer.writeAbsence(from, ctx.ports.clock.now());

      return { kind: 'moved' };
    });

    const sent = await ctx.device.sendAll();

    expect({ sent, isMoved: write.mock.calls.length > 1 }).toStrictEqual({
      sent: { kind: 'sent' },
      isMoved: true,
    });
  } finally {
    await running.stop();
  }
});

test('it refuses a stale stage before loading rules or shifting time', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    await ctx.device.startStage(ctx.tap);

    ctx.elapse(-1);

    const load = spyOn(ctx.ports.rulesFiles, 'load').mockResolvedValue({ kind: 'not-here' });

    const result = await ctx.device.leaveStage({ avatarID: 'a', stageID: 'other' });

    expect(result).toStrictEqual({ kind: 'refused', reason: 'another-fight-is-open' });
    expect(load).not.toHaveBeenCalled();

    const account = await ctx.store.readAccount('owner');

    expect(account?.clockSeenMs).toBe(10);
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it refuses stale starts and leaves on another avatar even with the same stage ID', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const first = await ctx.store.readAvatar('a');

  invariant(first, 'the avatar is seeded');

  await ctx.store.writeBase(null, {
    identity: { ...first.identity, avatarID: 'b', historyID: 'second' },
    play: first.play,
    sent: first.sent,
    records: [],
    notices: [],
    steps: [],
    timeLeftMs: null,
    nowMs: 10,
  });

  await ctx.store.writeFacts('b', [
    {
      kind: 'revealed-node',
      id: '0_0',
      seed: '000102030405060708090a0b0c0d0e0f',
      contentsRoll: 7,
    },
  ]);

  const running = await ctx.start();

  try {
    const stageID = '0_0:0:0';
    const oldLeave = { avatarID: 'a', stageID };
    const refusal = { kind: 'refused', reason: 'another-avatar-is-playing' } as const;

    const opened = await ctx.device.startStage(ctx.tap);

    expect(opened).toStrictEqual({ kind: 'written' });

    ctx.advance(6000);

    const left = await ctx.device.leaveStage(oldLeave);

    expect(left).toStrictEqual({ kind: 'written' });

    const chosen = await ctx.device.chooseAvatar('b');

    expect(chosen).toStrictEqual({ kind: 'chosen' });

    const idleStart = await ctx.device.startStage(ctx.tap);

    expect(idleStart).toStrictEqual(refusal);

    const idleLeave = await ctx.device.leaveStage(oldLeave);

    expect(idleLeave).toStrictEqual(refusal);

    const idleLinks = await ctx.store.readUnsent('b');

    expect(idleLinks).toBeEmpty();

    const started = await ctx.device.startStage({ ...ctx.tap, avatarID: 'b' });

    expect(started).toStrictEqual({ kind: 'written' });

    ctx.advance(6000);

    const before = await ctx.store.readUnsent('b');
    const replacement = await ctx.device.startStage({ ...ctx.tap, leavesStageID: stageID });
    const leave = await ctx.device.leaveStage(oldLeave);

    expect(replacement).toStrictEqual(refusal);
    expect(leave).toStrictEqual(refusal);

    const after = await ctx.store.readUnsent('b');

    expect(after).toStrictEqual(before);

    const current = await ctx.device.leaveStage({ avatarID: 'b', stageID });

    expect(current).toStrictEqual({ kind: 'written' });
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it releases the writer while a rules load is pending', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  spyOn(ctx.ports.rulesFiles, 'load').mockImplementation(async () => {
    entered.resolve();

    await release.promise;

    return { kind: 'loaded', rules };
  });

  const tap = ctx.device.startStage(ctx.tap);

  await entered.promise;

  ctx.controller.abort();

  try {
    await running.done;
  } finally {
    release.resolve();
  }

  const result = await tap;
  const unsent = await ctx.store.readUnsent('a');

  expect(result).toStrictEqual({ kind: 'refused', reason: 'signed-out' });
  expect(unsent).toBeEmpty();
});

test('it stops automatic play and notifications when the sign-in changes accounts', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  let owner = 'owner';

  spyOn(ctx.ports.session, 'readSession').mockResolvedValue({
    accountID: 'owner',
    deviceID: 'local',
    isCurrent: () => owner === 'owner',
  });

  const running = await ctx.start();

  try {
    await ctx.device.startStage(ctx.tap);

    const before = await ctx.store.readAvatar('a');

    const change = spyOn(ctx.ports.screens, 'publishChange');
    const frame = spyOn(ctx.ports.screens, 'publishFrame');

    owner = 'other';

    ctx.advance(60_000);

    const signed = await ctx.device.signIn();

    expect(signed).toStrictEqual({ kind: 'stopped', reason: 'signed-out' });

    const after = await ctx.store.readAvatar('a');

    expect(after).toStrictEqual(before);
    expect(change).not.toHaveBeenCalled();
    expect(frame).not.toHaveBeenCalled();
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test.each([
  { title: 'of a win that it handles half a minute late', lateMs: 30_000, times: 1 },
  { title: 'of no win that it handles an hour late', lateMs: 3_600_000, times: 0 },
])('it tells the screens $title', async (row) => {
  const ctx = setupTest();

  await ctx.writePlay();

  const told = spyOn(ctx.ports.screens, 'publishFight');

  const running = await ctx.start();

  try {
    await ctx.device.startStage(ctx.tap);

    const avatar = await ctx.store.readAvatar('a');

    const openID = avatar?.play.openStage?.entryID;

    invariant(openID !== undefined);

    // this fight ends 2.5 seconds after its 5 seconds of cost
    ctx.advance(7600 + row.lateMs);

    await waitFor(async () => {
      const saved = await ctx.store.readAvatar('a');

      expect(saved?.summary.closes.length).toBeGreaterThan(0);
    });

    // the device tells of a fight in the same turn that saves it
    await ctx.device.setAfterDefeat('stop');

    const wins = told.mock.calls.filter(
      ([, news]) => news.kind === 'fight-won' && news.openID === openID,
    );

    expect(wins).toHaveLength(row.times);
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it drains a saved tap before shutdown returns', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const saved = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const bind = storeWriter.createWriter;

  const hook = spyOn(storeWriter, 'createWriter').mockImplementation((store, id, guard) => {
    const writer = bind(store, id, guard);

    return {
      ...writer,
      async writeLinks(from, write) {
        const result = await writer.writeLinks(from, write);

        saved.resolve();

        await release.promise;

        return result;
      },
    };
  });

  const running = await ctx.start();

  try {
    const tap = ctx.device.startStage(ctx.tap);

    await saved.promise;

    ctx.controller.abort();

    const drained = await Promise.race([
      running.done.then(() => true),
      new Promise<false>((resolve) => {
        setImmediate(() => {
          resolve(false);
        });
      }),
    ]);

    release.resolve();

    const answer = await tap;

    expect(answer).toStrictEqual({ kind: 'written' });
    expect(drained).toBeFalse();
  } finally {
    release.resolve();
    ctx.controller.abort();

    await running.done;

    hook.mockRestore();
  }
});

test('it finishes a pinned fight after refusing an expired replacement', async () => {
  const ctx = setupTest();

  await ctx.writePlay(6000);

  const running = await ctx.start();

  try {
    await ctx.device.startStage(ctx.tap);

    ctx.elapse(7000);

    const answer = await ctx.device.startStage({ ...ctx.tap, leavesStageID: '0_0:0:0' });

    expect(answer).toStrictEqual({ kind: 'refused', reason: 'update-needed' });

    ctx.advance(60_000);

    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });

    const saved = await ctx.store.readAvatar('a');

    expect(saved?.play.openStage).toBeNull();
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it counts saved steps toward the cutoff on a second cold return', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const running = await ctx.start();

  try {
    await ctx.device.startStage(ctx.tap);

    const readPoint = async () => {
      const avatar = await ctx.store.readAvatar('a');

      if (!avatar) {
        throw new Error('missing avatar');
      }

      return { ...avatar.identity, lastLinkID: avatar.play.lastLinkID };
    };

    const initial = await readPoint();

    await ctx.device.writeAbsence(initial, 10);
    await ctx.device.writeReturn(initial, 5500);

    ctx.elapse(6500);

    await ctx.device.sendAll();

    ctx.controller.abort();

    await running.done;

    const writer = storeWriter.createWriter(ctx.store, 'owner');

    const next = await readPoint();

    await writer.writeReturn(next, 7000, { cold: true });

    const saved = await writer.readAvatar('a');

    expect(saved?.summary.absence?.cutoffMs).toBe(7000);
  } finally {
    ctx.controller.abort();

    await running.done;
  }
});

test('it removes the account in the same write as its last avatar', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const shown: Array<Promise<unknown>> = [];

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishChange: () => {
        shown.push(ctx.store.readAccount('owner'));
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: (input) =>
        Promise.resolve({
          kind: 'answered',
          value: {
            outcome: { kind: 'history-ended', historyID: input.historyID, reason: 'taken-over' },
            lastStoredID: null,
            planNumber: 0,
            news: {
              versions: [],
              marks: [],
              askAgainMs: null,
              timeLeftMs: null,
              settledID: null,
              isHeld: false,
            },
          },
        }),
    },
  });

  await device.run(ctx.controller.signal);

  const accounts = await Promise.all(shown);
  const avatar = await ctx.store.readAvatar('a');
  const notices = await ctx.store.readNotices('owner');

  expect(accounts).toStrictEqual([undefined]);
  expect(avatar).toBeUndefined();
  expect(notices.map((notice) => notice.reason)).toStrictEqual(['taken-over']);
});

test('it stays signed in when the only avatar was deleted', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const removed = Promise.withResolvers<void>();

  const device = createOneGameDevice({
    ...ctx.ports,
    screens: {
      ...ctx.ports.screens,
      publishChange: () => {
        removed.resolve();
      },
    },
    game: {
      ...ctx.ports.game,
      deliver: (input) =>
        Promise.resolve({
          kind: 'answered',
          value: {
            outcome: {
              kind: 'history-ended',
              historyID: input.historyID,
              reason: 'avatar-deleted',
            },
            lastStoredID: null,
            planNumber: 0,
            news: {
              versions: [],
              marks: [],
              askAgainMs: null,
              timeLeftMs: null,
              settledID: null,
              isHeld: false,
            },
          },
        }),
    },
  });

  const done = device.run(ctx.controller.signal);

  await removed.promise;

  const account = await ctx.store.readAccount('owner');
  const avatars = await ctx.store.readAvatars('owner');

  const doing = device.readStatus().doing;

  ctx.controller.abort();

  await done;

  expect({ accountID: account?.accountID, avatars, doing }).toStrictEqual({
    accountID: 'owner',
    avatars: [],
    doing: { kind: 'idle' },
  });
});
