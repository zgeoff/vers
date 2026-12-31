import { expect, test } from 'bun:test';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildEntry, buildStep } from '@vers/chain';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar, listAvatars } from './create-avatar';
import { deliver } from './deliver';
import { readRecords } from './delivery/read-records';
import { createSignInNumber, openAvatar } from './open-avatar';
import { readGoods, readRewards } from './read-rewards';
import { takeDevice } from './sign-in/take-device';
import { play } from './storage/play';
import { gameShape } from './tables';
import { createGearScenario } from './test-utils/create-gear-scenario';

function setupTest() {
  const shape = gameShape;
  const player = { accountID: 'alice', sessionID: 'session' };
  const input = { requestID: 'one', name: 'Karnak', way: 'self-found' } as const;

  const source = {
    now: () => 42,
    random: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
  };

  const openGame = (path = ':memory:') => {
    const engine = openBunEngine(path);
    const opened = openFile(engine, shape);

    if (opened.kind !== 'opened') {
      throw new Error('Expected game.db');
    }

    return { engine, file: opened.file, [Symbol.dispose]: opened.file.close };
  };

  const createAvatarDelivery = (path = ':memory:') => {
    const game = openGame(path);

    const request = game.file.run((tx) => {
      const made = createAvatar(tx, player, input, {
        ...source,
        addAvatar: (id, economy) => {
          if (economy !== `own:${id}`) {
            throw new Error('Unexpected economy');
          }
        },
      });

      if (made.kind !== 'created') {
        throw new Error('Expected creation');
      }

      const avatarID = made.avatar.avatarID;
      const ticket = createSignInNumber(tx, player, 0, 42);

      const takePhone = () =>
        takeDevice(
          tx,
          player,
          { ...ticket, deviceID: 'phone', histories: [] },
          { ...ports, observed: 0 },
        );

      takePhone();
      takePhone();

      const opened = openAvatar(tx, player, { avatarID, deviceID: 'phone', unsentIDs: [] }, ports);

      if (opened.kind !== 'opened') {
        throw new Error('Missing history');
      }

      return {
        avatarID,
        deviceID: 'phone',
        historyID: opened.historyID,
        afterID: null,
        plan: null,
        rights: [],
      };
    });

    return { ...game, request };
  };

  const ports = {
    ...source,
    dayLimitMs: null,
    readNews: () => ({ versions: [], marks: [], askAgainMs: null }),
    readVersion: () => ({
      number: 1,
      fileHash: 'file',
      contentVersion: 'map',
      lowestAppNumber: 1,
      goodForMs: 1,
    }),
    admit: () => null,
    ledger: { readRight: () => null },
  };

  const avatarDelivery = (game: ReturnType<typeof openGame>, avatarID: string) => {
    const read = (cursor: string | null) =>
      game.file.run((tx) =>
        readRewards(tx, player, { avatarID, cursor }, () => ({ items: [], counts: [] })),
      );

    const startScan = () => {
      const first = read(null);

      if (first.kind !== 'page' || first.rewards.length !== 100 || first.nextCursor === null) {
        throw new Error('Expected continuation');
      }

      return first.nextCursor;
    };

    return { read, startScan };
  };

  const restoreGame = (game: ReturnType<typeof openGame>) => {
    const all = game.engine.all;

    all('BEGIN IMMEDIATE', []);

    try {
      shape.onRestore(all, 42);

      all('COMMIT', []);
    } catch (error) {
      all('ROLLBACK', []);
      throw error;
    }
  };

  const addPaidCloses = (
    game: ReturnType<typeof createAvatarDelivery>,
    first: number,
    last: number,
  ) => {
    const avatarID = game.request.avatarID;
    const historyID = game.request.historyID;

    const addClose = (position: number) => {
      game.file.run((tx) => {
        tx.all(
          play.insertInto('play_entries').values({
            avatar_id: avatarID,
            history_id: historyID,
            id: String(position),
            position,
            session_id: null,
            entry_json: '{"role":"closes"}',
            stated_json: null,
            settled_at_ms: 42,
            paid_xp: position,
            landed_at_ms: 42,
            void_at_ms: null,
            role: 'closes',
            version: 1,
          }),
        );
      });
    };

    for (let position = first; position <= last; position++) {
      addClose(position);
    }
  };

  return {
    addPaidCloses,
    avatarDelivery,
    createAvatarDelivery,
    input,
    openGame,
    player,
    ports,
    restoreGame,
    source,
  };
}

test('it takes a choice between two steps, and the later step follows the earlier one', () => {
  const ctx = createGearScenario();
  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });
  const openEntryID = start.entry.id;
  const first = ctx.writeStep(openEntryID, openEntryID, 1);
  const second = ctx.writeStep(openEntryID, first.step.id, 2);
  const choice = ctx.writeEntry({ kind: 'choose-skill', role: 'other', facts: [] });
  const outcomes = [ctx.send([start, first, choice]), ctx.send([second])];
  const stage = ctx.open().openStage;

  expect({ outcomes, entryID: stage?.entryID, steps: stage?.steps }).toStrictEqual({
    outcomes: [{ kind: 'landed' }, { kind: 'landed' }],
    entryID: openEntryID,
    steps: [first.step, second.step],
  });
});

test('it refuses a step that follows a choice', () => {
  const ctx = createGearScenario();
  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });
  const choice = ctx.writeEntry({ kind: 'choose-skill', role: 'other', facts: [] });
  const step = ctx.writeStep(start.entry.id, choice.entry.id, 1);

  expect(ctx.send([start, choice, step])).toStrictEqual({
    kind: 'never',
    fromID: step.step.id,
    reason: 'malformed',
  });
});

test('it counts the time since the last play, and not since a choice', () => {
  const ctx = createGearScenario();
  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });

  ctx.send([start, ctx.writeStep(start.entry.id, start.entry.id, 1000)]);

  ctx.clock.nowMs += 500;

  ctx.send([ctx.writeEntry({ kind: 'choose-skill', role: 'other', facts: [] })]);

  expect(ctx.open().sinceLastLinkMs).toBe(500);
});

test('it hands on a stage with a choice as its last link, and the gear for the new history', () => {
  const ctx = createGearScenario();
  const right = { itemID: 'sword', rightID: 'right-1' };
  const prepared = ctx.prepare(right);

  invariant(prepared.kind === 'ready');

  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });
  const step = ctx.writeStep(start.entry.id, start.entry.id, 1);
  const wear = ctx.writeWear(prepared.fact);

  ctx.send([start, step, wear]);
  ctx.signIn('laptop');

  const opened = ctx.open('laptop');

  expect({
    returned: ctx.giveBack(right, 'laptop', opened.historyID),
    lastStoredID: opened.lastStoredID,
    openEntryID: opened.openStage?.entryID,
    steps: opened.openStage?.steps,
    gear: opened.gear,
  }).toStrictEqual({
    returned: { kind: 'returned' },
    lastStoredID: wear.entry.id,
    openEntryID: start.entry.id,
    steps: [step.step],
    gear: [prepared.fact],
  });
});

test('it reads back the build that an unpaid choice made', () => {
  const ctx = createGearScenario();
  const value = { shape: 3, weapon: null, 'body-armour': null, skillID: 'heavy-swing' };

  const choice = ctx.writeEntry({
    kind: 'choose-skill',
    role: 'other',
    facts: [],
    stated: { core: null, pay: null, puts: [{ key: { kind: 'build', id: 'build' }, value }] },
  });

  ctx.send([choice]);

  expect(ctx.readRecords(choice.entry.id)).toStrictEqual({
    kind: 'page',
    records: [{ key: { kind: 'build', id: 'build' }, value }],
    nextID: null,
  });
});

test('it rolls creation back when registration fails', () => {
  const fixture = setupTest();

  using game = fixture.openGame();

  expect(() =>
    game.file.run((tx) =>
      createAvatar(tx, fixture.player, fixture.input, {
        ...fixture.source,
        addAvatar: () => {
          throw new Error('registration failed');
        },
      }),
    ),
  ).toThrow('registration failed');

  expect(game.file.run((tx) => listAvatars(tx, fixture.player))).toStrictEqual([]);
});

test('it registers a self-found avatar once across retries', () => {
  const fixture = setupTest();

  using game = fixture.openGame();

  const calls: Array<string> = [];

  const makeAvatar = () =>
    game.file.run((tx) =>
      createAvatar(tx, fixture.player, fixture.input, {
        ...fixture.source,
        addAvatar: (id, economy) => {
          calls.push(id, economy);
        },
      }),
    );

  const first = makeAvatar();

  expect(makeAvatar()).toStrictEqual(first);
  expect(calls).toStrictEqual([expect.any(String), `own:${calls[0]}`]);
});

test('it preserves the prefix through a replay wait, resend and lost reply', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  const avatarID = game.request.avatarID;
  const historyID = game.request.historyID;

  const fields = {
    avatarID,
    historyID,
    body: null,
    version: 1,
    playedMs: 0,
    deviceAtMs: 1,
    facts: [],
    stated: { core: 42, puts: [], pay: null },
  };

  const entry = buildEntry({ ...fields, role: 'opens', kind: 'open-stage', previousID: historyID });

  const step = buildStep({
    openEntryID: entry.id,
    previousID: entry.id,
    atMs: 4,
    result: entry.result,
  });

  const close = buildEntry({
    ...fields,
    role: 'closes',
    kind: 'close-stage',
    previousID: entry.id,
    playedMs: 4,
  });

  const links = [
    { kind: 'entry', entry },
    { kind: 'step', step },
    { kind: 'entry', entry: close },
  ] as const;

  const send = (wait = false) =>
    game.file.run((tx) =>
      deliver(
        tx,
        fixture.player,
        { ...game.request, links },
        {
          ...fixture.ports,
          admit: (value) =>
            wait && value.role === 'closes'
              ? { kind: 'wait', reason: 'server-catching-up', retryAfterMs: 1000 }
              : null,
        },
      ),
    );

  const open = () =>
    game.file.run((tx) =>
      openAvatar(tx, fixture.player, { ...game.request, unsentIDs: [close.id] }, fixture.ports),
    );

  expect(
    game.file.run((tx) =>
      deliver(
        tx,
        fixture.player,
        { ...game.request, links: [], afterID: 'missing' },
        fixture.ports,
      ),
    ).outcome.kind,
  ).toBe('resend');

  expect(send(true)).toMatchObject({ lastStoredID: step.id, outcome: { kind: 'wait' } });
  expect(open()).toMatchObject({ openStage: { steps: [step] }, historyID });
  expect(send().lastStoredID).toBe(close.id);
  expect(send().outcome.kind).toBe('landed');
  expect(open()).toMatchObject({ storedIDs: [close.id], core: 42, openStage: null });
});

test('it checks ownership before reading the requested position', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  const avatarID = game.request.avatarID;
  const calls: Array<string> = [];

  const ledger = {
    readAccount: (id: string) => ({ economy: `own:${id}`, counts: [], changeNumber: 1 }),
    listGear: (id: string, after: string | null) => {
      calls.push(id, String(after));

      return [];
    },
  };

  const read = (accountID: string) =>
    game.file.run((tx) =>
      readGoods(tx, { ...fixture.player, accountID }, { avatarID, afterID: 'last' }, ledger),
    );

  expect(() => read('bob')).toThrow();
  expect(read('alice').account.economy).toBe(`own:${avatarID}`);
  expect(calls).toStrictEqual([avatarID, 'last']);
});

test('it puts the last fight played first on the first page of rewards', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  fixture.addPaidCloses(game, 1, 3);

  expect(fixture.avatarDelivery(game, game.request.avatarID).read(null)).toStrictEqual({
    kind: 'page',
    nextCursor: null,
    rewards: [
      { entryID: '3', xp: 3, items: [], counts: [] },
      { entryID: '2', xp: 2, items: [], counts: [] },
      { entryID: '1', xp: 1, items: [], counts: [] },
    ],
  });
});

test('it continues a scan of rewards with the older ones after a later payment', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  fixture.addPaidCloses(game, 1, 101);

  const scan = fixture.avatarDelivery(game, game.request.avatarID);
  const cursor = scan.startScan();

  fixture.addPaidCloses(game, 102, 102);

  expect(scan.read(cursor)).toStrictEqual({
    kind: 'page',
    nextCursor: null,
    rewards: [{ entryID: '1', xp: 1, items: [], counts: [] }],
  });
});

test('it restarts a scan of rewards on a changed cursor', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  fixture.addPaidCloses(game, 1, 101);

  const scan = fixture.avatarDelivery(game, game.request.avatarID);
  const cursor = scan.startScan();

  expect(scan.read(`${cursor}bad`)).toStrictEqual({ kind: 'restart' });
});

test('it keeps a cursor on restart and expires it on each restore of one snapshot', () => {
  const fixture = setupTest();
  const directory = mkdtempSync(join(tmpdir(), 'vers-play-'));

  try {
    const path = join(directory, 'game.db');
    const snapshot = join(directory, 'snapshot');

    const prepareGame = () => {
      using game = fixture.createAvatarDelivery(path);

      fixture.addPaidCloses(game, 1, 101);

      return {
        avatarID: game.request.avatarID,
        cursor: fixture.avatarDelivery(game, game.request.avatarID).startScan(),
      };
    };

    const seeded = prepareGame();

    copyFileSync(path, snapshot);

    {
      using game = fixture.openGame(path);

      expect(fixture.avatarDelivery(game, seeded.avatarID).read(seeded.cursor)).toMatchObject({
        kind: 'page',
        nextCursor: null,
      });
    }

    const restoreScan = (cursor: string) => {
      copyFileSync(snapshot, path);

      using game = fixture.openGame(path);

      fixture.restoreGame(game);

      const scan = fixture.avatarDelivery(game, seeded.avatarID);

      return { reply: scan.read(cursor), cursor: scan.startScan() };
    };

    const first = restoreScan(seeded.cursor);

    expect(first.reply).toStrictEqual({ kind: 'restart' });
    expect(restoreScan(first.cursor).reply).toStrictEqual({ kind: 'restart' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('it limits each way separately and reserves names across accounts', () => {
  const fixture = setupTest();

  using game = fixture.openGame();

  const economies: Array<string> = [];

  const makeAvatar = (name: string, way: 'trade' | 'self-found', accountID = 'alice') =>
    game.file.run((tx) =>
      createAvatar(
        tx,
        { ...fixture.player, accountID },
        { name, way, requestID: name },
        {
          ...fixture.source,
          addAvatar: (_id, economy) => {
            economies.push(economy);
          },
        },
      ),
    );

  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']) {
    makeAvatar(name, 'trade');
  }

  expect(makeAvatar('alpha', 'trade', 'bob')).toStrictEqual({ kind: 'name-taken' });
  expect(makeAvatar('Foxtrot', 'trade')).toStrictEqual({ kind: 'too-many', most: 5 });
  expect(makeAvatar('Foxtrot', 'self-found').kind).toBe('created');

  expect(economies).toStrictEqual([
    'trade',
    'trade',
    'trade',
    'trade',
    'trade',
    expect.stringMatching(/^own:/u),
  ]);

  expect(game.file.run((tx) => listAvatars(tx, fixture.player))).toHaveLength(6);
});

test('it overlays only live puts at the requested tip and reads pages in node order', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  const avatarID = game.request.avatarID;
  const historyID = game.request.historyID;
  const key = { kind: 'node', id: '0_0' } as const;

  const read = (lastStoredID: string | null, afterID: string | null = null) =>
    game.file.run((tx) => readRecords(tx, fixture.player, { avatarID, afterID, lastStoredID }));

  const added = { key: { kind: 'node', id: '2_0' }, value: 3 } as const;

  const opening = buildEntry({
    avatarID,
    historyID,
    previousID: historyID,
    role: 'opens',
    kind: 'open-stage',
    version: 1,
    deviceAtMs: 1,
    body: null,
    playedMs: 0,
    facts: [],
    stated: {
      core: 42,
      pay: null,
      puts: [
        { key, value: 1 },
        { key: { kind: 'node', id: '1_0' }, value: 1 },
      ],
    },
  });

  const entry = buildEntry({
    ...opening,
    role: 'closes',
    kind: 'close-stage',
    previousID: opening.id,
    stated: {
      core: 42,
      pay: null,
      puts: [{ key, value: 2 }, { key: { kind: 'node', id: '1_0' }, value: null }, added],
    },
  });

  game.file.run((tx) =>
    deliver(
      tx,
      fixture.player,
      {
        ...game.request,
        links: [
          { kind: 'entry', entry: opening },
          { kind: 'entry', entry },
        ],
      },
      fixture.ports,
    ),
  );

  expect(read(null)).toStrictEqual({ kind: 'moved' });

  expect(read(entry.id)).toStrictEqual({
    kind: 'page',
    records: [{ key, value: 2 }, added],
    nextID: null,
  });

  expect(read(entry.id, key.id)).toStrictEqual({ kind: 'page', records: [added], nextID: null });
});

test('it refuses oversized entries, excess simulated time and unpayable backlog before landing', () => {
  const fixture = setupTest();

  using game = fixture.createAvatarDelivery();

  const send = (playedMs: number, body: string) => {
    const entry = buildEntry({
      avatarID: game.request.avatarID,
      historyID: game.request.historyID,
      previousID: game.request.historyID,
      role: 'opens',
      kind: 'open-stage',
      version: 1,
      deviceAtMs: 1,
      body: '',
      playedMs,
      facts: [],
      stated: { core: 42, pay: null, puts: [] },
    });

    return game.file.run((tx) =>
      deliver(
        tx,
        fixture.player,
        { ...game.request, links: [{ kind: 'entry', entry: { ...entry, body } }] },
        fixture.ports,
      ),
    );
  };

  expect(send(0, 'x'.repeat(32_768))).toMatchObject({
    lastStoredID: null,
    outcome: { kind: 'never', reason: 'malformed' },
  });

  expect(send(7_200_001, '')).toMatchObject({
    lastStoredID: null,
    outcome: { kind: 'never', reason: 'stage-too-long' },
  });

  game.file.run((tx) =>
    tx.all(
      play
        .updateTable('play_writers')
        .set({ unpaid_bytes: 67_108_864 })
        .where('account_id', '=', fixture.player.accountID),
    ),
  );

  expect(send(1, '')).toMatchObject({
    lastStoredID: null,
    outcome: { kind: 'wait', reason: 'too-much-unpaid' },
  });
});

test('it lands an entry once the account has the time, and charges it once', () => {
  const ctx = setupTest();

  using game = ctx.createAvatarDelivery();

  const entry = buildEntry({
    avatarID: game.request.avatarID,
    historyID: game.request.historyID,
    previousID: game.request.historyID,
    role: 'opens',
    kind: 'open-stage',
    body: null,
    version: 1,
    playedMs: 70_000,
    deviceAtMs: 1,
    facts: [],
    stated: { core: 42, puts: [], pay: null },
  });

  const send = (passedMs: number) =>
    game.file.run((tx) =>
      deliver(
        tx,
        ctx.player,
        { ...game.request, links: [{ kind: 'entry', entry }] },
        { ...ctx.ports, dayLimitMs: 86_400_000, now: () => 42 + passedMs },
      ),
    );

  // the clock goes back first, and the time fills again only once it has caught up
  const back = send(-5000);
  const early = send(9999);
  const landed = send(10_000);
  const again = send(10_500);

  expect([back, early, landed, again]).toMatchObject([
    {
      lastStoredID: null,
      outcome: { kind: 'wait', reason: 'not-enough-time', retryAfterMs: 15_000 },
      news: { timeLeftMs: 60_000 },
    },
    {
      lastStoredID: null,
      outcome: { kind: 'wait', reason: 'not-enough-time', retryAfterMs: 1000 },
      news: { timeLeftMs: 69_999 },
    },
    { lastStoredID: entry.id, outcome: { kind: 'landed' }, news: { timeLeftMs: 0 } },
    { lastStoredID: entry.id, outcome: { kind: 'landed' }, news: { timeLeftMs: 500 } },
  ]);
});

test('it lands a replacement start after steps', () => {
  const ctx = setupTest();
  const player = ctx.player;
  const ports = ctx.ports;
  const createAvatarDelivery = ctx.createAvatarDelivery;

  using game = createAvatarDelivery();

  const avatarID = game.request.avatarID;
  const historyID = game.request.historyID;

  const start = (previousID: string) =>
    buildEntry({
      avatarID,
      historyID,
      previousID,
      role: 'opens',
      kind: 'open-stage',
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    });

  const entry = start(historyID);

  const step = buildStep({
    openEntryID: entry.id,
    previousID: entry.id,
    atMs: 4,
    result: entry.result,
  });

  const late = buildStep({ ...step, atMs: 7_200_001 });

  expect(
    game.file.run((tx) =>
      deliver(
        tx,
        player,
        {
          ...game.request,
          links: [
            { kind: 'entry', entry },
            { kind: 'step', step: late },
          ],
        },
        ports,
      ),
    ),
  ).toMatchObject({
    lastStoredID: entry.id,
    outcome: { kind: 'never', fromID: late.id, reason: 'stage-too-long' },
  });

  const replacement = start(entry.id);

  const send = (caller = player) =>
    game.file.run((tx) =>
      deliver(
        tx,
        caller,
        {
          ...game.request,
          links: [
            { kind: 'entry', entry },
            { kind: 'step', step },
            { kind: 'entry', entry: replacement },
          ],
        },
        ports,
      ),
    );

  expect(send()).toMatchObject({ lastStoredID: replacement.id, outcome: { kind: 'landed' } });
  expect(send().outcome.kind).toBe('landed');
});

test('it ends delivery for a deleted avatar only for its owner', () => {
  const ctx = setupTest();
  const player = ctx.player;
  const ports = ctx.ports;
  const createAvatarDelivery = ctx.createAvatarDelivery;

  using game = createAvatarDelivery();

  game.engine.all('UPDATE play_avatars SET deleted_at_ms=44', []);

  const send = (accountID: string) =>
    game.file.run((tx) =>
      deliver(tx, { ...player, accountID }, { ...game.request, links: [] }, ports),
    );

  expect(() => send('other')).toThrow('NOT_FOUND');

  expect(send(player.accountID).outcome).toStrictEqual({
    kind: 'history-ended',
    historyID: game.request.historyID,
    reason: 'avatar-deleted',
  });
});

test('it tells each sign-in of a restore until the device that heard of it delivers', () => {
  const ctx = setupTest();

  using game = ctx.createAvatarDelivery();

  ctx.restoreGame(game);

  const poll = () =>
    game.file.run((tx) => deliver(tx, ctx.player, { ...game.request, links: [] }, ctx.ports));

  const signIn = (observed: number) =>
    game.file.run((tx) => {
      const ticket = createSignInNumber(tx, ctx.player, observed, 43);

      return takeDevice(
        tx,
        ctx.player,
        {
          ...ticket,
          deviceID: 'phone',
          histories: [
            { avatarID: game.request.avatarID, historyID: game.request.historyID, afterID: null },
          ],
        },
        { ...ctx.ports, observed },
      );
    });

  const early = poll();
  const first = signIn(1);
  const second = signIn(2);
  const late = poll();
  const third = signIn(3);
  const told = { kind: 'taken' as const, timeLeftMs: null, restoredToMs: 42 };

  expect(early.outcome).toStrictEqual({ kind: 'landed' });
  expect([first, second]).toStrictEqual([told, told]);
  expect(late.outcome).toStrictEqual({ kind: 'landed' });
  expect(third).toStrictEqual({ ...told, restoredToMs: null });
});

test('it reserves every remaining step and a maximum close across a restart', () => {
  const fixture = setupTest();
  const root = mkdtempSync(join(tmpdir(), 'capacity-'));

  try {
    const path = join(root, 'game.db');
    const game = fixture.createAvatarDelivery(path);
    const avatarID = game.request.avatarID;
    const historyID = game.request.historyID;

    const fields = {
      avatarID,
      historyID,
      body: null,
      version: 1,
      playedMs: 0,
      deviceAtMs: 1,
      facts: [],
      stated: { core: 42, puts: [], pay: null },
    };

    const entry = buildEntry({
      ...fields,
      role: 'opens',
      kind: 'open-stage',
      previousID: historyID,
    });

    const step = buildStep({
      openEntryID: entry.id,
      previousID: entry.id,
      atMs: 7_200_000,
      result: entry.result,
    });

    const close = buildEntry({
      ...fields,
      role: 'closes',
      kind: 'close-stage',
      previousID: entry.id,
      playedMs: 4,
    });

    const links = [
      { kind: 'entry', entry },
      { kind: 'step', step },
      { kind: 'entry', entry: close },
    ] as const;

    const send = (file: typeof game.file) =>
      file.run((tx) => deliver(tx, fixture.player, { ...game.request, links }, fixture.ports));

    const allowed =
      67_108_864 - 2 * 32_768 - 1000 * JSON.stringify(step).length - JSON.stringify(entry).length;

    game.engine.all('UPDATE play_writers SET unpaid_bytes=?', [allowed + 1]);

    expect(send(game.file)).toMatchObject({
      lastStoredID: null,
      outcome: { kind: 'wait', reason: 'too-much-unpaid' },
    });

    game.engine.all('UPDATE play_writers SET unpaid_bytes=?', [allowed]);

    const landed = game.file.run((tx) =>
      deliver(tx, fixture.player, { ...game.request, links: links.slice(0, 2) }, fixture.ports),
    );

    expect(landed.lastStoredID).toBe(step.id);

    game.file.close();

    using reopened = fixture.openGame(path);

    const other = reopened.file.run((tx) => {
      const made = createAvatar(
        tx,
        fixture.player,
        { ...fixture.input, requestID: 'two', name: 'Mira' },
        { ...fixture.source, addAvatar: () => {} },
      );

      if (made.kind !== 'created') {
        throw new Error('Expected second avatar');
      }

      const id = made.avatar.avatarID;

      const opened = openAvatar(
        tx,
        fixture.player,
        { avatarID: id, deviceID: 'phone', unsentIDs: [] },
        fixture.ports,
      );

      if (opened.kind !== 'opened') {
        throw new Error('Expected second history');
      }

      const start = buildEntry({
        ...fields,
        avatarID: id,
        historyID: opened.historyID,
        previousID: opened.historyID,
        role: 'opens',
        kind: 'open-stage',
      });

      return deliver(
        tx,
        fixture.player,
        {
          ...game.request,
          avatarID: id,
          historyID: opened.historyID,
          links: [{ kind: 'entry', entry: start }],
        },
        fixture.ports,
      );
    });

    expect(other.outcome).toMatchObject({ kind: 'wait', reason: 'too-much-unpaid' });
    expect(send(reopened.file).lastStoredID).toBe(close.id);
    expect(send(reopened.file).lastStoredID).toBe(close.id);

    expect(reopened.engine.all('SELECT unpaid_bytes FROM play_writers', [])).toStrictEqual([
      {
        unpaid_bytes:
          allowed +
          JSON.stringify(entry).length +
          JSON.stringify(step).length +
          JSON.stringify(close).length,
      },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
